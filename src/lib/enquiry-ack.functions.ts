import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  ackGate,
  ENQUIRY_ACK_RECIPIENT_SETTING,
  ENQUIRY_ACK_TEMPLATE_ID,
  evaluateAck,
  type AckStatus,
} from "./enquiry-ack-model";
import { brevoCatalogue } from "./message-templates.server";

/** Read-only acceptance check of the website enquiry acknowledgement. Administrators with two-step only; nothing is sent or written. */
export const previewEnquiryAcknowledgement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ enquiry_id: z.string().uuid() }).parse(v))
  .handler(async ({ context, data }): Promise<AckStatus> => {
    const { supabase, userId } = context;
    const [profile, admin] = await Promise.all([
      supabase.from("staff_profiles").select("active").eq("id", userId).maybeSingle(),
      supabase.rpc("command_is_admin"),
    ]);
    if (!profile.data?.active) throw new Error("Inactive account.");
    const gate = ackGate(admin.data === true, context.claims["aal"]);
    if (gate === "mfa") throw new Error("Two-step verification required.");
    if (gate !== "ok") throw new Error("You do not have permission to view this record.");
    const enquiry = (
      await supabase.from("command_records").select("*").eq("id", data.enquiry_id).maybeSingle()
    ).data;
    if (!enquiry) throw new Error("You do not have permission to view this record.");
    const catalogue = await brevoCatalogue(process.env);
    return evaluateAck({
      enquiry,
      template: catalogue.templates.find((t) => t.id === ENQUIRY_ACK_TEMPLATE_ID) ?? null,
      catalogueError: catalogue.error,
      recipientSetting: process.env[ENQUIRY_ACK_RECIPIENT_SETTING],
    });
  });
