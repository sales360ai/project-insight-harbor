import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { briefing } from "./staff-brief";

const config = z
  .object({
    STAFF_VOICE_ENABLED: z.literal("true"),
    STAFF_VOICE_UID: z.string().uuid(),
    STAFF_VOICE_EMAIL: z.string().email(),
    STAFF_VOICE_CALLER: z.string().regex(/^\+91\d{10}$/),
    STAFF_VOICE_LINE: z.string().regex(/^\+91\d{10}$/),
    STAFF_VOICE_MEERA: z.string().regex(/^agent_\w+$/),
    STAFF_VOICE_HEAD: z.string().regex(/^agent_\w+$/),
    STAFF_VOICE_GATE_KEY: z.string().min(40),
    STAFF_VOICE_READ_KEY: z.string().min(40),
    STAFF_VOICE_PILOT: z.literal("true").optional(),
    // Dedicated Internal Sales Head number: the call starts on that agent, with no handoff from Meera.
    STAFF_VOICE_DIRECT_LINE: z
      .string()
      .regex(/^\+91\d{10}$/)
      .optional(),
    STAFF_VOICE_DIRECT_CALLER: z
      .string()
      .regex(/^\+91\d{10}$/)
      .optional(),
  })
  .refine(
    (c) =>
      c.STAFF_VOICE_HEAD !== c.STAFF_VOICE_MEERA &&
      c.STAFF_VOICE_GATE_KEY !== c.STAFF_VOICE_READ_KEY &&
      c.STAFF_VOICE_CALLER !== c.STAFF_VOICE_LINE &&
      (!c.STAFF_VOICE_DIRECT_LINE ||
        (c.STAFF_VOICE_DIRECT_LINE !== c.STAFF_VOICE_LINE &&
          c.STAFF_VOICE_DIRECT_LINE !== c.STAFF_VOICE_DIRECT_CALLER)),
  );

const input = z
  .object({
    op: z.enum(["start", "transfer", "read"]),
    conversation: z.string().regex(/^conv_[a-zA-Z0-9_-]{5,120}$/),
    caller: z.string(),
    destination: z.string(),
    initial: z.string(),
    current: z.string(),
  })
  .strict();

type Args = { op: string; uid: string; cid: string | null; code: string | null };
// The pilot routine stores its own synthetic fixture, so it never receives a summary.
async function exchange(args: Args & { summary_json?: unknown }, pilot = false): Promise<unknown> {
  const db = supabaseAdmin as unknown as {
    rpc: (name: string, args: object) => PromiseLike<{ data: unknown; error: unknown }>;
  };
  const { op, uid, cid, code } = args;
  const r = pilot
    ? await db.rpc("staff_voice_pilot_test", { op, uid, cid, code })
    : await db.rpc("staff_voice_test", args);
  return r.error ? null : r.data;
}
export async function pilotAllowed(email: string) {
  const db = supabaseAdmin as unknown as {
    rpc: (name: string, args: object) => PromiseLike<{ data: unknown; error: unknown }>;
  };
  const r = await db.rpc("staff_voice_pilot_allowed", { _email: email });
  return !r.error && r.data === true;
}
export async function approvePilot(uid: string, aal: unknown, code: string, run = exchange) {
  if (aal !== "aal2" || !/^\d{8}$/.test(code)) return false;
  return (await run({ op: "approve", uid, cid: null, code }, true)) === true;
}
export async function approveVoice(
  uid: string,
  email: unknown,
  aal: unknown,
  code: string,
  brief: ReturnType<typeof briefing>,
  env: Record<string, unknown> = process.env,
  run = exchange,
  area = "leads",
) {
  const c = config.safeParse(env).data;
  if (
    !c ||
    !brief ||
    // On the dedicated number a call may be given one lead's status and nothing else.
    (c.STAFF_VOICE_DIRECT_LINE && area !== "leads") ||
    uid !== c.STAFF_VOICE_UID ||
    email !== c.STAFF_VOICE_EMAIL ||
    aal !== "aal2" ||
    !/^\d{8}$/.test(code)
  )
    return false;
  const { reference, status, approval, updated } = brief;
  return (
    (await run({
      op: "approve",
      uid,
      cid: null,
      code,
      summary_json: { reference, status, approval, updated },
    })) === true
  );
}
// Dedicated Internal Sales Head number: its own staff identity, independent of the Meera and pilot settings.
// The ID is not a secret; STAFF_VOICE_DIRECT_UID may replace it and must then be a valid ID.
const DIRECT_STAFF_UID = "5f3320a4-c1cf-4348-8e70-7289f2ca0d32";
const directConfig = z.object({
  STAFF_VOICE_ENABLED: z.literal("true"),
  STAFF_VOICE_DIRECT_LINE: z.string().regex(/^\+91\d{10}$/),
  STAFF_VOICE_DIRECT_UID: z.string().uuid().default(DIRECT_STAFF_UID),
});
/** One call, one lead status: only the dedicated staff account, signed in with two-step verification, with the code read on its own call. */
export async function approveDirect(
  uid: string,
  aal: unknown,
  code: string,
  brief: ReturnType<typeof briefing>,
  env: Record<string, unknown> = process.env,
  run: (args: Args & { summary_json?: unknown }) => Promise<unknown> = exchange,
) {
  const c = directConfig.safeParse(env).data;
  if (!c || !brief || uid !== c.STAFF_VOICE_DIRECT_UID || aal !== "aal2" || !/^\d{8}$/.test(code))
    return false;
  const { reference, status, approval, updated } = brief;
  return (
    (await run({
      op: "approve",
      uid,
      cid: null,
      code,
      summary_json: { reference, status, approval, updated },
    })) === true
  );
}
export async function voiceTool(
  req: Request,
  env: Record<string, unknown> = process.env,
  run = exchange,
) {
  const reply = (body: object, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  const fallback = { route: "customer_support" };
  try {
    const c = config.safeParse(env).data;
    const key = req.headers.get("authorization");
    if (
      !c ||
      !["Bearer " + c.STAFF_VOICE_GATE_KEY, "Bearer " + c.STAFF_VOICE_READ_KEY].includes(key || "")
    )
      return reply(fallback, 403);
    const raw = await req.text();
    if (raw.length > 2048) return reply(fallback, 400);
    const b = input.safeParse(JSON.parse(raw)).data;
    if (
      b &&
      c.STAFF_VOICE_DIRECT_LINE &&
      c.STAFF_VOICE_DIRECT_CALLER &&
      b.initial === c.STAFF_VOICE_HEAD
    ) {
      const denied = { authorized: false };
      const reading = b.op === "read";
      if (
        b.op === "transfer" ||
        b.current !== c.STAFF_VOICE_HEAD ||
        b.caller !== c.STAFF_VOICE_DIRECT_CALLER ||
        b.destination !== c.STAFF_VOICE_DIRECT_LINE ||
        key !== "Bearer " + (reading ? c.STAFF_VOICE_READ_KEY : c.STAFF_VOICE_GATE_KEY)
      )
        return reply(denied);
      const pilot = c.STAFF_VOICE_PILOT === "true";
      const args = { uid: c.STAFF_VOICE_UID, cid: b.conversation, summary_json: null };
      if (!reading) {
        const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 100000000).padStart(
          8,
          "0",
        );
        return reply(
          (await run({ ...args, op: "start", code }, pilot)) ? { pairing: code } : denied,
        );
      }
      // The approved status is released once: marking it handed fails when unapproved, expired or already used.
      if ((await run({ ...args, op: "transfer", code: null }, pilot)) !== true)
        return reply(denied);
      const brief = await run({ ...args, op: "read", code: null }, pilot);
      return reply(brief ? { authorized: true, brief } : denied);
    }
    if (
      !b ||
      b.caller !== c.STAFF_VOICE_CALLER ||
      b.destination !== c.STAFF_VOICE_LINE ||
      b.initial !== c.STAFF_VOICE_MEERA
    )
      return reply(fallback);
    const read = b.op === "read";
    if (
      key !== "Bearer " + (read ? c.STAFF_VOICE_READ_KEY : c.STAFF_VOICE_GATE_KEY) ||
      b.current !== (read ? c.STAFF_VOICE_HEAD : c.STAFF_VOICE_MEERA)
    )
      return reply(fallback);
    const code =
      b.op === "start"
        ? String(crypto.getRandomValues(new Uint32Array(1))[0]! % 100000000).padStart(8, "0")
        : null;
    const result = await run(
      { op: b.op, uid: c.STAFF_VOICE_UID, cid: b.conversation, code, summary_json: null },
      c.STAFF_VOICE_PILOT === "true",
    );
    if (read && result) return reply({ brief: result });
    if (b.op === "start" && result) return reply({ pairing: code });
    if (b.op === "transfer" && result === true) return reply({ route: "sales_head" });
    return reply(fallback);
  } catch {
    return reply(fallback, 503);
  }
}

const callConfig = z.object({
  STAFF_VOICE_ENABLED: z.literal("true"),
  STAFF_VOICE_HEAD: z.string().regex(/^agent_\w+$/),
  STAFF_VOICE_DIRECT_LINE: z.string().regex(/^\+91\d{10}$/),
  STAFF_VOICE_DIRECT_CALLER: z.string().regex(/^\+91\d{10}$/),
  STAFF_VOICE_WEBHOOK_SECRET: z.string().min(20),
});
const callEvent = z.object({
  type: z.string(),
  data: z.object({
    agent_id: z.string(),
    conversation_id: z.string().regex(/^conv_[a-zA-Z0-9_-]{5,120}$/),
    status: z.string().max(40).optional(),
    metadata: z.object({
      start_time_unix_secs: z.number().int().positive(),
      call_duration_secs: z.number().int().min(0).max(86400),
      termination_reason: z.string().optional(),
      phone_call: z.object({
        direction: z.string(),
        agent_number: z.string(),
        external_number: z.string(),
      }),
    }),
    analysis: z.object({ transcript_summary: z.string().optional() }).nullish(),
  }),
});
async function signed(raw: string, header: string | null, secret: string, now: number) {
  const parts = Object.fromEntries((header ?? "").split(",").map((p) => p.split("=", 2)));
  const t = String(parts["t"] ?? "");
  const given = String(parts["v0"] ?? "");
  if (!/^\d{9,11}$/.test(t) || Math.abs(now / 1000 - Number(t)) > 1800) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(t + "." + raw));
  const want = [...new Uint8Array(mac)].map((x) => x.toString(16).padStart(2, "0")).join("");
  if (given.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}
async function saveStaffCall(event: object) {
  const db = supabaseAdmin as unknown as {
    rpc: (name: string, args: object) => PromiseLike<{ data: unknown; error: unknown }>;
  };
  const r = await db.rpc("command_record_elevenlabs_staff_test_event", { _event: event });
  const d = r.data as { environment?: unknown } | null;
  return !r.error && d?.environment === "Test";
}
/** Signed ElevenLabs post-call receiver: only the exact Internal Sales Head agent on its dedicated number is saved, as a staff-only Test call. */
export async function staffCallEvent(
  req: Request,
  env: Record<string, unknown> = process.env,
  save: (event: object) => Promise<boolean> = saveStaffCall,
  now = Date.now(),
) {
  const reply = (outcome: string, status = 200) =>
    Response.json({ outcome }, { status, headers: { "Cache-Control": "no-store" } });
  try {
    const c = callConfig.safeParse(env).data;
    if (!c) return reply("not_configured", 503);
    const raw = await req.text();
    if (
      raw.length > 4 * 1024 * 1024 ||
      !(await signed(
        raw,
        req.headers.get("elevenlabs-signature"),
        c.STAFF_VOICE_WEBHOOK_SECRET,
        now,
      ))
    )
      return reply("unauthorized", 401);
    const e = callEvent.safeParse(JSON.parse(raw)).data;
    const phone = e?.data.metadata.phone_call;
    // Other agents, other numbers and other event kinds are acknowledged and never stored here.
    if (
      !e ||
      !phone ||
      e.type !== "post_call_transcription" ||
      e.data.agent_id !== c.STAFF_VOICE_HEAD ||
      phone.direction !== "inbound" ||
      phone.agent_number !== c.STAFF_VOICE_DIRECT_LINE ||
      phone.external_number !== c.STAFF_VOICE_DIRECT_CALLER
    )
      return reply("ignored");
    const m = e.data.metadata;
    const iso = (secs: number) => new Date(secs * 1000).toISOString();
    const ok = await save({
      agent_id: e.data.agent_id,
      conversation_id: e.data.conversation_id,
      event_type: "post_call_transcription",
      provider_status: e.data.status ?? null,
      summary: e.data.analysis?.transcript_summary ?? null,
      start_time: iso(m.start_time_unix_secs),
      end_time: iso(m.start_time_unix_secs + m.call_duration_secs),
      duration: m.call_duration_secs,
      end_reason: m.termination_reason ?? null,
    });
    if (!ok) console.error("staff call event: save failed");
    return ok ? reply("recorded") : reply("retry", 503);
  } catch {
    return reply("retry", 503);
  }
}
