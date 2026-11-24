import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const channel = z.enum(["Email", "WhatsApp", "SMS"]);
const ids = z.array(z.string().uuid()).max(5000).nullable();
const friendly = (m: string | undefined, fallback: string) => {
  const t = m ?? "";
  if (/permission|not permitted|denied|aal2|42501/i.test(t)) return "You do not have permission for Test outreach.";
  if (/subject/i.test(t)) return "Email drafts need a subject.";
  return fallback;
};

export const previewOutreachAudience = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ channel, customer_ids: ids }).parse(v))
  .handler(async ({ context, data }) => {
    const r = await context.supabase.rpc("command_outreach_preview_test", { _channel: data.channel, ...(data.customer_ids ? { _customer_ids: data.customer_ids } : {}), _demo: false });
    if (r.error) { console.error("outreach preview", r.error.code); throw new Error(friendly(r.error.message, "Could not preview this audience. Try again.")); }
    return JSON.parse(JSON.stringify(r.data ?? null)) as { [k: string]: string | number | boolean | null | object };
  });

export const saveOutreachDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z.object({
      draft_id: z.string().uuid(),
      title: z.string().trim().min(1).max(300),
      channel,
      subject: z.string().trim().max(300).nullable(),
      message: z.string().trim().min(1).max(20000),
      customer_ids: ids,
      scheduled_at: z.string().datetime({ offset: true }).nullable(),
    }).refine((d) => d.channel !== "Email" || !!d.subject, { message: "Email drafts need a subject." }).parse(v),
  )
  .handler(async ({ context, data }) => {
    const r = await context.supabase.rpc("command_save_outreach_draft_test", {
      _draft_id: data.draft_id, _title: data.title, _channel: data.channel, _subject: data.channel === "Email" ? data.subject : null,
      _message: data.message, ...(data.customer_ids ? { _customer_ids: data.customer_ids } : {}), _scheduled_at: data.scheduled_at,
    } as never);
    if (r.error) { console.error("outreach save", r.error.code); throw new Error(friendly(r.error.message, "Could not save the Test draft. Try again.")); }
    return r.data as unknown as { id: string; reference: string; status: string; approval_state: string; outbound_sent: boolean };
  });
