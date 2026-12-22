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
  })
  .refine(
    (c) =>
      c.STAFF_VOICE_HEAD !== c.STAFF_VOICE_MEERA &&
      c.STAFF_VOICE_GATE_KEY !== c.STAFF_VOICE_READ_KEY &&
      c.STAFF_VOICE_CALLER !== c.STAFF_VOICE_LINE,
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
) {
  const c = config.safeParse(env).data;
  if (
    !c ||
    !brief ||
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
