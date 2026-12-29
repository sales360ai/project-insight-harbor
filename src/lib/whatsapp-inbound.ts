/** Browser-safe rules for the WhatsApp receiver: which callbacks become Test inbox events, and how failures are classed. */
export const WHATSAPP_PHONE_NUMBER_ID = "1435166076339350";
export const MAX_ATTEMPTS = 5;
export const INGEST_BATCH = 10;

export type InboundEvent = { phone_number_id: string; message_id: string; from: string; name: string; text: string; timestamp: string; type: "text" };
export type InboundMedia = Omit<InboundEvent, "text" | "type"> & { id: string; mime: string; caption?: string; kind: "audio" | "image" };
export type DeliveryPlan =
  | { kind: "messages"; events: InboundEvent[]; media?: InboundMedia[]; unsupported: number; invalid: number }
  | { kind: "status"; statuses: number; failed: number }
  | { kind: "unauthorized_number" }
  | { kind: "ignored" }
  | { kind: "malformed" };
export type IngestFailure = { transient: boolean; category: string };

const obj = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

function changeValue(payload: unknown) {
  const change = obj(list(obj(list(obj(payload)?.["entry"])[0])?.["changes"])[0]);
  return obj(change?.["value"]);
}

/** Decides what one verified callback is. Only text messages for the connected number become inbox events; statuses never do. */
export function planDelivery(event: string, payload: unknown): DeliveryPlan {
  if (event !== "whatsapp.message" && event !== "whatsapp.status") return { kind: "ignored" };
  const value = changeValue(payload);
  if (!value) return { kind: "malformed" };
  if (str(obj(value["metadata"])?.["phone_number_id"]) !== WHATSAPP_PHONE_NUMBER_ID) return { kind: "unauthorized_number" };
  if (event === "whatsapp.status") {
    const statuses = list(value["statuses"]);
    return { kind: "status", statuses: statuses.length, failed: statuses.filter((s) => str(obj(s)?.["status"]) === "failed").length };
  }
  const names = new Map<string, string>();
  for (const c of list(value["contacts"])) {
    const contact = obj(c);
    const name = str(obj(contact?.["profile"])?.["name"]).trim();
    if (contact && name) names.set(str(contact["wa_id"]), name);
  }
  const events: InboundEvent[] = [];
  const media: InboundMedia[] = [];
  const seen = new Set<string>();
  let unsupported = 0;
  let invalid = 0;
  for (const m of list(value["messages"])) {
    const message = obj(m);
    const kind = str(message?.["type"]);
    if (!message || !["text", "audio", "image"].includes(kind)) { unsupported += 1; continue; }
    const id = str(message["id"]).trim();
    const from = str(message["from"]).trim().replace(/^\+/, "");
    const text = str(obj(message["text"])?.["body"]);
    const timestamp = str(message["timestamp"]);
    const body = text.trim();
    if (kind === "audio" || kind === "image") {
      const item = obj(message[kind]);
      const mediaId = str(item?.["id"]);
      const mime = str(item?.["mime_type"]);
      if (!/^\d{5,32}$/.test(mediaId) || !mime.startsWith(kind + "/") || id.length < 5 || id.length > 512 || !/^[1-9][0-9]{6,14}$/.test(from) || !/^[0-9]{1,12}$/.test(timestamp)) { invalid += 1; continue; }
      if (seen.has(id)) continue;
      seen.add(id);
      const caption = str(item?.["caption"]);
      media.push({ id: mediaId, mime, kind, caption, phone_number_id: WHATSAPP_PHONE_NUMBER_ID, message_id: id, from: `+${from}`, name: (names.get(from) ?? "").slice(0,160).trim() || "WhatsApp contact", timestamp });
      continue;
    }
    if (id.length < 5 || id.length > 512 || !/^[1-9][0-9]{6,14}$/.test(from) || body.length < 1 || body.length > 12000 || !/^[0-9]{1,12}$/.test(timestamp)) { invalid += 1; continue; }
    if (seen.has(id)) continue;
    seen.add(id);
    events.push({ phone_number_id: WHATSAPP_PHONE_NUMBER_ID, message_id: id, from: `+${from}`, name: (names.get(from) ?? "").slice(0, 160).trim() || "WhatsApp contact", text: body, timestamp, type: "text" });
  }
  return { kind: "messages", events, ...(media.length ? { media } : {}), unsupported, invalid };
}

/** Checks the intake result. Returns null only when every event was accepted into Test; rejections are final, anything else may be retried. */
export function classifyIngest(result: { data: unknown; error: unknown }, expected: number): IngestFailure | null {
  const error = obj(result.error);
  if (error) {
    const code = str(error["code"]);
    const message = str(error["message"]);
    if (code === "22023") return { transient: false, category: /^[A-Z_]{3,60}$/.test(message) ? message : "invalid_event" };
    if (code === "42501") return { transient: false, category: "not_authorized" };
    return { transient: true, category: /^[A-Za-z0-9]{1,10}$/.test(code) ? `database_${code}` : "network" };
  }
  const data = obj(result.data);
  const results = list(data?.["results"]);
  const ok = data?.["environment"] === "Test" && data["accepted"] === expected && results.length === expected && results.every((r) => typeof obj(r)?.["enquiry_id"] === "string");
  return ok ? null : { transient: false, category: "unexpected_result" };
}

/** Minutes to wait before the next attempt: 1, 5, 15, 60, then 60. */
export function retryDelayMinutes(attempts: number) {
  return [1, 5, 15, 60][Math.max(0, attempts - 1)] ?? 60;
}
