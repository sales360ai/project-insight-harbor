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
      title: z.string().trim().min(1).max(200),
      channel,
      subject: z.string().trim().max(200).nullable(),
      message: z.string().trim().min(1).max(10000),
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

export type BrevoTestResult = {
  campaign_id: string; provider_status: string | null; sent: number | null; delivered: number | null; unsubscribed: number | null;
  customer_recipient_count: number | null; staff_suppressed: boolean | null; reply_verified_at: string | null; report_updated_at: string | null;
};
const brevoColumns = "campaign_id,provider_status,sent,delivered,unsubscribed,customer_recipient_count,staff_suppressed,reply_verified_at,report_updated_at";
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/** Read-only: Brevo staff-only pilot results for the caller's already-scoped saved Test Email campaigns (row-scoped view, caller's client). */
export const outreachBrevoResults = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ campaign_ids: z.array(z.string().uuid()).min(1).max(200) }).parse(v))
  .handler(async ({ context, data }): Promise<{ results: BrevoTestResult[]; error: string | null }> => {
    const wanted = new Set(data.campaign_ids);
    // The view is not in the generated types yet; the row shape is declared locally above.
    const r = await (context.supabase as unknown as { from: (t: string) => { select: (c: string) => { in: (c: string, v: string[]) => PromiseLike<{ data: unknown; error: { code?: string } | null }> } } })
      .from("command_outreach_brevo_test_results").select(brevoColumns).in("campaign_id", data.campaign_ids);
    if (r.error) { console.error("outreach brevo results", r.error.code); return { results: [], error: "Brevo staff test results are unavailable right now." }; }
    const rows = Array.isArray(r.data) ? (r.data as Record<string, unknown>[]) : [];
    return {
      error: null,
      results: rows.filter((x) => typeof x["campaign_id"] === "string" && wanted.has(x["campaign_id"])).map((x) => ({
        campaign_id: x["campaign_id"] as string, provider_status: str(x["provider_status"]), sent: num(x["sent"]), delivered: num(x["delivered"]), unsubscribed: num(x["unsubscribed"]),
        customer_recipient_count: num(x["customer_recipient_count"]), staff_suppressed: typeof x["staff_suppressed"] === "boolean" ? x["staff_suppressed"] : null,
        reply_verified_at: str(x["reply_verified_at"]), report_updated_at: str(x["report_updated_at"]),
      })),
    };
  });
