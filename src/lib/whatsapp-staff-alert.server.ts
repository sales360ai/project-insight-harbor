type Rpc = (name: string, args: object) => PromiseLike<{ data: unknown; error: unknown }>;
export const INTERNAL_ADVISOR = "agent_0001mad3z25aeapvmenk9xvkv4em";
const MEERA = "agent_6101m86x65nqfrbbgqta2dkb94hh";
export const ADVISOR_CALLBACK_BRANCH = "agtbrch_4801mayndy7vem0vtm6pq89s4q5k";
const MEERA_CALLBACK_BRANCH = "agtbrch_3601mayncwjxevz92m274smhkmrm";
export const ADVISOR_OUTBOUND_LINE = "phnum_1101makrextjf3kax9s01gt6k817";
const MEERA_OUTBOUND_LINE = "phnum_2701m9w9mcjxfmavvbgaxk0787vn";

async function requestSipCall(
  apiKey: string,
  agent: string,
  branch: string,
  caller: unknown,
  recipient: unknown,
  variables: Record<string, unknown>,
  send: typeof fetch,
) {
  if (typeof caller !== "string" || !/^phnum_[a-z0-9]+$/.test(caller) ||
      typeof recipient !== "string" || !/^\+[1-9]\d{7,14}$/.test(recipient)) return null;
  try {
    const response = await send("https://api.elevenlabs.io/v1/convai/sip-trunk/outbound-call", {
      method: "POST",
      headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        agent_id: agent, agent_phone_number_id: caller, to_number: recipient, async: true,
        conversation_initiation_client_data: { branch_id: branch, dynamic_variables: variables },
      }),
    });
    const result = response.ok ? await response.json() : null;
    if (result?.success === true && typeof result.conversation_id === "string" &&
        /^conv_[a-zA-Z0-9_-]{5,120}$/.test(result.conversation_id)) {
      return result.conversation_id as string;
    }
  } catch {
    // The provider may already have accepted the call. Never redial automatically.
  }
  return null;
}

export async function requestUrgentStaffCall(
  reference: string,
  apiKey: string | undefined,
  rpc: Rpc,
  send = fetch,
) {
  if (!apiKey) return "credential_required";

  const { data, error } = await rpc("command_claim_whatsapp_staff_alert_test", {
    _task_reference: reference,
  });
  if (error || !data || typeof data !== "object" || !("state" in data)) return "claim_failed";
  if (data.state !== "claimed") return "not_dispatched";

  let conversationId: string | null = null;
  if ("agent_id" in data && data.agent_id === INTERNAL_ADVISOR &&
      "agent_phone_number_id" in data && data.agent_phone_number_id === ADVISOR_OUTBOUND_LINE &&
      "to_number" in data && "lead_reference" in data &&
      "decision_token" in data && typeof data.decision_token === "string" &&
      /^[a-f0-9]{64}$/.test(data.decision_token)) {
    conversationId = await requestSipCall(apiKey, INTERNAL_ADVISOR, ADVISOR_CALLBACK_BRANCH, data.agent_phone_number_id, data.to_number, {
      call_purpose: "urgent_staff_callback",
      lead_reference: data.lead_reference,
      requirement: "requirement" in data ? data.requirement ?? "" : "",
      secret__callback_token: data.decision_token,
    }, send);
  }

  const recorded = await rpc("command_record_whatsapp_staff_alert_test", {
    _task_reference: reference,
    _conversation_id: conversationId,
  });
  if (recorded.error) return "outcome_write_failed";
  return conversationId ? "requested" : "unconfirmed";
}

export async function staffCallbackDecision(
  request: Request,
  rpc: Rpc,
  apiKey: string | undefined,
  meeraNumber: string | undefined,
  send = fetch,
) {
  const respond = (state: string, status = 200) =>
    Response.json({ state }, { status, headers: { "Cache-Control": "no-store" } });
  const token = request.headers.get("x-callback-token");
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return respond("denied", 403);
  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > 2048) return respond("invalid", 400);
    body = JSON.parse(raw);
  } catch {
    return respond("invalid", 400);
  }
  const conversationId = body?.["conversation_id"];
  const decision = body?.["decision"];
  if (typeof conversationId !== "string" || !/^conv_[a-zA-Z0-9_-]{5,120}$/.test(conversationId) ||
      (decision !== "staff_takes_over" && decision !== "delegate_to_meera")) {
    return respond("invalid", 400);
  }
  const ready = Boolean(apiKey && meeraNumber === MEERA_OUTBOUND_LINE);
  const { data, error } = await rpc("command_decide_whatsapp_staff_callback", {
    _token: token, _conversation: conversationId, _decision: decision, _meera_ready: ready,
  });
  if (error || !data || typeof data !== "object" || !("state" in data) || typeof data.state !== "string") {
    return respond("unavailable", 503);
  }
  if (data.state !== "meera_claimed") return respond(data.state, data.state === "denied" ? 403 : 200);
  if (!ready || !apiKey || !("task_reference" in data) || !("to_number" in data)) return respond("unavailable", 503);
  const conversation = await requestSipCall(apiKey, MEERA, MEERA_CALLBACK_BRANCH, meeraNumber, data.to_number, {
    call_purpose: "customer_requested_callback",
    lead_reference: "lead_reference" in data ? data.lead_reference : "",
    requirement: "requirement" in data ? data.requirement ?? "" : "",
  }, send);
  const saved = await rpc("command_record_whatsapp_meera_callback", {
    _task_reference: data.task_reference, _conversation: conversation,
  });
  if (saved.error || saved.data !== true) return respond("dispatch_unverified", 503);
  return respond(conversation ? "meera_call_requested" : "meera_call_unconfirmed");
}
