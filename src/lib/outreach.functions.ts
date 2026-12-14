import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normaliseDestination, readProspectImport, savedProspect, type Prospect } from "./outreach-model";

const channel = z.enum(["Email", "WhatsApp", "SMS"]);
const ids = z.array(z.string().uuid()).max(5000).nullable();
const friendly = (m: string | undefined, fallback: string) => {
  const t = m ?? "";
  if (/permission|not permitted|denied|aal2|42501/i.test(t)) return "You do not have permission for Test outreach.";
  if (/subject/i.test(t)) return "Email drafts need a subject.";
  return fallback;
};

type LooseRpc = { rpc: (n: string, a: object) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }> };

/** Matches uploaded destinations to existing permitted Test customers. Raw values are never logged or returned. */
export const matchOutreachUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ channel: z.enum(["Email", "WhatsApp"]), destinations: z.array(z.string().min(1).max(320)).min(1).max(5000) }).parse(v))
  .handler(async ({ context, data }) => {
    const r = await (context.supabase as unknown as LooseRpc).rpc("command_match_outreach_upload_test", { _channel: data.channel, _destinations: data.destinations });
    if (r.error) { console.error("outreach upload match", r.error.code); throw new Error(friendly(r.error.message, "Could not check this list against Test customers. Try again.")); }
    return JSON.parse(JSON.stringify(r.data ?? null)) as { [k: string]: string | number | boolean | null | object };
  });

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
      wa_template: z.object({ name: z.string().regex(/^[a-z0-9_]{1,512}$/), language: z.string().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/) }).nullable().optional(),
    }).refine((d) => d.channel !== "Email" || !!d.subject, { message: "Email drafts need a subject." })
      .refine((d) => (d.channel === "WhatsApp") === !!d.wa_template, { message: "WhatsApp drafts need a template name and language." }).parse(v),
  )
  .handler(async ({ context, data }) => {
    const args = {
      _draft_id: data.draft_id, _title: data.title, _channel: data.channel, _subject: data.channel === "Email" ? data.subject : null,
      _message: data.message, ...(data.customer_ids ? { _customer_ids: data.customer_ids } : {}), _scheduled_at: data.scheduled_at,
    };
    // WhatsApp drafts carry their template through the template-aware RPC (not in the generated types yet); Email and SMS keep the current save.
    const r = data.wa_template
      ? await (context.supabase as unknown as LooseRpc).rpc("command_save_outreach_draft_with_template_test", { ...args, _wa_template: data.wa_template })
      : await context.supabase.rpc("command_save_outreach_draft_test", args as never);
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

export type BroadcastTestResult = { campaign_id: string; batch_id: string | null; channel: string | null; state: string | null; eligible: number | null; simulated: number | null; completed_at: string | null; template_verified: boolean | null };

/** Read-only: latest n8n dry-run aggregate per saved Test campaign (caller's client, authorized view). A missing view returns an error note, never a failure. */
export const outreachBroadcastResults = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ campaign_ids: z.array(z.string().uuid()).min(1).max(200) }).parse(v))
  .handler(async ({ context, data }): Promise<{ results: BroadcastTestResult[]; error: string | null }> => {
    const wanted = new Set(data.campaign_ids);
    type Q = PromiseLike<{ data: unknown; error: { code?: string } | null }>;
    const r = await (context.supabase as unknown as { from: (t: string) => { select: (c: string) => { in: (c: string, v: string[]) => { order: (c: string, o: { ascending: boolean; nullsFirst: boolean }) => Q } } } })
      .from("command_outreach_broadcast_test_results").select("campaign_id,batch_id,channel,state,eligible,simulated,completed_at,template_verified")
      .in("campaign_id", data.campaign_ids).order("completed_at", { ascending: false, nullsFirst: false });
    if (r.error) { console.error("outreach broadcast results", r.error.code); return { results: [], error: "Dry-run results are unavailable right now." }; }
    const latest = new Map<string, BroadcastTestResult>();
    for (const x of Array.isArray(r.data) ? (r.data as Record<string, unknown>[]) : []) {
      const id = x["campaign_id"];
      if (typeof id !== "string" || !wanted.has(id) || latest.has(id)) continue;
      latest.set(id, { campaign_id: id, batch_id: str(x["batch_id"]), channel: str(x["channel"]), state: str(x["state"]), eligible: num(x["eligible"]), simulated: num(x["simulated"]), completed_at: str(x["completed_at"]), template_verified: typeof x["template_verified"] === "boolean" ? x["template_verified"] : null });
    }
    return { results: [...latest.values()], error: null };
  });

const STORAGE_UNAVAILABLE = "Prospect storage is not available in Test yet. Nothing was saved or loaded; ask an administrator to apply the Outreach prospects database change.";
const storageMissing = (e: { code?: string; message?: string }) => ["42P01", "42883", "PGRST205", "PGRST202", "PGRST204"].includes(e.code ?? "") || /does not exist|schema cache/i.test(e.message ?? "");
type LooseTable = { from: (t: string) => { select: (c: string) => { order: (c: string) => { order: (c: string) => { range: (a: number, b: number) => PromiseLike<{ data: unknown[] | null; error: { code?: string; message?: string } | null }> } } } } };
export type ProspectListResult = { ok: true; prospects: Prospect[] } | { ok: false; error: string };
export type ProspectImportResult = { ok: true; added: number; optedOut: number; unchanged: number; skipped: number } | { ok: false; error: string };

/** Saved Test prospects the caller's scope allows, read with the caller's own client. Never customers. */
export const listOutreachProspects = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ProspectListResult> => {
    const prospects: Prospect[] = [];
    for (let from = 0; from < 20000; from += 1000) {
      const page = await (context.supabase as unknown as LooseTable).from("command_outreach_prospects").select("id,name,email,phone,company,segment,email_permission,whatsapp_permission").order("name").order("id").range(from, from + 999);
      if (page.error) {
        console.error("outreach prospects read", page.error.code);
        return { ok: false, error: storageMissing(page.error) ? STORAGE_UNAVAILABLE : friendly(page.error.message, "Could not load saved Test prospects. Try again.") };
      }
      for (const row of page.data ?? []) { const p = savedProspect(row); if (p) prospects.push(p); }
      if ((page.data ?? []).length < 1000) break;
    }
    return { ok: true, prospects };
  });

const prospectRow = z.object({
  name: z.string().trim().min(1).max(200), company: z.string().max(200), segment: z.string().max(120),
  email: z.string().max(254).refine((v) => v === "" || normaliseDestination("Email", v) === v),
  phone: z.string().max(20).refine((v) => v === "" || normaliseDestination("WhatsApp", v) === v),
  email_opt_out: z.boolean(), whatsapp_opt_out: z.boolean(),
}).refine((r) => r.email !== "" || r.phone !== "");

/** Saves a confirmed import to the dedicated Test prospect store only. Creates no customer or campaign and sends nothing. */
export const saveOutreachProspects = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ rows: z.array(prospectRow).min(1).max(5000), defaultSegment: z.string().trim().max(120) }).parse(v))
  .handler(async ({ context, data }): Promise<ProspectImportResult> => {
    const r = await (context.supabase as unknown as LooseRpc).rpc("command_import_outreach_prospects_test", { _rows: data.rows, _default_segment: data.defaultSegment || null });
    if (r.error) {
      console.error("outreach prospects save", r.error.code);
      return { ok: false, error: storageMissing(r.error) ? STORAGE_UNAVAILABLE : friendly(r.error.message, "Could not save this import to Test prospects. Nothing was saved; confirm again to retry.") };
    }
    try { return { ok: true, ...readProspectImport(r.data) }; }
    catch { return { ok: false, error: "The Test prospect store did not confirm this import. Reload to see what is saved before confirming again." }; }
  });
