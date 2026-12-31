import { WHATSAPP_PHONE_NUMBER_ID, type InboundEvent } from "./whatsapp-inbound";

const greeting = "Hi, thanks for contacting Sales360.ai. What would you like help with today?";
type Env = Record<string, string | undefined>;
type Claim = (event: InboundEvent) => Promise<boolean>;
type FindEnquiry = (event: InboundEvent) => Promise<string | null>;
type HandoffKind = "call_now" | "consultation";
type QueueHandoff = (event: InboundEvent, kind: HandoffKind, requirement: string) => Promise<boolean>;
export type CustomerTurn = {
  enquiry_reference: string;
  history: Array<{ user?: string; assistant?: string }>;
  knowledge?: Array<{ reference: string; title: string; text: string }>;
};

// Only an explicit request in the current message can create a staff action.
export function requestedWhatsAppHandoff(message: string): HandoffKind | null {
  const input = message.trim().replace(/[‘’]/g, "'")
    .replace(/\b(i|we)\s+d(?=\s+like\s+to\b)/gi, "$1'd");
  if (/\b(?:don'?t|do not|not now|no need|cancel)\b/i.test(input)) return null;
  if (/\b(?:call me|(?:can|could) (?:i|we) (?:talk|speak)|(?:want|need|would like|i'd like|we'd like) to (?:talk|speak|discuss (?:this|it)))\b[^.!?\n]{0,60}\b(?:now|right away|immediately|asap)\b/i.test(input))
    return "call_now";
  const booking = /\b(?:please (?:book|schedule|arrange)|(?:can|could|would) (?:you|we|i) (?:book|schedule|arrange)|(?:want|need|would like|i'd like|we'd like) to (?:book|schedule|arrange))\s+(?:(?:a|an|the)\s+)?(?:(?:short|brief|quick|free|initial|introductory)\s+){0,2}(?:consultation|appointment|meeting|call)\b/i.exec(input);
  if (!booking) return null;
  const timing = input.slice(booking.index + booking[0].length).split(/[.!?\n]/, 1)[0] ?? "";
  const futureSlot = /\b(?:tomorrow|later|next\s+\w+|(?:on|for) (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:at|on|for)\s+\d+)\b/i;
  if (!futureSlot.test(timing) && /\b(?:right now|now|right away|immediately|asap)\b/i.test(timing))
    return "call_now";
  return "consultation";
}

function handoffRequirement(event: InboundEvent, turn: CustomerTurn) {
  const clean = (text: string) => text.trim().replace(/\s+/g, " ")
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "[email]")
    .replace(/\+?\b\d[\d ()-]{8,16}\d\b/g, "[phone]");
  const prior = turn.history.flatMap(({ user }) => {
    if (typeof user !== "string" || user.trim() === event.text.trim() ||
        requestedWhatsAppHandoff(user) || !/\s/.test(user.trim()) ||
        /\b(?:password|passcode|otp|pin|api key)\b/i.test(user)) return [];
    return [clean(user).slice(0, 170)];
  }).slice(-2);
  return [...prior, clean(event.text).slice(0, 140)].join(" / ").slice(-350);
}

async function riyaGreeting(
  event: InboundEvent,
  env: Env,
  turn: CustomerTurn,
  conversationKey: string,
  fetcher: typeof fetch,
) {
  const target = env["N8N_RIYA_PILOT_URL"];
  const key = env["N8N_RIYA_PILOT_KEY"];
  if (!target || !key) return null;
  const url = new URL(target);
  if (url.origin !== "https://n8n-mw1q.srv1084415.hstgr.cloud" ||
      url.pathname !== "/webhook/sales360-riya-whatsapp-pilot" || url.username || url.password || url.search || url.hash) return null;
  if (!/^ENQ-[A-Z0-9-]{4,48}$/.test(turn.enquiry_reference)) return null;
  const history = turn.history.slice(-6).flatMap(({ user, assistant }) => [
    { role: "user", text: user, conversation_key: conversationKey },
    { role: "assistant", text: assistant, conversation_key: conversationKey },
  ]).filter(({ text }) => typeof text === "string" && text.length > 0);
  const response = await fetcher(url, {
    method: "POST",
    headers: { "X-Sales360-Riya-Key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ environment: "Test", message_id: event.message_id,
      conversation_key: conversationKey, enquiry_reference: turn.enquiry_reference, text: event.text, history,
      ...(turn.knowledge?.length ? {knowledge_sources: turn.knowledge} : {}) }),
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
  claimCustomer?: (event: InboundEvent) => Promise<CustomerTurn | null>,
  automationAllowed?: (event: InboundEvent) => Promise<boolean>,
  queueHandoff?: QueueHandoff,
) {
  const age = now - Number(event.timestamp) * 1000;
  const useRiya = Boolean(env["N8N_RIYA_PILOT_URL"] || env["N8N_RIYA_PILOT_KEY"]);
  const connectionKey = env["WHATSAPP_API_KEY"];
  if (
    event.phone_number_id !== WHATSAPP_PHONE_NUMBER_ID ||
    !/^\+[1-9]\d{6,14}$/.test(event.from) || !event.text.trim() || event.text.length > 4000 ||
    /^(?:please +)?(?:stop|unsubscribe|opt[ -]?out)[.!\s]*$/i.test(event.text.trim()) ||
    /\b(?:stop (?:messaging|contacting|texting)|do not contact|don.t contact|unsubscribe)\b/i.test(event.text) ||
    !Number.isFinite(age) || age < -60_000 || age > 15 * 60_000 ||
    !env["LOVABLE_API_KEY"] || !connectionKey ||
    (useRiya && (!findEnquiry || !env["N8N_RIYA_PILOT_URL"] || !env["N8N_RIYA_PILOT_KEY"]))
  ) return { state: "skipped" } as const;
  if (automationAllowed && !(await automationAllowed(event))) return { state: "skipped" } as const;
  const customerTurn = useRiya && claimCustomer ? await claimCustomer(event) : null;
  if (!customerTurn && (!/^\+91\d{10}$/.test(event.from) ||
    !/^(?:hi|hello|hey)[!.\s]*$/i.test(event.text.trim()) || !(await claim(event)))) {
    return { state: "skipped" } as const;
  }
  const scope = customerTurn ? "customer" as const : "pilot" as const;
  const send = (body: object, timeout: number) =>
    fetcher("https://connector-gateway.lovable.dev/whatsapp/messages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env["LOVABLE_API_KEY"]}`,
        "X-Connection-Api-Key": connectionKey,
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
    let reply: string | null = greeting;
    const handoff = customerTurn ? requestedWhatsAppHandoff(event.text) : null;
    const queued = handoff && customerTurn && queueHandoff &&
      await queueHandoff(event, handoff, handoffRequirement(event, customerTurn)).catch(() => false);
    if (queued) {
      reply = handoff === "call_now"
        ? "I’ve passed your callback request to our team as a priority."
        : "I’ve shared your consultation request with our team. The appointment time is pending confirmation.";
    } else if (handoff) {
      reply = "I couldn’t confirm that your request reached the team. You can reach us here: https://sales360-revenue-orbit-live.vercel.app/contact";
    } else if (useRiya && findEnquiry) {
      const turn = customerTurn ?? { enquiry_reference: await findEnquiry(event) ?? "", history: [] };
      reply = await riyaGreeting(event, env, turn, customerTurn ? "riya-customer-reply" : "riya-staff-pilot", fetcher);
    }
    if (reply === null) return { state: "rejected" as const, scope };
    if (automationAllowed && !(await automationAllowed(event))) return { state: "rejected" as const, scope };
    const voiceReply = event.text.startsWith("[WhatsApp voice note]\n") && customerTurn;
    const media = voiceReply ? await import("./whatsapp-media.server") : null;
    const recipient = { messaging_product: "whatsapp", to: event.from.slice(1) };
    let format: "voice" | "audio" | "text" = "text";
    let voiceFailure: string | undefined;
    let res: Response | undefined;
    if (media) {
      const transport = media.whatsappMediaTransport(env, "messages", true);
      for (const encoding of ["opus", "mp3"] as const) {
        const attachment = await media.makeWhatsAppAudioReply(reply, env, fetcher, encoding);
        if ("error" in attachment) {
          voiceFailure = attachment.error;
          if (attachment.error === "speech_not_configured") break;
          continue;
        }
        if (automationAllowed && !(await automationAllowed(event))) return { state: "rejected" as const, scope };
        const response = await fetcher(transport.url, {
          method: "POST", headers: transport.headers, redirect: "error", signal: AbortSignal.timeout(10000),
          body: JSON.stringify({ ...recipient, type: "audio", audio: { id: attachment.id, ...(attachment.voice ? { voice: true } : {}) } }),
        });
        if (response.status === 400 || response.status === 415) {
          voiceFailure = "audio_send_http_" + response.status;
          await response.body?.cancel().catch(() => {});
          continue;
        }
        if (response.status >= 400 && response.status < 500) {
          voiceFailure = "audio_send_http_" + response.status;
          await response.body?.cancel().catch(() => {});
          break;
        }
        res = response;
        format = attachment.voice ? "voice" : "audio";
        break;
      }
    }
    if (automationAllowed && !(await automationAllowed(event))) return { state: "rejected" as const, scope };
    res ??= await send({ ...recipient, type: "text", text: { body: reply } }, 6000);
    if (!res.ok) return { state: res.status >= 500 ? "unconfirmed" : "rejected", scope } as const;
    const body = await res.json();
    const messageId = body?.messages?.[0]?.id;
    return typeof messageId === "string" && /^wamid\.[\w.+=/-]{4,490}$/.test(messageId)
      ? { state: "accepted" as const, messageId, reply, scope, format, voiceFailure }
      : { state: "unconfirmed" as const, scope };
  } catch {
    // A timeout can occur after acceptance. Do not resend.
    return { state: "unconfirmed", scope } as const;
  }
}
