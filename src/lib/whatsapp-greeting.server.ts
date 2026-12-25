import { WHATSAPP_PHONE_NUMBER_ID, type InboundEvent } from "./whatsapp-inbound";

const greeting = "Hi, thanks for contacting Sales360.ai. What would you like help with today?";
type Env = Record<string, string | undefined>;
type Claim = (event: InboundEvent) => Promise<boolean>;

export async function replyToStaffGreeting(
  event: InboundEvent,
  env: Env,
  claim: Claim,
  fetcher: typeof fetch = fetch,
  now = Date.now(),
) {
  const age = now - Number(event.timestamp) * 1000;
  if (
    event.phone_number_id !== WHATSAPP_PHONE_NUMBER_ID ||
    !/^\+91\d{10}$/.test(event.from) ||
    !/^(?:hi|hello|hey)[!.\s]*$/i.test(event.text.trim()) ||
    !Number.isFinite(age) || age < -60_000 || age > 15 * 60_000 ||
    !env["LOVABLE_API_KEY"] || !env["WHATSAPP_API_KEY"]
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
    const res = await send({
        messaging_product: "whatsapp", to: event.from.slice(1), type: "text",
        text: { body: greeting },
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
