import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type Assignment = { staffId: string; phone: string };
export const meeraFollowupMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.boolean().nullable().parse(input))
  .handler(async ({ context, data }): Promise<boolean> => {
    const { data: admin } = await context.supabase.rpc("command_is_admin");
    if (!admin || context.claims["aal"] !== "aal2")
      throw new Error("Admin two-step verification is required.");
    const { deliveryRpc } = await import("./whatsapp-template-delivery.server");
    const result = await deliveryRpc<boolean>(
      "command_meera_followup_mode",
      data === null ? {} : { _automatic: data },
    );
    if (result.error || typeof result.data !== "boolean")
      throw new Error("Could not read or save the callback follow-up mode.");
    return result.data;
  });

export const handoffAssignment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        staffId: z.string().uuid(),
        phone: z
          .string()
          .trim()
          .regex(/^\+[1-9]\d{7,14}$/, "Enter the number with its country code."),
      })
      .nullable()
      .parse(input),
  )
  .handler(async ({ context, data }): Promise<Assignment | null> => {
    const { data: admin } = await context.supabase.rpc("command_is_admin");
    if (!admin || context.claims["aal"] !== "aal2")
      throw new Error("Admin two-step verification is required.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (
      name: string,
      args: { _staff?: string; _phone?: string },
    ) => PromiseLike<{ data: Assignment | null; error: unknown }>;
    const result = await rpc(
      "command_whatsapp_handoff_assignment",
      data ? { _staff: data.staffId, _phone: data.phone } : {},
    );
    if (result.error) throw new Error("Could not save or load the WhatsApp handoff assignment.");
    return result.data;
  });

export const listStaffHandoffs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data: can, error: permissionError } = await supabase.rpc("command_can", {
      _module: "tasks",
      _action: "view",
    });
    if (permissionError || !can) return [];
    const { data, error } = await supabase
      .from("command_records")
      .select("id,title,reference,owner_name,created_at")
      .eq("module", "tasks")
      .eq("source", "AI Command Centre — WhatsApp staff handoff")
      .eq("is_demo", false)
      .in("status", ["Pending", "Open", "In progress", "Overdue"])
      .in("details->>handoff_kind", ["call_now", "consultation"])
      .order("created_at", { ascending: false })
      .limit(25);
    if (error) throw new Error("Could not load WhatsApp handoffs.");
    return data;
  });

export const checkHandoffVoiceRoutes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: admin } = await context.supabase.rpc("command_is_admin");
    if (!admin || context.claims["aal"] !== "aal2")
      throw new Error("Admin two-step verification is required.");
    const key = process.env["ELEVENLABS_STAFF_ALERT_API_KEY"];
    if (!key) throw new Error("The ElevenLabs callback credential is unavailable.");
    const response = await fetch(
      "https://api.elevenlabs.io/v1/convai/v2/phone-numbers?provider=sip_trunk&supports_outbound=true",
      { headers: { "xi-api-key": key }, redirect: "error", signal: AbortSignal.timeout(5000) },
    );
    if (!response.ok) throw new Error(`ElevenLabs rejected the phone route check (${response.status}).`);
    const parsed = z.object({
      phone_numbers: z.array(z.object({
        phone_number: z.string(),
        phone_number_id: z.string().regex(/^phnum_[a-z0-9]+$/),
      })),
    }).safeParse(await response.json());
    if (!parsed.success) throw new Error("ElevenLabs returned an unexpected phone route list.");
    const number = (digits: string) => parsed.data.phone_numbers
      .find((row) => row.phone_number.replace(/\D/g, "") === digits)?.phone_number_id ?? null;
    return { advisor: number("918064278700"), meera: number("918064276425") };
  });

export const verifyStaffCallbackCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value) => z.enum(["call", "status"]).parse(value))
  .handler(async ({ context, data }) => {
    const { data: admin } = await context.supabase.rpc("command_is_admin");
    if (!admin || context.claims["aal"] !== "aal2")
      throw new Error("Admin two-step verification is required.");
    const key = process.env["ELEVENLABS_STAFF_ALERT_API_KEY"];
    if (!key) throw new Error("The ElevenLabs callback credential is unavailable.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as
      (name: string, args: object) => PromiseLike<{ data: unknown; error: unknown }>;
    const test = async (operation: string, fields: object = {}) => {
      const result = await rpc("command_staff_callback_route_test", { _operation: operation, ...fields });
      if (result.error) throw new Error("Could not verify the callback attempt in the database.");
      return z.object({
        state: z.string().optional(), phone: z.string().optional(),
        provider_status: z.number().nullable().optional(),
        conversation_id: z.string().regex(/^conv_[a-zA-Z0-9_-]+$/).nullable().optional(),
      }).nullable().parse(result.data);
    };
    const provider = (path: string, body?: object) => fetch(`https://api.elevenlabs.io/v1/convai/${path}`, {
      method: body ? "POST" : "GET",
      ...(body ? { body: JSON.stringify(body) } : {}),
      headers: { "xi-api-key": key, "Content-Type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(7500),
    });
    if (data === "call") {
      const { INTERNAL_ADVISOR, ADVISOR_OUTBOUND_LINE, ADVISOR_CALLBACK_BRANCH } =
        await import("./whatsapp-staff-alert.server");
      const claim = await test("claim");
      if (claim?.state !== "claimed") return { message: claim?.state === "already_attempted"
        ? "The single test attempt is already recorded. Check its result."
        : "The staff test number is not configured." };
      let status = 0;
      let conversation: string | null = null;
      try {
        const result = await provider("sip-trunk/outbound-call", {
          agent_id: INTERNAL_ADVISOR,
          agent_phone_number_id: ADVISOR_OUTBOUND_LINE,
          to_number: claim.phone,
          async: true,
          conversation_initiation_client_data: { branch_id: ADVISOR_CALLBACK_BRANCH, dynamic_variables: {
            call_purpose: "urgent_staff_callback",
            lead_reference: "TEST-STAF-CALL",
            requirement: "This is the approved staff routing check. No customer needs a callback.",
            secret__callback_token: "0".repeat(64),
          } },
        });
        status = result.status;
        if (result.ok) {
          const payload = z.object({ success: z.boolean(), conversation_id: z.string().regex(/^conv_[a-zA-Z0-9_-]+$/) })
            .safeParse(await result.json());
          if (payload.success && payload.data.success) conversation = payload.data.conversation_id;
        }
      } catch {
        // A timeout can occur after provider acceptance. The recorded claim remains in place.
      }
      await test("save", { _status: status, _conversation: conversation });
      return { message: conversation ? "ElevenLabs accepted the call to 0755." :
        `The call was not confirmed by ElevenLabs (status ${status || "unknown"}).` };
    }
    const attempt = await test("status");
    if (!attempt) return { message: "No test call has been attempted." };
    if (!attempt.conversation_id) return { message: `No conversation confirmed (status ${attempt.provider_status ?? "pending"}).` };
    const response = await provider(`conversations/${attempt.conversation_id}`);
    if (!response.ok) return { message: `Call accepted. Conversation lookup returned ${response.status}.` };
    const result = z.object({
      status: z.enum(["initiated", "in-progress", "processing", "done", "failed"]).optional(),
      metadata: z.object({ call_duration_secs: z.number().optional() }).optional(),
      transcript: z.array(z.object({ role: z.string(), message: z.string().nullable().optional() })).optional(),
    }).parse(await response.json());
    const answered = result.transcript?.some((turn) => turn.role === "user" && turn.message?.trim());
    return { message: `Provider status: ${result.status ?? "unknown"}. Duration: ${result.metadata?.call_duration_secs ?? 0}s. ${answered ? "Caller speech recorded." : "No caller speech confirmed."}` };
  });
