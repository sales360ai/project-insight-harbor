import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { classifyIngest, planDelivery, WHATSAPP_PHONE_NUMBER_ID, type InboundEvent, type IngestFailure } from "@/lib/whatsapp-inbound";
import { handleWhatsAppWebhook, requestWaitUntil, type EventRow, type InboundStore } from "@/lib/whatsapp-inbound.server";

const SECRET = "fixture-secret";
const wrap = (value: Record<string, unknown>, phone = WHATSAPP_PHONE_NUMBER_ID) => ({ object: "whatsapp_business_account", entry: [{ id: "1", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "910000000000", phone_number_id: phone }, ...value } }] }] });
const text = (id = "wamid.FIXTURE0001", body = "Hello, do you deliver to Pune?") => ({ contacts: [{ profile: { name: "Fixture Person" }, wa_id: "919000000001" }], messages: [{ from: "919000000001", id, timestamp: "1766300000", type: "text", text: { body } }] });
const status = { statuses: [{ id: "wamid.OUT1", status: "delivered", timestamp: "1766300001", recipient_id: "919000000001" }, { id: "wamid.OUT2", status: "failed", timestamp: "1766300002", recipient_id: "919000000001", errors: [{ code: 131026 }] }] };

function signed(payload: unknown, opts: { delivery?: string; event?: string; secret?: string; at?: number } = {}) {
  const body = JSON.stringify(payload);
  const ts = String(opts.at ?? Math.floor(Date.now() / 1000));
  const headers: Record<string, string> = { "content-type": "application/json", "x-lovable-timestamp": ts, "x-lovable-signature": "sha256=" + createHmac("sha256", opts.secret ?? SECRET).update(`${ts}.${body}`).digest("hex") };
  if (opts.delivery !== "") headers["x-lovable-delivery"] = opts.delivery ?? "d-1";
  headers["x-lovable-event"] = opts.event ?? "whatsapp.message";
  return new Request("https://app.test/api/public/whatsapp/webhook", { method: "POST", headers, body });
}

function memory(failures: (IngestFailure | null)[] = []) {
  const rows: (EventRow & { delivery_id: string; outcome?: string; processing_error?: string | null; next_attempt_at: number })[] = [];
  const calls: InboundEvent[][] = [];
  let failSave = false;
  const store: InboundStore = {
    async save(deliveryId, event, payload) {
      if (failSave) throw new Error("down");
      const found = rows.find((r) => r.delivery_id === deliveryId);
      if (found) return { row: found, duplicate: true };
      const row = { id: `r${rows.length + 1}`, delivery_id: deliveryId, event, payload, processed_at: null, attempts: 0, next_attempt_at: 0 };
      rows.push(row);
      return { row, duplicate: false };
    },
    async update(id, patch) {
      const row = rows.find((r) => r.id === id);
      if (row) Object.assign(row, patch, patch.next_attempt_at ? { next_attempt_at: 0 } : {});
    },
    async pending(excludeId, limit) { return rows.filter((r) => !r.processed_at && r.attempts < 5 && r.id !== excludeId).slice(0, limit); },
    async ingest(events) { calls.push(events); return failures.shift() ?? null; },
  };
  const post = (req: Request) => handleWhatsAppWebhook(req, { secret: SECRET, store, sleep: async () => {} });
  return { rows, calls, post, store, breakStorage: () => { failSave = true; } };
}
const transient: IngestFailure = { transient: true, category: "network" };

describe("WhatsApp receiver", () => {

  it("recognizes verified voice notes and captioned images without dropping their message IDs", () => {
    const from = "919000000001";
    const timestamp = "1766300000";
    const result = planDelivery("whatsapp.message", wrap({ messages: [
      { from, timestamp, type: "audio", id: "wamid.FIXTUREVOICE", audio: { id: "123456", mime_type: "audio/ogg; codecs=opus" } },
      { from, timestamp, type: "image", id: "wamid.FIXTUREIMAGE", image: { id: "234567", mime_type: "image/jpeg", caption: "Please quote for this" } },
    ] }));
    expect(result).toMatchObject({ kind: "messages", invalid: 0, unsupported: 0, media: [
      { kind: "audio", id: "123456", message_id: "wamid.FIXTUREVOICE" },
      { kind: "image", id: "234567", message_id: "wamid.FIXTUREIMAGE", caption: "Please quote for this" },
    ] });
  });

  it("acknowledges after storing and keeps a slow reply alive with the Worker hook", async () => {
    const m = memory();
    const tasks: Promise<void>[] = [];
    let completeReply!: () => void;
    const reply = new Promise<void>((resolve) => { completeReply = resolve; });
    m.store.replyToStaffGreeting = () => reply;
    const request = Object.assign(signed(wrap(text())), { waitUntil: (task: Promise<void>) => { tasks.push(task); } });
    const result = await handleWhatsAppWebhook(request, {
      secret: SECRET, store: m.store, waitUntil: requestWaitUntil(request),
    });
    expect(result.status).toBe(200);
    expect(m.rows[0]?.processed_at).toBeNull();
    expect(tasks).toHaveLength(1);
    completeReply();
    await Promise.all(tasks);
    expect(m.rows[0]).toMatchObject({ outcome: "ingested", attempts: 1 });
  });

  it("replies from a saved transcript after an interrupted voice-note intake", async () => {
    const m = memory();
    const messageId = "wamid.FIXTUREVOICE";
    const transcript = "[WhatsApp voice note]\nDo you build online shops?";
    const replies: InboundEvent[] = [];
    m.store.savedMediaText = async () => transcript;
    m.store.replyToStaffGreeting = async (event) => { replies.push(event); };

    const response = await m.post(signed(wrap({ messages: [{
      from: "919000000001", timestamp: "1766300000", id: messageId, type: "audio",
      audio: { id: "123456", mime_type: "audio/ogg; codecs=opus" },
    }] })));

    expect(response.status).toBe(200);
    expect(m.calls).toHaveLength(0);
    expect(m.rows[0]?.outcome).toBe("ingested");
    expect(replies).toMatchObject([{ message_id: messageId, text: transcript }]);
  });

  it("rejects invalid, stale or unsigned callbacks without storing or ingesting anything", async () => {
    const m = memory();
    expect((await m.post(signed(wrap(text()), { secret: "wrong" }))).status).toBe(401);
    expect((await m.post(signed(wrap(text()), { at: Math.floor(Date.now() / 1000) - 3600 }))).status).toBe(401);
    expect((await m.post(new Request("https://app.test/x", { method: "POST", body: "{}" }))).status).toBe(401);
    expect((await handleWhatsAppWebhook(signed(wrap(text())), { secret: undefined, store: {} as InboundStore })).status).toBe(500);
    expect(m.rows).toHaveLength(0);
    expect(m.calls).toHaveLength(0);
  });

  it("requires delivery and event headers on a verified callback", async () => {
    const m = memory();
    expect((await m.post(signed(wrap(text()), { delivery: "" }))).status).toBe(400);
    expect(m.rows).toHaveLength(0);
  });

  it("sends a verified text to the Test intake in the agreed shape", async () => {
    const m = memory();
    expect((await m.post(signed(wrap(text())))).status).toBe(200);
    expect(m.calls).toEqual([[{ phone_number_id: WHATSAPP_PHONE_NUMBER_ID, message_id: "wamid.FIXTURE0001", from: "+919000000001", name: "Fixture Person", text: "Hello, do you deliver to Pune?", timestamp: "1766300000", type: "text" }]]);
    expect(m.rows[0]).toMatchObject({ outcome: "ingested", attempts: 1 });
    expect(m.rows[0]?.processed_at).toBeTruthy();
  });

  it("does not ingest a repeated delivery twice, and replays a repeated message identically for the intake to deduplicate", async () => {
    const m = memory();
    await m.post(signed(wrap(text())));
    expect((await m.post(signed(wrap(text())))).status).toBe(200);
    expect(m.calls).toHaveLength(1);
    await m.post(signed(wrap(text()), { delivery: "d-2" }));
    expect(m.calls).toHaveLength(2);
    expect(m.calls[1]).toEqual(m.calls[0]);
  });

  it("records delivery statuses without creating enquiries", async () => {
    const m = memory();
    expect((await m.post(signed(wrap(status), { event: "whatsapp.status" }))).status).toBe(200);
    expect(m.calls).toHaveLength(0);
    expect(m.rows[0]).toMatchObject({ outcome: "status_recorded" });
    expect(planDelivery("whatsapp.status", wrap(status))).toEqual({ kind: "status", statuses: 2, failed: 1 });
  });

  it("ignores other numbers, non-text messages, unusable texts and other event types", async () => {
    const m = memory();
    await m.post(signed(wrap(text(), "999999999999999"), { delivery: "a" }));
    await m.post(signed(wrap({ messages: [{ from: "919000000001", id: "wamid.IMG00001", timestamp: "1766300000", type: "image", image: { id: "1" } }] }), { delivery: "b" }));
    await m.post(signed(wrap(text("wamid.BLANK0001", "   ")), { delivery: "c" }));
    await m.post(signed(wrap(text()), { delivery: "d", event: "whatsapp.history" }));
    expect(m.calls).toHaveLength(0);
    expect(m.rows.map((r) => r.outcome)).toEqual(["unauthorized_number", "no_text_messages", "no_text_messages", "ignored"]);
    expect(planDelivery("whatsapp.message", wrap({ messages: text().messages }))).toMatchObject({ events: [{ name: "WhatsApp contact" }] });
  });

  it("retries a transient intake failure, keeps the delivery pending, and recovers it on the next callback", async () => {
    const m = memory([transient, null]);
    await m.post(signed(wrap(text())));
    expect(m.calls).toHaveLength(2);
    expect(m.rows[0]).toMatchObject({ outcome: "ingested" });

    const down = memory([transient, transient]);
    expect((await down.post(signed(wrap(text())))).status).toBe(200);
    expect(down.rows[0]).toMatchObject({ outcome: "pending", processing_error: "network", processed_at: null, attempts: 1 });
    await down.post(signed(wrap(status), { delivery: "later", event: "whatsapp.status" }));
    expect(down.rows[0]).toMatchObject({ outcome: "ingested", attempts: 2 });
    expect(down.calls).toHaveLength(3);
  });

  it("does not retry a rejected event, and answers 5xx only when the delivery cannot be stored", async () => {
    const m = memory([{ transient: false, category: "EVENT_PAYLOAD_CONFLICT" }]);
    expect((await m.post(signed(wrap(text())))).status).toBe(200);
    expect(m.calls).toHaveLength(1);
    expect(m.rows[0]).toMatchObject({ outcome: "rejected", processing_error: "EVENT_PAYLOAD_CONFLICT" });
    m.breakStorage();
    expect((await m.post(signed(wrap(text()), { delivery: "z" }))).status).toBe(503);
  });

  it("accepts an intake result only when every event landed in Test", () => {
    const good = { environment: "Test", accepted: 1, results: [{ enquiry_id: "e1" }] };
    expect(classifyIngest({ data: good, error: null }, 1)).toBeNull();
    expect(classifyIngest({ data: { ...good, environment: "Live" }, error: null }, 1)).toEqual({ transient: false, category: "unexpected_result" });
    expect(classifyIngest({ data: good, error: null }, 2)).toEqual({ transient: false, category: "unexpected_result" });
    expect(classifyIngest({ data: null, error: { code: "22023", message: "INVALID_WHATSAPP_EVENT" } }, 1)).toEqual({ transient: false, category: "INVALID_WHATSAPP_EVENT" });
    expect(classifyIngest({ data: null, error: { code: "40001", message: "private detail +919000000001" } }, 1)).toEqual({ transient: true, category: "database_40001" });
    expect(classifyIngest({ data: null, error: { message: "fetch failed" } }, 1)).toEqual({ transient: true, category: "network" });
  });
});
