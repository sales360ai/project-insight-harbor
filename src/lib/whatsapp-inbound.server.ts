import { verifyWebhookRequest, WebhookError } from "@lovable.dev/webhooks-js";
import type { Json } from "@/integrations/supabase/types";
import type { CustomerTurn } from "./whatsapp-greeting.server";
import { requestUrgentStaffCall } from "./whatsapp-staff-alert.server";
import { classifyIngest, INGEST_BATCH, MAX_ATTEMPTS, planDelivery, retryDelayMinutes, type InboundEvent, type InboundMedia, type IngestFailure } from "./whatsapp-inbound";

export type EventRow = { id: string; event: string; payload: unknown; processed_at: string | null; attempts: number };
type RowPatch = { processed_at?: string; outcome: string; processing_error: string | null; attempts: number; next_attempt_at?: string };
export interface InboundStore {
  /** Stores the delivery, or returns the row already stored for that delivery ID. Throws when it cannot be stored. */
  save(deliveryId: string, event: string, payload: unknown): Promise<{ row: EventRow; duplicate: boolean }>;
  update(id: string, patch: RowPatch): Promise<void>;
  pending(excludeId: string, limit: number): Promise<EventRow[]>;
  ingest(events: InboundEvent[]): Promise<IngestFailure | null>;
  savedMediaText?(media: InboundMedia): Promise<string | null>;
  replyToStaffGreeting?(event: InboundEvent): Promise<void | string>;
}
type WaitUntil = (task: Promise<void>) => void;
type Deps = { secret: string | undefined; store: InboundStore; sleep?: (ms: number) => Promise<void>; waitUntil?: WaitUntil | undefined };

export function requestWaitUntil(request: Request, context?: unknown): WaitUntil | undefined {
  const workerRequest = request as Request & { waitUntil?: WaitUntil };
  if (typeof workerRequest.waitUntil === "function") return workerRequest.waitUntil.bind(request);
  const workerContext = context as { waitUntil?: WaitUntil } | undefined;
  if (typeof workerContext?.waitUntil === "function") return workerContext.waitUntil.bind(workerContext);
  return undefined;
}

const COLUMNS = "id,event,payload,processed_at,attempts";
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Counts and categories only: never message text, names, numbers or IDs. */
const log = (info: Record<string, string | number | boolean>) => console.info(`[whatsapp-webhook] ${JSON.stringify(info)}`);

async function ingestWithRetry(store: InboundStore, events: InboundEvent[], sleep: (ms: number) => Promise<void>) {
  let failure = await store.ingest(events);
  if (failure?.transient) { await sleep(250); failure = await store.ingest(events); }
  return failure;
}

/** Processes one stored delivery. Safe to repeat: the intake function deduplicates by original message ID. */
export async function processRow(store: InboundStore, row: EventRow, sleep: (ms: number) => Promise<void> = pause) {
  const plan = planDelivery(row.event, row.payload);
  const attempts = row.attempts + 1;
  const done = (outcome: string, error: string | null = null) => store.update(row.id, { processed_at: new Date().toISOString(), outcome, processing_error: error, attempts });
  if (plan.kind !== "messages") {
    await done(plan.kind === "status" ? "status_recorded" : plan.kind);
    log(plan.kind === "status" ? { kind: "status", statuses: plan.statuses, failed: plan.failed } : { kind: plan.kind });
    return;
  }
  const { analyseWhatsAppMedia, shouldReplyToProcessedMedia } = await import("./whatsapp-media.server");
  const events: { event: InboundEvent; media?: InboundMedia }[] = plan.events.map((event) => ({ event }));
  let replyDiagnostic: string | null = null;
  const reply = async (event: InboundEvent) => {
    if (!shouldReplyToProcessedMedia(event)) return;
    const diagnostic = await store.replyToStaffGreeting?.(event).catch(() => log({ kind: "staff_reply_error" }));
    if (typeof diagnostic === "string") replyDiagnostic = diagnostic;
  };
  let accepted = 0;
  for (const media of plan.media ?? []) {
    const previous = await store.savedMediaText?.(media);
    if (previous) {
      await reply({ ...media, type: "text", text: previous });
      accepted += 1;
    } else {
      events.push({ event: await analyseWhatsAppMedia(media, process.env), media });
    }
  }
  let rejected = 0;
  let category: string | null = null;
  const defer = async (failure: IngestFailure) => {
    const exhausted = attempts >= MAX_ATTEMPTS;
    await store.update(row.id, { outcome: exhausted ? "needs_review" : "pending", processing_error: failure.category, attempts, next_attempt_at: new Date(Date.now() + retryDelayMinutes(attempts) * 60_000).toISOString() });
    log({ kind: "messages", deferred: true, exhausted, category: failure.category, attempts });
  };
  for (let i = 0; i < events.length; i += INGEST_BATCH) {
    const chunk = events.slice(i, i + INGEST_BATCH);
    const failure = await ingestWithRetry(store, chunk.map(({ event }) => event), sleep);
    if (!failure) {
      accepted += chunk.length;
      for (const { event } of chunk) await reply(event);
      continue;
    }
    const single = chunk.length === 1 ? chunk[0] : undefined;
    if (single?.media) {
      const committed = await store.savedMediaText?.(single.media);
      if (committed) {
        accepted += 1;
        await reply({ ...single.event, text: committed });
        continue;
      }
    }
    if (failure.transient) return defer(failure);
    category = failure.category;
    if (chunk.length === 1) { rejected += 1; continue; }
    // One rejected event must not hold back the rest of its batch.
    for (const { event: single } of chunk) {
      const one = await ingestWithRetry(store, [single], sleep);
      if (!one) {
        accepted += 1;
        await reply(single);
      }
      else if (one.transient) return defer(one);
      else { rejected += 1; category = one.category; }
    }
  }
  const outcome = accepted + rejected === 0 ? "no_text_messages" : rejected === 0 ? "ingested" : accepted === 0 ? "rejected" : "partly_rejected";
  await done(outcome, category ?? replyDiagnostic);
  log({ kind: "messages", accepted, rejected, unsupported: plan.unsupported, invalid: plan.invalid, ...(category ? { category } : {}) });
}

/** Verified receiver for the WhatsApp connector. Answers 200 once the delivery is stored; 5xx only when it could not be stored. */
export async function handleWhatsAppWebhook(request: Request, { secret, store, sleep = pause, waitUntil }: Deps): Promise<Response> {
  const started = Date.now();
  if (!secret) { log({ rejected: "not_configured" }); return new Response("Receiver not configured", { status: 500 }); }
  let payload: unknown;
  try {
    payload = (await verifyWebhookRequest({ req: request, secret, maxBodyBytes: 4 * 1024 * 1024 })).payload;
  } catch (e) {
    log({ rejected: e instanceof WebhookError ? e.code : "verification_error" });
    return new Response("Unauthorized", { status: 401 });
  }
  const deliveryId = (request.headers.get("x-lovable-delivery") ?? "").trim();
  const event = (request.headers.get("x-lovable-event") ?? "").trim();
  if (!deliveryId || !event || deliveryId.length > 200 || event.length > 120) { log({ rejected: "missing_headers" }); return new Response("Bad request", { status: 400 }); }
  let saved: { row: EventRow; duplicate: boolean };
  try { saved = await store.save(deliveryId, event, payload); } catch { log({ rejected: "storage_error" }); return new Response("Storage unavailable", { status: 503 }); }
  if (saved.duplicate && (saved.row.processed_at || saved.row.attempts >= MAX_ATTEMPTS)) { log({ duplicate: true }); return Response.json({ ok: true }); }
  const processDelivery = async () => {
    try { await processRow(store, saved.row, sleep); } catch { log({ kind: "processing_error" }); }
    // Recover earlier due deliveries only while there is time left in this invocation.
    try {
      for (const row of await store.pending(saved.row.id, 3)) {
        if (Date.now() - started > 3000) break;
        await processRow(store, row, sleep);
      }
    } catch { log({ kind: "recovery_error" }); }
  };
  if (waitUntil) {
    waitUntil(processDelivery());
    log({ kind: "delivery_acknowledged", background: true });
  } else {
    await processDelivery();
  }
  return Response.json({ ok: true });
}

export function verifyMetaChallenge(request: Request) {
  const token = process.env["WHATSAPP_META_VERIFY_TOKEN"];
  const query = new URL(request.url).searchParams;
  const challenge = query.get("hub.challenge");
  if (!token || query.get("hub.mode") !== "subscribe" ||
    query.get("hub.verify_token") !== token || !challenge || !/^\d{1,32}$/.test(challenge)) {
    return new Response("Forbidden", { status: 403 });
  }
  return new Response(challenge, { headers: { "Content-Type": "text/plain" } });
}

export async function receiveMetaWhatsAppMedia(request: Request, waitUntil?: WaitUntil) {
  const secret = process.env["WHATSAPP_META_APP_SECRET"];
  const rawSignature = request.headers.get("x-hub-signature-256") ?? "";
  if (!secret || !/^sha256=[a-fA-F0-9]{64}$/.test(rawSignature))
    return new Response("Unauthorized", { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > 1024 * 1024)
    return new Response("Too large", { status: 413 });
  const raw = await request.arrayBuffer();
  if (raw.byteLength > 1024 * 1024) return new Response("Too large", { status: 413 });
  const bytes = Uint8Array.from(rawSignature.slice(7).match(/../g) ?? [], (part) => parseInt(part,16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  if (!await crypto.subtle.verify("HMAC", key, bytes, raw))
    return new Response("Unauthorized", { status: 401 });
  let payload: { object?: string; entry?: { id?: string; changes?: { field?: string; value?: { messages?: { type?: string }[] } }[] }[] };
  try { payload = JSON.parse(new TextDecoder().decode(raw)); }
  catch { return new Response("Bad request", { status: 400 }); }
  if (payload?.object !== "whatsapp_business_account" || !Array.isArray(payload.entry))
    return Response.json({ok:true});
  const store = await databaseStore();
  const pending: EventRow[] = [];
  const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", raw))].map((value) => value.toString(16).padStart(2,"0")).join("");
  try {
    for (const [entryIndex, entry] of payload.entry.entries()) {
      for (const [changeIndex, change] of (entry.changes ?? []).entries()) {
        if (change.field !== "messages" || !Array.isArray(change.value?.messages)) continue;
        const messages = change.value.messages.filter((message) => message.type === "audio" || message.type === "image");
        if (!messages.length) continue;
        const mediaPayload = { object: payload.object, entry: [{ id: entry.id, changes: [{ field:"messages", value:{ ...change.value, messages } }] }] };
        if (planDelivery("whatsapp.message",mediaPayload).kind !== "messages") continue;
        const saved = await store.save(`meta-media-${digest}-${entryIndex}-${changeIndex}`, "whatsapp.message",mediaPayload);
        if (!saved.row.processed_at && saved.row.attempts < MAX_ATTEMPTS) pending.push(saved.row);
      }
    }
  } catch { return new Response("Storage unavailable", { status: 503 }); }
  if (pending.length) {
    const processMedia = async () => {
      for (const row of pending) await processRow(store,row).catch(() => log({kind:"media_processing_error"}));
    };
    if (waitUntil) waitUntil(processMedia());
    else await processMedia();
  }
  return Response.json({ok:true});
}

export async function receiveWhatsAppWebhook(request: Request, waitUntil?: WaitUntil) {
  return handleWhatsAppWebhook(request, {
    secret: process.env["WHATSAPP_API_KEY"], store: await databaseStore(), waitUntil,
  });
}

/** Store backed by the private delivery log and the server-only Test intake function. */
export async function databaseStore(): Promise<InboundStore> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { replyToStaffGreeting } = await import("./whatsapp-greeting.server");
  const table = () => supabaseAdmin.from("whatsapp_webhook_events");
  return {
    async save(deliveryId, event, payload) {
      const inserted = await table().insert({ delivery_id: deliveryId, event, payload: payload as Exclude<Json, null> }).select(COLUMNS).single();
      if (inserted.data) return { row: inserted.data, duplicate: false };
      if (inserted.error?.code !== "23505") throw new Error("insert failed");
      const existing = await table().select(COLUMNS).eq("delivery_id", deliveryId).single();
      if (!existing.data) throw new Error("read failed");
      return { row: existing.data, duplicate: true };
    },
    async update(id, patch) {
      const { error } = await table().update(patch).eq("id", id);
      if (error) throw new Error("update failed");
    },
    async pending(excludeId, limit) {
      const { data, error } = await table().select(COLUMNS).is("processed_at", null).lt("attempts", MAX_ATTEMPTS).lte("next_attempt_at", new Date().toISOString()).neq("id", excludeId).order("next_attempt_at").limit(limit);
      if (error) throw new Error("pending read failed");
      return data;
    },
    async ingest(events) {
      try {
        const isMedia = events.some((event) => /^\[WhatsApp (voice note|image)\]/.test(event.text));
        const { data, error } = await supabaseAdmin.rpc("command_ingest_whatsapp_test_batch", { _events: events }).abortSignal(AbortSignal.timeout(isMedia ? 7500 : 2500));
        return classifyIngest({ data, error }, events.length);
      } catch { return { transient: true, category: "network" }; }
    },
    async savedMediaText(media) {
      const { data, error } = await supabaseAdmin.from("command_records").select("details")
        .eq("module", "leads").eq("environment", "Test").eq("is_demo", false)
        .eq("source", "AI Command Centre — WhatsApp Test")
        .eq("details->>whatsapp_message_id", media.message_id)
        .eq("details->>phone", media.from).maybeSingle();
      if (error || !data?.details || typeof data.details !== "object" || Array.isArray(data.details)) return null;
      const text = data.details["original_text"];
      const marker = media.kind === "audio" ? "[WhatsApp voice note]" : "[WhatsApp image]";
      return typeof text === "string" && text.startsWith(marker + "\n") ? text : null;
    },
    async replyToStaffGreeting(event) {
      let urgentTask: string | undefined;
      const db = supabaseAdmin as unknown as {
        rpc: (name: string, args: object) => PromiseLike<{ data: unknown; error: unknown }>;
      };
      const result = await replyToStaffGreeting(event, process.env, async (message) => {
        const { data, error } = await db.rpc("command_claim_whatsapp_staff_greeting", {
          _message_id: message.message_id, _recipient: message.from,
        });
        return !error && data === true;
      }, undefined, undefined, async (message) => {
        const { data, error } = await supabaseAdmin.from("command_records").select("reference")
          .eq("module", "leads").eq("environment", "Test").eq("is_demo", false)
          .eq("source", "AI Command Centre — WhatsApp Test")
          .eq("details->>whatsapp_message_id", message.message_id)
          .eq("details->>phone", message.from).maybeSingle();
        return error ? null : data?.reference ?? null;
      }, async (message) => {
        const { data, error } = await db.rpc("command_claim_whatsapp_customer_reply", {
          _message_id: message.message_id, _recipient: message.from,
        });
        if (error || !data || typeof data !== "object" || !("enquiry_reference" in data) ||
          typeof data.enquiry_reference !== "string" || !("history" in data) || !Array.isArray(data.history)) return null;
        const turn = data as CustomerTurn;
        try {
          const {loadAgentKnowledge} = await import("./agent-knowledge.server");
          return {...turn, knowledge: await loadAgentKnowledge("Riya", message.text)};
        } catch {
          return turn;
        }
      }, async (message) => {
        const { data, error } = await db.rpc("command_whatsapp_inbox_automation_allowed", {
          _message_id: message.message_id, _recipient: message.from,
        });
        return !error && data === true;
      }, async (message, kind, requirement) => {
        const { data, error } = await db.rpc("command_queue_whatsapp_sales_handoff_test", {
          _message_id: message.message_id, _kind: kind,
          _requirement: requirement, _preference: null,
        });
        const queued = !error && data !== null && typeof data === "object" && "state" in data &&
          (data.state === "queued" || data.state === "already_queued");
        if (queued && kind === "call_now" && "task_reference" in data && typeof data.task_reference === "string") {
          urgentTask = data.task_reference;
        }
        return queued;
      });
      if (result.state === "skipped") return;
      const record = {
        _message_id: event.message_id,
        _state: result.state,
        _provider_id: result.state === "accepted" ? result.messageId : null,
      };
      const saved = result.scope === "customer" ? await db.rpc("command_record_whatsapp_customer_reply", {
        ...record, _reply_text: result.state === "accepted" ? result.reply : null,
      }) : await db.rpc("command_record_whatsapp_staff_greeting", record);
      log({ kind: "whatsapp_reply", state: result.state, scope: result.scope,
        ...(result.state === "accepted" ? { format: result.format } : {}),
        saved: !saved.error && saved.data === true });
      if (urgentTask) {
        const state = await requestUrgentStaffCall(urgentTask, process.env["ELEVENLABS_STAFF_ALERT_API_KEY"], db.rpc.bind(db));
        log({ kind: "urgent_staff_call", state });
      }
      if (result.state === "accepted" && event.text.startsWith("[WhatsApp voice note]\n")) {
        return result.format === "text" ? (result.voiceFailure ?? "voice_text_fallback") : "reply_" + result.format;
      }
      return undefined;
    },
  };
}
