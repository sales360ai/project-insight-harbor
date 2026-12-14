import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { IMPORT_SAVE_MAX, normaliseDestination, splitExisting } from "./outreach-model";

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

export type ImportSaveResult = { ok: true; created: number; already: number } | { ok: false; error: string };
const importRow = z.object({ name: z.string().trim().min(1).max(200), email: z.string().max(254), phone: z.string().max(20), company: z.string().max(200) })
  .refine((r) => (!!r.email || !!r.phone) && (!r.email || normaliseDestination("Email", r.email) === r.email) && (!r.phone || normaliseDestination("WhatsApp", r.phone) === r.phone), { message: "Each row needs a valid email or phone." });

/**
 * Saves confirmed import rows as Test customers through the existing contact import (caller's client, its permissions and audit).
 * Rows carry no permission: saved contacts start as Unknown and stay ineligible. Contacts that already exist are left untouched, so a retry adds nothing.
 */
export const saveOutreachImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ file: z.string().trim().min(1).max(200), rows: z.array(importRow).min(1).max(5000) }).parse(v))
  .handler(async ({ context, data }): Promise<ImportSaveResult> => {
    const [canImport, canCreate] = await Promise.all([
      context.supabase.rpc("command_can", { _module: "import", _action: "configure" }),
      context.supabase.rpc("command_can", { _module: "customers", _action: "create" }),
    ]);
    if (canImport.data !== true || canCreate.data !== true) return { ok: false, error: "Saving an import to Test needs the import permission, which only a Super Admin has. Nothing was saved." };
    const existing: unknown[] = [];
    for (let from = 0; from < 20000; from += 1000) {
      const page = await context.supabase.from("command_records").select("details").eq("module", "customers").eq("is_demo", false).order("id").range(from, from + 999);
      if (page.error) { console.error("outreach import read", page.error.code); return { ok: false, error: "Could not check this file against existing Test customers. Nothing was saved." }; }
      existing.push(...(page.data ?? []).map((r) => r.details));
      if ((page.data ?? []).length < 1000) break;
    }
    const { fresh, already } = splitExisting(data.rows, existing);
    if (!fresh.length) return { ok: true, created: 0, already };
    if (fresh.length > IMPORT_SAVE_MAX) return { ok: false, error: `This file has ${fresh.length} new contacts. Test saves at most ${IMPORT_SAVE_MAX} per import; split the file. Nothing was saved.` };
    const r = await context.supabase.rpc("command_import_contacts", { _file: data.file, _source: "Outreach import", _rows: fresh });
    if (r.error) {
      console.error("outreach import save", r.error.code);
      return { ok: false, error: /duplicate/i.test(r.error.message ?? "") ? "A matching customer was added while this import ran. Nothing was saved; confirm again." : friendly(r.error.message, "Could not save this import to Test. Nothing was saved.") };
    }
    return { ok: true, created: fresh.length, already };
  });
