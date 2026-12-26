import { WHATSAPP_PHONE_NUMBER_ID, type InboundEvent } from "./whatsapp-inbound";

const greeting = "Hi, thanks for contacting Sales360.ai. What would you like help with today?";
type Env = Record<string, string | undefined>;
type Claim = (event: InboundEvent) => Promise<boolean>;
type FindEnquiry = (event: InboundEvent) => Promise<string | null>;

async function riyaGreeting(
  event: InboundEvent,
  env: Env,
  findEnquiry: FindEnquiry,
  fetcher: typeof fetch,
) {
  const target = env["N8N_RIYA_PILOT_URL"];
  const key = env["N8N_RIYA_PILOT_KEY"];
  if (!target || !key) return null;
  const url = new URL(target);
  if (url.origin !== "https://n8n-mw1q.srv1084415.hstgr.cloud" ||
      url.pathname !== "/webhook/sales360-riya-whatsapp-pilot" || url.username || url.password || url.search || url.hash) return null;
  const reference = await findEnquiry(event);
  if (!reference || !/^ENQ-[A-Z0-9-]{4,48}$/.test(reference)) return null;
  const response = await fetcher(url, {
    method: "POST",
    headers: { "X-Sales360-Riya-Key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ environment: "Test", message_id: event.message_id,
      conversation_key: "riya-staff-pilot", enquiry_reference: reference, text: event.text }),
    signal: AbortSignal.timeout(18000),
    redirect: "error",
  });
  if (!response.ok) return null;
  const result = await response.json();
  if (result?.message_id !== event.message_id || result?.state !== "answer" ||
      typeof result.reply_preview !== "string") return null;
  const reply = result.reply_preview.trim();
  return reply.length > 0 && reply.length <= 1400 ? reply : null;
}

export async function replyToStaffGreeting(
  event: InboundEvent,
  env: Env,
  claim: Claim,
  fetcher: typeof fetch = fetch,
  now = Date.now(),
  findEnquiry?: FindEnquiry,
) {
  const age = now - Number(event.timestamp) * 1000;
  const useRiya = Boolean(env["N8N_RIYA_PILOT_URL"] || env["N8N_RIYA_PILOT_KEY"]);
  if (
    event.phone_number_id !== WHATSAPP_PHONE_NUMBER_ID ||
    !/^\+91\d{10}$/.test(event.from) ||
    !/^(?:hi|hello|hey)[!.\s]*$/i.test(event.text.trim()) ||
    !Number.isFinite(age) || age < -60_000 || age > 15 * 60_000 ||
    !env["LOVABLE_API_KEY"] || !env["WHATSAPP_API_KEY"] ||
    (useRiya && (!findEnquiry || !env["N8N_RIYA_PILOT_URL"] || !env["N8N_RIYA_PILOT_KEY"]))
  ) return { state: "skipped" } as const;
  if (!(await claim(event))) return { state: "skipped" } as const;
  const send = (body: object, timeout: number) =>
    fetcher("https://connector-gateway.lovable.dev/whatsapp/messages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env["LOVABLE_API_KEY"]}`,
        "X-Connection-Api-Key": env["WHATSAPP_API_KEY"],
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
      redirect: "error",
    });
  try {
    await send({
      messaging_product: "whatsapp", status: "read", message_id: event.message_id,
      typing_indicator: { type: "text" },
    }, 2000);
  } catch {
    // A receipt failure must not prevent the customer reply.
  }
  try {
    const reply = useRiya && findEnquiry ? await riyaGreeting(event, env, findEnquiry, fetcher) : greeting;
    if (reply === null) return { state: "rejected" as const };
    const res = await send({
        messaging_product: "whatsapp", to: event.from.slice(1), type: "text",
        text: { body: reply },
    }, 6000);
    if (!res.ok) return { state: res.status >= 500 ? "unconfirmed" : "rejected" } as const;
    const body = await res.json();
    const messageId = body?.messages?.[0]?.id;
    return typeof messageId === "string" && /^wamid\.[\w.+=/-]{4,490}$/.test(messageId)
      ? { state: "accepted" as const, messageId }
      : { state: "unconfirmed" as const };
  } catch {
    // A timeout can occur after acceptance. Do not resend.
    return { state: "unconfirmed" } as const;
  }
}
