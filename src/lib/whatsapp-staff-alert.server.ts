type Rpc = (name: string, args: object) => PromiseLike<{ data: unknown; error: unknown }>;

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
  if ("agent_id" in data && "agent_phone_number_id" in data && "to_number" in data &&
      "lead_reference" in data && typeof data.to_number === "string" &&
      /^\+[1-9]\d{7,14}$/.test(data.to_number)) {
    try {
      const response = await send("https://api.elevenlabs.io/v1/convai/sip-trunk/outbound-call", {
        method: "POST",
        headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({
          agent_id: data.agent_id,
          agent_phone_number_id: data.agent_phone_number_id,
          to_number: data.to_number,
          async: true,
          conversation_initiation_client_data: {
            dynamic_variables: { lead_reference: data.lead_reference },
          },
        }),
      });
      const result = response.ok ? await response.json() : null;
      if (result?.success === true && typeof result.conversation_id === "string" &&
          /^conv_[a-zA-Z0-9_-]{5,120}$/.test(result.conversation_id)) {
        conversationId = result.conversation_id;
      }
    } catch {
      // A call may already have been accepted. Keep the claim and never redial automatically.
    }
  }

  const recorded = await rpc("command_record_whatsapp_staff_alert_test", {
    _task_reference: reference,
    _conversation_id: conversationId,
  });
  if (recorded.error) return "outcome_write_failed";
  return conversationId ? "requested" : "unconfirmed";
}
