import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isVerifiedWhatsApp } from "./whatsapp-inbox-model";
import { savedAudienceIds } from "./outreach-model";

const ids = z.array(z.string().uuid()).min(1).max(200);
const fields = z.object({
  id: z.string().uuid(),
  request: z.string().uuid(),
  values: z.record(z.string().regex(/^\d+$/), z.string().trim().max(1024)),
});

const instructions = [
  "Customer messaging is paused.",
  "Recorded WhatsApp permission is required for this follow-up.",
  "The campaign audience or content has changed. Request approval again.",
  "An approved WhatsApp marketing campaign is required.",
];

export const scheduleWhatsAppFollowUp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value) =>
    fields
      .extend({
        due: z.string().datetime({ offset: true }),
        name: z.string().min(1).max(512),
        language: z.string().min(1).max(6),
      })
      .parse(value),
  )
  .handler(async ({ context, data }) => {
    const [permission, record] = await Promise.all([
      context.supabase.rpc("command_can", { _module: "inbox", _action: "send" }),
      context.supabase.from("command_records").select("*").eq("id", data.id).maybeSingle(),
    ]);
    if (
      !permission.data ||
      !record.data ||
      record.data.module !== "inbox" ||
      !isVerifiedWhatsApp(record.data)
    )
      throw new Error("This WhatsApp conversation is unavailable.");
    const delay = new Date(data.due).getTime() - Date.now();
    if (delay < 0 || delay > 30 * 86400000)
      throw new Error("Choose a future follow-up time within the next 30 days.");
    const { approvedWhatsAppTemplate, templateBody, deliveryRpc } =
      await import("./whatsapp-template-delivery.server");
    const template = await approvedWhatsAppTemplate(data.name, data.language);
    const result = await deliveryRpc<number>("command_queue_whatsapp_template", {
      _id: data.id,
      _request: data.request,
      _staff: context.userId,
      _name: template.name,
      _language: template.language,
      _category: template.category,
      _body: templateBody(template, data.values),
      _parameters: data.values,
      _due: data.due,
    });
    if (result.error)
      throw new Error(
        instructions.includes(result.error.message)
          ? result.error.message
          : "Could not schedule the WhatsApp follow-up.",
      );
    return { queued: result.data ?? 0 };
  });

export const sendApprovedWhatsAppCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value) => fields.parse(value))
  .handler(async ({ context, data }) => {
    const [permission, record] = await Promise.all([
      context.supabase.rpc("command_can", { _module: "campaigns", _action: "send" }),
      context.supabase.from("command_records").select("*").eq("id", data.id).maybeSingle(),
    ]);
    const campaign = record.data;
    if (
      !permission.data ||
      campaign?.module !== "campaigns" ||
      campaign.approval_state !== "Approved"
    )
      throw new Error("Permission to send an approved campaign is required.");
    const details = (campaign.details ?? {}) as Record<string, unknown>;
    const saved = savedAudienceIds(details)?.ids;
    if (!saved?.length || saved.length > 200)
      throw new Error("Select an explicit audience of up to 200 customers and request approval.");
    const viewers = await context.supabase
      .from("command_records")
      .select("id")
      .eq("module", "customers")
      .in("id", saved);
    if (viewers.error || viewers.data.length !== new Set(saved).size)
      throw new Error("The approved audience contains customers outside your workspace access.");
    const { name, language } = z
      .object({ name: z.string(), language: z.string() })
      .parse(details["whatsapp_template"]);
    const { approvedWhatsAppTemplate, templateBody, deliveryRpc } =
      await import("./whatsapp-template-delivery.server");
    const template = await approvedWhatsAppTemplate(name, language);
    if (template.category !== "MARKETING")
      throw new Error("Choose a Meta-approved marketing template for outreach.");
    const planned =
      typeof details["scheduled_at"] === "string" ? Date.parse(details["scheduled_at"]) : NaN;
    const due = Number.isFinite(planned) && planned > Date.now() ? new Date(planned) : new Date();
    const result = await deliveryRpc<number>("command_queue_whatsapp_template", {
      _id: data.id,
      _request: data.request,
      _staff: context.userId,
      _name: name,
      _language: language,
      _category: template.category,
      _body: templateBody(template, data.values),
      _parameters: data.values,
      _due: due.toISOString(),
      _selected: saved,
    });
    if (result.error)
      throw new Error(
        instructions.includes(result.error.message)
          ? result.error.message
          : "Could not queue this WhatsApp campaign.",
      );
    return { queued: result.data ?? 0 };
  });

export type TemplateDeliveryStatus = {
  id: string;
  source_id: string;
  body: string;
  due_at: string;
  status: string;
};

export const getWhatsAppTemplateDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value) => z.object({ ids }).parse(value))
  .handler(async ({ context, data }) => {
    const visible = await context.supabase.from("command_records").select("id").in("id", data.ids);
    if (visible.error) throw new Error("Could not read WhatsApp delivery status.");
    if (!visible.data.length) return [];
    const { deliveryRpc } = await import("./whatsapp-template-delivery.server");
    const result = await deliveryRpc<TemplateDeliveryStatus[]>(
      "command_read_whatsapp_template_jobs",
      {
        _ids: visible.data.map(({ id }) => id),
      },
    );
    if (result.error) throw new Error("Could not read WhatsApp delivery status.");
    return result.data ?? [];
  });
