import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { listOutreachProspects, saveOutreachProspects, matchOutreachUpload, outreachBrevoResults, outreachBroadcastResults, previewOutreachAudience, saveOutreachDraft, type BrevoTestResult, type BroadcastTestResult } from "@/lib/outreach.functions";
import { WhatsAppCampaignDelivery } from "./whatsapp-campaign-delivery";
import { useProviderTemplates } from "./template-message";
import { requestEngagementApproval } from "@/lib/engagement.functions";
import { prospectImportRows, columnLabel, draftIdKeeper, mappedRow, mappingFields, mappingProblem, readPreview, readUploadMatch, rowOutcomeLabel, savedAudienceIds, staffChannels, staffCustomers, staffDrafts, suggestMapping, toUploadTable, uploadPreview, waTemplateError, UPLOAD_MAX_BYTES, type ColumnMapping, type StaffOutreachChannel, type UploadChannel, type UploadMatch, type UploadPreview, type UploadTable } from "@/lib/outreach-model";
import type { CommandRecord } from "@/lib/command-model";
import { Upload, Plus, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs } from "./admin-common";
import { CommandShell } from "./shell";
import { useWorkspace } from "./workspace";
import { channelConsent, mergeProspects, reachable, sampleProspects, type OutreachCampaign, type OutreachChannel, type OutreachKind, type Prospect } from "@/lib/outreach-model";

const tabs = ["Prospects", "Segments", "Campaigns", "Newsletters"] as const;
const input = "h-11 w-full rounded-md border bg-background px-3 text-sm";

export function OutreachPage() {
  const { workspace } = useWorkspace();
  const signedIn = !!workspace;
  const saveImportFn = useServerFn(saveOutreachProspects);
  const listProspectsFn = useServerFn(listOutreachProspects);
  const [storeError, setStoreError] = useState("");
  const [loadingStore, setLoadingStore] = useState(false);
  const loadSaved = useCallback(async () => {
    setLoadingStore(true);
    try {
      const r = await listProspectsFn();
      if (r.ok) { setProspects(r.prospects); setStoreError(""); } else { setProspects([]); setStoreError(r.error); }
    } catch { setProspects([]); setStoreError("Could not load saved Test prospects. Try again."); }
    finally { setLoadingStore(false); }
  }, [listProspectsFn]);
  // Signed-in staff only ever see saved Test prospects, never the sample list.
  useEffect(() => { if (signedIn) { setProspects([]); void loadSaved(); } }, [signedIn, loadSaved]);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<string>("Prospects");
  const [prospects, setProspects] = useState<Prospect[]>(sampleProspects);
  const [campaigns, setCampaigns] = useState<OutreachCampaign[]>([]);
  const [importSegment, setImportSegment] = useState("");
  const [notice, setNotice] = useState("");
  const [importError, setImportError] = useState("");
  const [pending, setPending] = useState<{ id: number; fileName: string; table: UploadTable } | null>(null);
  const [importChannel, setImportChannel] = useState<UploadChannel>("Email");
  const [search, setSearch] = useState("");
  const [segmentFilter, setSegmentFilter] = useState("All prospects");
  const file = useRef<HTMLInputElement>(null);
  const segments = useMemo(() => Array.from(new Set(prospects.map((p) => p.segment))).sort(), [prospects]);

  async function importFile(f: File | undefined) {
    if (!f) return;
    setNotice(""); setImportError(""); setPending(null);
    try { setPending({ id: Date.now(), fileName: f.name, table: await readListTable(f, /\.(csv|xlsx|xls)$/i) }); }
    catch (e) { setImportError(e instanceof Error ? e.message : unreadable); }
  }
  async function confirmImport(mapping: ColumnMapping) {
    if (!pending || saving) return;
    if (workspace) {
      // Signed-in staff: save to the dedicated Test prospect store. Never creates customers or campaigns.
      const plan = prospectImportRows(pending.table, mapping);
      const total = pending.table.rows.length;
      setImportError("");
      if (!plan.rows.length) { setNotice(`${total} rows read: none saved, ${plan.skipped} skipped for a missing name or no valid email or phone.`); setPending(null); return; }
      setSaving(true);
      try {
        const r = await saveImportFn({ data: { rows: plan.rows, defaultSegment: importSegment.trim().slice(0, 120) } });
        if (!r.ok) { setImportError(r.error); return; }
        setNotice(`${total} rows read: ${r.added} saved as Test prospects, ${r.optedOut} recorded an opt-out on an existing prospect, ${r.unchanged} already saved and left unchanged, ${plan.skipped + r.skipped} skipped for a missing name or no valid email or phone. Permission stays Unknown unless the file says opted out. No customer or campaign was created and nothing was sent.`);
        setPending(null);
        await loadSaved();
      } catch { setImportError("Could not save this import to Test prospects. Nothing was confirmed as saved; confirm again to retry, saved prospects are not duplicated."); }
      finally { setSaving(false); }
      return;
    }
    const r = mergeProspects(prospects, pending.table, mapping, importSegment.trim());
    setProspects(r.prospects);
    setNotice(`${pending.table.rows.length} rows read: ${r.added} prospects added, ${r.updated} existing prospects marked opted out, ${r.unchanged} already on the list and left as they were, ${r.skipped} skipped for a missing name or no valid email or phone.`);
    setPending(null);
  }

  const shown = prospects.filter((p) => (segmentFilter === "All prospects" || p.segment === segmentFilter) && [p.name, p.email, p.phone, p.company].join(" ").toLowerCase().includes(search.toLowerCase()));

  return (
    <CommandShell test={!workspace} records={workspace?.records ?? []}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-xs text-muted-foreground">Communication / Outreach</p><h1 className="command-title">Outreach</h1>
          <p className="mt-2 text-sm text-muted-foreground">Prospect lists, segments, email and WhatsApp campaigns and newsletters, separate from leads and customers.</p>
        </div>
        <span className="rounded-md border bg-warning-soft px-4 py-2 text-sm font-semibold text-warning">{workspace ? "Staff Test workspace" : "Demo workspace"}</span>
      </div>
      <Tabs tabs={tabs} active={tab} onChange={(t) => { setTab(t); setNotice(""); }} />
      {notice && <p role="status" className="mb-5 rounded-md border bg-secondary p-4 text-sm">{notice}</p>}
      <input ref={file} type="file" className="hidden" aria-label="Import prospects file" accept=".csv,.xlsx,.xls" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void importFile(f); }} />

      {tab === "Prospects" && (
        <section className="min-w-0 space-y-5">
          <div className="panel flex flex-wrap items-end gap-3 p-5">
            <label className="min-w-0 flex-1 basis-60 text-sm font-semibold">Segment for rows without one
              <input className={`${input} mt-2`} value={importSegment} placeholder="For example Trade fair 2026" onChange={(e) => setImportSegment(e.target.value)} />
            </label>
            <Button onClick={() => file.current?.click()}><Upload /> Import CSV or Excel</Button>
            {signedIn && <Button variant="outline" onClick={() => setTab("Campaigns")}><Plus /> Add existing customers to a campaign</Button>}
          </div>
          <p className="text-xs text-muted-foreground">After you choose a file you pick which column holds the name, email, phone (with +country code), company, segment and permission. Permission must say yes to be contacted; blank or unclear stays Unknown. Importing again keeps existing prospects and their opt-outs.{workspace ? " Signed in, confirming saves to the Test prospect list only: prospects are kept apart from customers and campaign audiences, and a yes in the file is not applied, so permission stays Unknown unless the file says opted out." : ""}</p>
          {workspace && storeError && <p role="alert" className="flex flex-wrap items-center gap-3 rounded-md border bg-danger-soft p-4 text-sm text-danger"><span className="min-w-0 flex-1">{storeError}</span><Button size="sm" variant="outline" disabled={loadingStore} onClick={() => void loadSaved()}>Try again</Button></p>}
          {importError && <p role="alert" className="rounded-md border bg-danger-soft p-4 text-sm text-danger">{importError}</p>}
          {pending && <ListImport key={pending.id} purpose="prospects" fileName={pending.fileName} table={pending.table} channel={importChannel} onChannel={setImportChannel} confirmed={false} onCancel={() => { if (!saving) setPending(null); }} onConfirm={(m) => void confirmImport(m)} {...(workspace ? { confirmLabel: saving ? "Saving to Test…" : "Confirm and save to Test", busy: saving } : {})} />}
          <div className="flex flex-wrap gap-3">
            <input className={`${input} max-w-xs`} aria-label="Search prospects" placeholder="Search prospects…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className="filter-select" aria-label="Segment" value={segmentFilter} onChange={(e) => setSegmentFilter(e.target.value)}>
              {["All prospects", ...segments].map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div className="panel overflow-x-auto">
            <table className="data-table">
              <thead><tr className="text-left text-muted-foreground"><th className="p-2">Name</th><th className="p-2">Company</th><th className="p-2">Email</th><th className="p-2">Phone</th><th className="p-2">Segment</th><th className="p-2">Consent</th><th className="p-2"><span className="sr-only">Remove</span></th></tr></thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id} className="border-t">
                    <td data-label="Name" className="font-semibold">{p.name}</td><td data-label="Company">{p.company || "Not given"}</td>
                    <td data-label="Email" className="[overflow-wrap:anywhere] md:min-w-48">{p.email || "Not given"}</td><td data-label="Phone" className="whitespace-nowrap">{p.phone || "Not given"}</td>
                    <td data-label="Segment">{p.segment}</td>
                    <td data-label="Consent"><span className="flex flex-wrap gap-1">{(p.emailConsent || p.whatsappConsent ? (["Email", "WhatsApp"] as const).map((c) => [`${c}: `, channelConsent(p, c)] as const) : [["", p.consent] as const]).map(([k, v]) => <span key={k} className={`status-chip ${v === "Opted in" ? "bg-success-soft text-success" : v === "Opted out" ? "bg-danger-soft text-danger" : "bg-secondary"}`}>{k}{v}</span>)}</span></td>
                    <td className="p-2">{!workspace && <Button size="icon" variant="ghost" aria-label={`Remove ${p.name}`} onClick={() => setProspects((x) => x.filter((y) => y.id !== p.id))}><Trash2 /></Button>}</td>
                  </tr>
                ))}
                {!shown.length && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">{workspace && loadingStore ? "Loading saved Test prospects…" : workspace && !prospects.length && !storeError ? "No Test prospects saved yet. Import a file to add some." : "No prospects match."}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "Segments" && (
        <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {segments.map((s) => {
            const list = prospects.filter((p) => p.segment === s);
            return (
              <article key={s} className="panel min-w-0 p-5">
                <h2 className="font-display text-lg font-bold">{s}</h2>
                <p className="mt-2 text-sm">{list.length} prospects</p>
                <p className="mt-1 text-xs text-muted-foreground">{reachable(prospects, s, "Email").length} reachable by email, {reachable(prospects, s, "WhatsApp").length} by WhatsApp</p>
                <Button className="mt-4" variant="outline" onClick={() => { setSegmentFilter(s); setTab("Prospects"); }}>View prospects</Button>
              </article>
            );
          })}
          {!segments.length && <p className="text-sm text-muted-foreground">Import prospects to create segments.</p>}
        </section>
      )}

      {workspace && (tab === "Campaigns" || tab === "Newsletters") && (
        <StaffOutreach key={tab} kind={tab === "Campaigns" ? "Campaign" : "Newsletter"} records={workspace.records} />
      )}
      {!workspace && (tab === "Campaigns" || tab === "Newsletters") && (
        <CampaignBuilder kind={tab === "Campaigns" ? "Campaign" : "Newsletter"} prospects={prospects} segments={segments} campaigns={campaigns.filter((c) => c.kind === (tab === "Campaigns" ? "Campaign" : "Newsletter"))} onSave={(c) => setCampaigns((x) => [c, ...x])} onUpdate={(id, status) => setCampaigns((x) => x.map((c) => (c.id === id ? { ...c, status } : c)))} />
      )}
    </CommandShell>
  );
}

function CampaignBuilder({ kind, prospects, segments, campaigns, onSave, onUpdate }: { kind: OutreachKind; prospects: Prospect[]; segments: string[]; campaigns: OutreachCampaign[]; onSave: (c: OutreachCampaign) => void; onUpdate: (id: string, s: OutreachCampaign["status"]) => void }) {
  const [name, setName] = useState("");
  const [channel, setChannel] = useState<OutreachChannel>("Email");
  const [segment, setSegment] = useState("All prospects");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const audience = reachable(prospects, segment, kind === "Newsletter" ? "Email" : channel).length;
  const ch = kind === "Newsletter" ? "Email" : channel;
  function save() {
    if (!name.trim() || !message.trim()) return setError("Add a name and a message.");
    if (ch === "Email" && !subject.trim()) return setError("Add an email subject.");
    setError("");
    onSave({ id: `c-${Date.now()}`, name: name.trim(), kind, channel: ch, segment, subject: subject.trim(), message: message.trim(), status: "Draft", audience, createdAt: new Date().toISOString() });
    setName(""); setSubject(""); setMessage("");
  }
  return (
    <section className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="panel min-w-0 space-y-4 p-5">
        <h2 className="font-display text-xl font-bold">New {kind.toLowerCase()}</h2>
        <label className="block text-sm font-semibold">Name<input className={`${input} mt-2`} value={name} onChange={(e) => setName(e.target.value)} /></label>
        {kind === "Campaign" && (
          <div role="radiogroup" aria-label="Channel" className="flex gap-2">
            {(["Email", "WhatsApp"] as const).map((c) => <Button key={c} role="radio" aria-checked={channel === c} variant={channel === c ? "default" : "outline"} onClick={() => setChannel(c)}>{c}</Button>)}
          </div>
        )}
        <label className="block text-sm font-semibold">Segment
          <select className={`${input} mt-2`} value={segment} onChange={(e) => setSegment(e.target.value)}>{["All prospects", ...segments].map((s) => <option key={s}>{s}</option>)}</select>
        </label>
        {ch === "Email" && <label className="block text-sm font-semibold">Subject<input className={`${input} mt-2`} value={subject} onChange={(e) => setSubject(e.target.value)} /></label>}
        <label className="block text-sm font-semibold">{kind === "Newsletter" ? "Newsletter content" : "Message"}<textarea className="mt-2 min-h-40 w-full rounded-md border bg-background p-3 text-sm" value={message} onChange={(e) => setMessage(e.target.value)} /></label>
        <p className="text-sm">{audience} opted-in recipients reachable by {ch}. Contacts with unknown or no consent are excluded.</p>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <Button onClick={save}><Plus /> Save draft</Button>
      </div>
      <div className="min-w-0 space-y-3">
        <h2 className="font-display text-xl font-bold">{kind === "Campaign" ? "Campaigns" : "Newsletters"}</h2>
        {!campaigns.length && <p className="text-sm text-muted-foreground">No {kind.toLowerCase()}s yet.</p>}
        {campaigns.map((c) => (
          <article key={c.id} className="panel min-w-0 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold [overflow-wrap:anywhere]">{c.name}</h3><span className="status-chip bg-secondary">{c.status}</span></div>
            <p className="mt-1 text-xs text-muted-foreground">{c.channel}, {c.segment}, {c.audience} recipients</p>
            {c.subject && <p className="mt-2 text-sm font-semibold [overflow-wrap:anywhere]">{c.subject}</p>}
            <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{c.message}</p>
            {c.status === "Draft" && <Button className="mt-3" size="sm" variant="outline" disabled={!c.audience} onClick={() => onUpdate(c.id, "Sent in demo")}><Send /> Simulate send</Button>}
          </article>
        ))}
        <p className="text-xs text-muted-foreground">Sending is simulated. Real email and WhatsApp delivery starts once those integrations are connected.</p>
      </div>
    </section>
  );
}

type Preview = ReturnType<typeof readPreview>;
const ist = (v: string) => { const t = new Date(v); return Number.isNaN(t.getTime()) ? "time not recorded" : `${t.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST`; };
function BrevoStaffTest({ r }: { r: BrevoTestResult }) {
  const n = (v: number | null) => (v === null ? "Not reported" : String(v));
  return (
    <section aria-label="Brevo staff test" className="mt-3 rounded-md border bg-secondary p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">Brevo staff test</h4>
        <span className="status-chip bg-background">{r.provider_status ?? "Status not reported"}</span>
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
        {([["Sent", r.sent], ["Delivered", r.delivered], ["Unsubscribed", r.unsubscribed], ["Customer recipients", r.customer_recipient_count]] as const).map(([k, v]) => (
          <div key={k} className="min-w-0"><dt className="text-muted-foreground">{k}</dt><dd className="font-semibold">{n(v)}</dd></div>
        ))}
      </dl>
      <p className="mt-2">{r.reply_verified_at ? `Reply verified ${ist(r.reply_verified_at)}` : "Reply not verified"}</p>
      <p>{r.staff_suppressed === null ? "Staff suppression not reported" : r.staff_suppressed ? "Staff test address suppressed" : "Staff test address not suppressed"}</p>
      {r.report_updated_at && <p className="text-muted-foreground">Report updated {ist(r.report_updated_at)}</p>}
    </section>
  );
}
function BroadcastDryRun({ r }: { r: BroadcastTestResult }) {
  const n = (v: number | null) => (v === null ? "Not reported" : String(v));
  return (
    <section aria-label="Test dry run" className="mt-3 rounded-md border bg-secondary p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">Test dry run</h4>
        <span className="status-chip bg-background">{r.state ?? "State not reported"}</span>
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
        <div className="min-w-0"><dt className="text-muted-foreground">Eligible</dt><dd className="font-semibold">{n(r.eligible)}</dd></div>
        <div className="min-w-0"><dt className="text-muted-foreground">Simulated, never sent</dt><dd className="font-semibold">{n(r.simulated)}</dd></div>
      </dl>
      <p className="mt-2">{r.template_verified === null ? "Template verification not reported" : r.template_verified ? "Template verified" : "Template not verified"}</p>
      <p className="text-muted-foreground">{r.completed_at ? `Completed ${ist(r.completed_at)}` : "Not completed yet"}. No message left the system.</p>
    </section>
  );
}
const unreadable = "Could not read this file. Check that it is a valid CSV or Excel (.xlsx) file, then choose it again.";
/** Reads headers and rows in the browser with the existing CSV/Excel parsers; the file itself is never stored or uploaded. */
async function readListTable(f: File, allowed: RegExp): Promise<UploadTable> {
  if (!allowed.test(f.name)) throw new Error("Use a CSV or Excel (.xlsx) file.");
  if (f.size > UPLOAD_MAX_BYTES) throw new Error("File is larger than 5 MB. Split it and upload in parts.");
  let grid: unknown[][];
  try {
    if (/\.csv$/i.test(f.name)) {
      const Papa = (await import("papaparse")).default;
      const res = Papa.parse<unknown[]>((await f.text()).replace(/^\uFEFF/, ""), { header: false, skipEmptyLines: "greedy" });
      if (res.errors.some((e) => e.type === "Quotes")) throw new Error("quotes");
      grid = res.data;
    } else {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await f.arrayBuffer());
      const sheet = wb.Sheets[wb.SheetNames[0] ?? ""];
      grid = sheet ? XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: false, blankrows: false }) : [];
    }
  } catch { throw new Error(unreadable); }
  const table = toUploadTable(grid);
  if ("error" in table) throw new Error(table.error);
  return table;
}
/** Map columns, then preview, then confirm. Used by the prospect import and the campaign customer-list upload. */
function ListImport({ purpose, fileName, table, channel, onChannel, confirmed, onCancel, onConfirm, onEdit, confirmLabel, busy }: {
  purpose: "prospects" | "campaign"; fileName: string; table: UploadTable; channel: UploadChannel; onChannel?: (c: UploadChannel) => void;
  confirmed: boolean; onCancel: () => void; onConfirm: (mapping: ColumnMapping, preview: UploadPreview) => void; onEdit?: () => void; confirmLabel?: string; busy?: boolean;
}) {
  const [mapping, setMapping] = useState<ColumnMapping>(() => suggestMapping(table.headers));
  const [step, setStep] = useState<"map" | "preview">("map");
  const problem = mappingProblem(mapping, purpose, channel);
  const stats = useMemo(() => uploadPreview(table, mapping, channel), [table, mapping, channel]);
  const required = (k: string) => (purpose === "campaign" ? k === (channel === "Email" ? "email" : "phone") : k === "name");
  const sample = (i: number | null) => (i === null ? "" : (table.rows.find((r) => r[i])?.[i] ?? ""));
  const shownFields = mappingFields.filter((f) => mapping[f.key] !== null);
  if (confirmed) return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <p className="min-w-0 [overflow-wrap:anywhere]">File: {fileName}. {stats.rows} rows, {stats.ready} ready to match, {stats.duplicates} duplicates, {stats.invalid} invalid, {stats.optOuts} opt-outs.</p>
      <Button size="sm" variant="outline" onClick={() => { setStep("map"); onEdit?.(); }}>Change mapping</Button>
    </div>
  );
  return (
    <section aria-label="Import list" className="panel min-w-0 space-y-4 p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg font-bold">{step === "map" ? "Map columns" : "Preview"}</h3>
        <p className="text-xs text-muted-foreground">Step {step === "map" ? 1 : 2} of 2</p>
      </div>
      <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">File: {fileName}, {table.rows.length} rows, {table.headers.length} columns.</p>
      {onChannel && (
        <div role="radiogroup" aria-label="Check rows for" className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Check rows for</span>
          {(["Email", "WhatsApp"] as const).map((c) => <Button key={c} size="sm" role="radio" aria-checked={channel === c} variant={channel === c ? "default" : "outline"} onClick={() => onChannel(c)}>{c}</Button>)}
        </div>
      )}
      {step === "map" && (
        <div className="space-y-3">
          {mappingFields.map((f) => (
            <div key={f.key} className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-end">
              <label className="block min-w-0 text-sm font-semibold">{f.label}{required(f.key) ? " (required)" : ""}
                <select aria-label={`${f.label}${required(f.key) ? " (required)" : ""}`} className={`${input} mt-2`} value={mapping[f.key] ?? ""} onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value === "" ? null : Number(e.target.value) }))}>
                  <option value="">{required(f.key) ? "Choose a column" : "Skip this field"}</option>
                  {table.headers.map((_, i) => <option key={i} value={i}>{columnLabel(table.headers, i)}</option>)}
                </select>
              </label>
              <p data-sample={f.key} className="min-w-0 rounded-md bg-secondary p-3 text-xs [overflow-wrap:anywhere]">{mapping[f.key] === null ? "Not mapped" : sample(mapping[f.key]) ? `Sample: ${sample(mapping[f.key])}` : "No value in this column"}</p>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">{purpose === "campaign" ? "Permission columns can only exclude an opt-out. They never make a contact eligible." : "Permission counts only when it clearly says yes or no. Anything else stays Unknown."}</p>
        </div>
      )}
      {step === "preview" && (
        <div className="space-y-3">
          <dl aria-label={`${channel} check`} className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {([["Rows", stats.rows], ["Ready to match", stats.ready], ["Duplicates", stats.duplicates], ["Invalid", stats.invalid], ["Opt-outs", stats.optOuts]] as const).map(([k, v]) => (
              <div key={k} className="min-w-0 rounded-md bg-secondary p-3"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="text-lg font-bold">{v}</dd></div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">Counts are for {channel}. Ready to match is not the final audience: a row still needs a matching Test customer with saved permission before it is eligible. Missing or unclear permission stays Unknown.</p>
          <div className="overflow-x-auto rounded-md border">
            <table className="data-table">
              <thead><tr className="text-left text-muted-foreground"><th className="p-2">Row</th><th className="p-2">{channel} result</th>{shownFields.map((f) => <th key={f.key} className="p-2">{f.label}</th>)}</tr></thead>
              <tbody>
                {table.rows.slice(0, 10).map((_, i) => { const v = mappedRow(table, mapping, i); const o = stats.outcomes[i] ?? "invalid"; return (
                  <tr key={i} className="border-t"><td data-label="Row">{i + 2}</td><td data-label={`${channel} result`}><span className="status-chip whitespace-nowrap bg-secondary">{rowOutcomeLabel[o]}</span></td>{shownFields.map((f) => <td key={f.key} data-label={f.label} className="md:min-w-32 md:max-w-64">{v[f.key] || "Blank"}</td>)}</tr>
                ); })}
              </tbody>
            </table>
          </div>
          {table.rows.length > 10 && <p className="text-xs text-muted-foreground">Showing the first 10 of {table.rows.length} rows. The counts cover every row.</p>}
        </div>
      )}
      {problem && <p role="alert" className="text-sm text-danger">{problem}</p>}
      <div className="flex flex-wrap gap-2">
        {step === "map" && <Button disabled={!!problem} onClick={() => setStep("preview")}>Preview</Button>}
        {step === "preview" && <Button variant="outline" onClick={() => setStep("map")}>Back to mapping</Button>}
        {step === "preview" && <Button disabled={!!problem || !!busy} onClick={() => onConfirm(mapping, stats)}>{confirmLabel ?? (purpose === "campaign" ? "Confirm and match to Test customers" : "Confirm and add prospects")}</Button>}
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </section>
  );
}
type UploadState = { status: "checking" | "done" | "error"; match?: UploadMatch; error?: string };
type UploadFile = { id: number; fileName: string; table: UploadTable };
type SavedPreview = { busy?: boolean; data?: Preview; error?: string };
function StaffOutreach({ kind, records }: { kind: OutreachKind; records: CommandRecord[] }) {
  const { refreshRecords } = useWorkspace();
  const preview = useServerFn(previewOutreachAudience);
  const saveFn = useServerFn(saveOutreachDraft);
  const approve = useServerFn(requestEngagementApproval);
  const customers = useMemo(() => staffCustomers(records), [records]);
  const drafts = useMemo(() => staffDrafts(records).filter((r) => {
    const ch = String((r.details as Record<string, unknown> | null)?.["channel"] ?? "");
    return kind === "Newsletter" ? ch === "Email" || ch === "" : true;
  }), [records, kind]);
  const brevoFn = useServerFn(outreachBrevoResults);
  const emailIds = useMemo(() => drafts.filter((r) => (r.details as Record<string, unknown> | null)?.["channel"] === "Email").map((r) => r.id).sort().slice(0, 200), [drafts]);
  const brevo = useQuery({
    queryKey: ["outreach-brevo-test", emailIds],
    queryFn: () => brevoFn({ data: { campaign_ids: emailIds } }),
    enabled: emailIds.length > 0,
    retry: false,
    staleTime: 60_000,
  });
  const brevoById = useMemo(() => new Map((brevo.data?.results ?? []).map((x) => [x.campaign_id, x])), [brevo.data]);
  const brevoError = emailIds.length > 0 && (brevo.isError || !!brevo.data?.error);
  const matchFn = useServerFn(matchOutreachUpload);
  const broadcastFn = useServerFn(outreachBroadcastResults);
  const draftIds = useMemo(() => drafts.map((r) => r.id).sort().slice(0, 200), [drafts]);
  const broadcast = useQuery({
    queryKey: ["outreach-broadcast-test", draftIds],
    queryFn: () => broadcastFn({ data: { campaign_ids: draftIds } }),
    enabled: draftIds.length > 0,
    retry: false,
    staleTime: 60_000,
  });
  const broadcastById = useMemo(() => new Map((broadcast.data?.results ?? []).map((x) => [x.campaign_id, x])), [broadcast.data]);
  const broadcastError = draftIds.length > 0 && (broadcast.isError || !!broadcast.data?.error);
  const [name, setName] = useState("");
  const [channel, setChannel] = useState<StaffOutreachChannel>("Email");
  const ch: StaffOutreachChannel = kind === "Newsletter" ? "Email" : channel;
  const [mode, setMode] = useState<"all" | "selected" | "upload">("selected");
  const [customerSearch, setCustomerSearch] = useState("");
  const [upload, setUpload] = useState<UploadState | null>(null);
  const [listFile, setListFile] = useState<UploadFile | null>(null);
  const [fileError, setFileError] = useState("");
  const uploadRun = useRef(0);
  const uploadInput = useRef<HTMLInputElement>(null);
  const [waName, setWaName] = useState("");
  const [waLanguage, setWaLanguage] = useState("");
  const waApproved = useProviderTemplates("WhatsApp", ch === "WhatsApp");
  const [savedPreviews, setSavedPreviews] = useState<Record<string, SavedPreview>>({});
  const [picked, setPicked] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [scheduled, setScheduled] = useState("");
  const [result, setResult] = useState<{ key: string; data?: Preview; error?: string } | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const keeper = useRef(draftIdKeeper());
  const canUpload = ch !== "SMS";
  const uploadIds = upload?.status === "done" && upload.match ? upload.match.customer_ids : null;
  // An upload that has not been checked is never an audience: save and preview stay disabled, and it is never widened to "all".
  const audienceReady = mode !== "upload" || uploadIds !== null;
  const audienceIds = mode === "all" ? null : mode === "selected" ? picked : (uploadIds ?? []);
  const audienceKey = JSON.stringify([ch, mode, audienceIds]);
  const current = result?.key === audienceKey ? result : null;
  useEffect(() => { setResult(null); }, [audienceKey]);
  // Match results belong to one channel, file, mapping and mode: any change discards them and any check still in flight. The chosen file stays so its preview recalculates for the new channel.
  useEffect(() => { uploadRun.current += 1; setUpload(null); if (mode !== "upload" || ch === "SMS") { setListFile(null); setFileError(""); } }, [ch, mode]);
  useEffect(() => { if (!canUpload && mode === "upload") setMode("all"); }, [canUpload, mode]);

  async function chooseList(f: File | undefined) {
    if (!f || ch === "SMS") return;
    const run = (uploadRun.current += 1);
    setUpload(null); setListFile(null); setFileError("");
    try { const table = await readListTable(f, /\.(csv|xlsx)$/i); if (uploadRun.current === run) setListFile({ id: Date.now(), fileName: f.name, table }); }
    catch (e) { if (uploadRun.current === run) setFileError(e instanceof Error ? e.message : unreadable); }
  }
  /** Confirm: match the validated destinations to existing Test customers, then check the matched customers with the server's saved consent rules. */
  async function confirmList(_mapping: ColumnMapping, checked: UploadPreview) {
    if (ch === "SMS") return;
    const run = (uploadRun.current += 1);
    const sentChannel = ch;
    setUpload({ status: "checking" });
    try {
      const match = checked.destinations.length
        ? readUploadMatch(await matchFn({ data: { channel: sentChannel, destinations: checked.destinations } }))
        : { customer_ids: [], reviewed: 0, matched: 0, unmatched: 0, invalid: 0, duplicate_rows: 0, ambiguous: 0 };
      if (uploadRun.current !== run) return;
      setUpload({ status: "done", match });
      const key = JSON.stringify([sentChannel, "upload", match.customer_ids]);
      try { const d = readPreview(await preview({ data: { channel: sentChannel, customer_ids: match.customer_ids } })); if (uploadRun.current === run) setResult({ key, data: d }); }
      catch (e) { if (uploadRun.current === run) setResult({ key, error: e instanceof Error ? e.message : "Could not preview this audience." }); }
    } catch (e) { if (uploadRun.current === run) setUpload({ status: "error", error: e instanceof Error && !/[@+\d]{6,}/.test(e.message) ? e.message : "Could not check this list against Test customers. Try again." }); }
  }
  async function previewSaved(id: string, savedChannel: StaffOutreachChannel, ids: string[] | null) {
    setSavedPreviews((p) => ({ ...p, [id]: { busy: true } }));
    try { const d = readPreview(await preview({ data: { channel: savedChannel, customer_ids: ids } })); setSavedPreviews((p) => ({ ...p, [id]: { data: d } })); }
    catch (e) { setSavedPreviews((p) => ({ ...p, [id]: { error: e instanceof Error ? e.message : "Could not preview the saved audience." } })); }
  }

  async function runPreview() {
    const key = audienceKey;
    setBusy("preview");
    if (!audienceReady) return;
    try { const d = readPreview(await preview({ data: { channel: ch, customer_ids: audienceIds } })); setResult({ key, data: d }); }
    catch (e) { setResult({ key, error: e instanceof Error ? e.message : "Could not preview this audience." }); }
    finally { setBusy(""); }
  }
  async function save() {
    if (!name.trim() || !message.trim()) return setError("Add a name and a message.");
    if (ch === "Email" && !subject.trim()) return setError("Add an email subject.");
    if (!audienceReady) return setError("Upload a customer list, map its columns and confirm it first.");
    const wa = { name: waName.trim(), language: waLanguage.trim() };
    if (ch === "WhatsApp") { const problem = waTemplateError(wa.name, wa.language); if (problem) return setError(problem); }
    const input = { title: name.trim(), channel: ch, subject: ch === "Email" ? subject.trim() : null, message: message.trim(), customer_ids: audienceIds, scheduled_at: scheduled ? new Date(scheduled).toISOString() : null, ...(ch === "WhatsApp" ? { wa_template: wa } : {}) };
    const draft_id = keeper.current.idFor(input);
    setError(""); setBusy("save");
    try {
      const r = await saveFn({ data: { draft_id, ...input } });
      keeper.current.done();
      setNotice(`Test draft ${r.reference} saved. Nothing was sent.`);
      setName(""); setSubject(""); setMessage(""); setScheduled(""); setWaName(""); setWaLanguage("");
      await refreshRecords();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save the Test draft."); }
    finally { setBusy(""); }
  }
  async function requestApproval(id: string) {
    setBusy(id);
    try { await approve({ data: { id } }); setNotice("Internal approval requested. Approval stages a Test run only. Nothing was sent."); await refreshRecords(); }
    catch { setNotice("Could not request internal approval. Check the draft and your permissions."); }
    finally { setBusy(""); }
  }
  return (
    <section className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="panel min-w-0 space-y-4 p-5">
        <h2 className="font-display text-xl font-bold">New Test {kind.toLowerCase()}</h2>
        <label className="block text-sm font-semibold">Name<input maxLength={200} className={`${input} mt-2`} value={name} onChange={(e) => setName(e.target.value)} /></label>
        {kind === "Campaign" && (
          <div role="radiogroup" aria-label="Channel" className="flex flex-wrap gap-2">
            {staffChannels.map((c) => <Button key={c} role="radio" aria-checked={channel === c} variant={channel === c ? "default" : "outline"} onClick={() => setChannel(c)}>{c}</Button>)}
          </div>
        )}
        <label className="block text-sm font-semibold">Audience
          <select className={`${input} mt-2`} value={mode} onChange={(e) => setMode(e.target.value as "all" | "selected" | "upload")}>
            <option value="all">All permitted Test customers ({customers.length})</option>
            <option value="selected">Add existing customers manually</option>
            {canUpload && <option value="upload">Import CSV or Excel</option>}
          </select>
        </label>
        {mode === "upload" && canUpload && (
          <div className="min-w-0 space-y-2 rounded-md border p-3 text-sm">
            <input ref={uploadInput} type="file" className="hidden" aria-label="Upload customer list file" accept=".csv,.xlsx" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void chooseList(f); }} />
            <Button variant="outline" disabled={upload?.status === "checking"} onClick={() => uploadInput.current?.click()}><Upload /> {listFile ? "Choose another file" : "Choose CSV or Excel file"}</Button>
            <p className="text-xs text-muted-foreground">Up to 5,000 rows and 5 MB. You choose which column holds the {ch === "Email" ? "email address" : "phone number with its country code"}. Rows are matched to existing Test customers only. The file is not stored, and permission columns in it never grant permission.</p>
            {fileError && <p role="alert" className="text-danger">{fileError}</p>}
            {listFile && <ListImport key={listFile.id} purpose="campaign" fileName={listFile.fileName} table={listFile.table} channel={ch === "WhatsApp" ? "WhatsApp" : "Email"} confirmed={upload !== null} onCancel={() => { uploadRun.current += 1; setUpload(null); setListFile(null); }} onConfirm={confirmList} onEdit={() => { uploadRun.current += 1; setUpload(null); }} />}
            {upload?.status === "checking" && <p role="status">Checking the list against Test customers…</p>}
            {upload?.status === "error" && <p role="alert" className="text-danger">{upload.error}</p>}
            {upload?.status === "done" && upload.match && (
              <div role="status" className="rounded-md bg-secondary p-3">
                <p>{upload.match.matched} of {upload.match.reviewed} ready rows matched {upload.match.customer_ids.length} Test customers.</p>
                <p className="text-muted-foreground">Unmatched: {upload.match.unmatched}</p>
                <p className="text-muted-foreground">Matched more than one customer: {upload.match.ambiguous}</p>
                <p className="mt-1 text-muted-foreground">Unmatched rows are not added as customers. The eligible count below uses each matched customer's saved permission.</p>
                {!upload.match.customer_ids.length && <p className="mt-1 font-semibold">No customers matched, so this audience is empty.</p>}
              </div>
            )}
          </div>
        )}
        {mode === "selected" && (
          <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-3 text-sm">
            <input className={input} aria-label="Search existing customers" placeholder="Search name or reference" value={customerSearch} onChange={e=>setCustomerSearch(e.target.value)}/>
            <p className="text-xs text-muted-foreground">{picked.length} selected</p>
            {customers.filter(c=>[c.title,c.reference,c.company].join(" ").toLowerCase().includes(customerSearch.trim().toLowerCase())).map((c) => (
              <label key={c.id} className="flex min-h-11 items-center gap-2 [overflow-wrap:anywhere]">
                <input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))} />
                {c.title} <span className="text-xs text-muted-foreground">{c.reference}</span>
              </label>
            ))}
            {!customers.length && <p className="text-muted-foreground">No permitted Test customers.</p>}
          </div>
        )}
        {ch === "Email" && <label className="block text-sm font-semibold">Subject<input maxLength={200} className={`${input} mt-2`} value={subject} onChange={(e) => setSubject(e.target.value)} /></label>}
        {ch === "WhatsApp" && (
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <label className="block min-w-0 text-sm font-semibold sm:col-span-2">Template approved by Meta
              <select className={`${input} mt-2`} value={waApproved.data?.templates.find((t) => t.name === waName && t.language === waLanguage)?.id ?? ""} disabled={waApproved.isFetching}
                onChange={(e) => { const t = waApproved.data?.templates.find((x) => x.id === e.target.value); if (t) { setWaName(t.name); setWaLanguage(t.language ?? ""); setMessage(t.body); } }}>
                <option value="">{waApproved.isFetching ? "Loading approved templates…" : waApproved.data?.templates.length ? "Choose an approved template" : "Approved templates unavailable, enter the name below"}</option>
                {waApproved.data?.templates.map((t) => <option key={t.id} value={t.id}>{t.name}, {t.language}</option>)}
              </select>
            </label>
            <label className="block min-w-0 text-sm font-semibold">Template name<input maxLength={512} placeholder="order_update" autoCapitalize="none" spellCheck={false} className={`${input} mt-2`} value={waName} onChange={(e) => setWaName(e.target.value)} /></label>
            <label className="block min-w-0 text-sm font-semibold">Template language<input maxLength={6} placeholder="en_US" autoCapitalize="none" spellCheck={false} className={`${input} mt-2`} value={waLanguage} onChange={(e) => setWaLanguage(e.target.value)} /></label>
          </div>
        )}
        <label className="block text-sm font-semibold">{kind === "Newsletter" ? "Newsletter content" : ch === "WhatsApp" ? "Message preview" : "Message"}<textarea maxLength={10000} className="mt-2 min-h-40 w-full rounded-md border bg-background p-3 text-sm" value={message} onChange={(e) => setMessage(e.target.value)} /></label>
        <label className="block text-sm font-semibold">Planned time (optional)<input type="datetime-local" className={`${input} mt-2`} value={scheduled} onChange={(e) => setScheduled(e.target.value)} /></label>
        <Button variant="outline" disabled={busy === "preview" || !audienceReady} onClick={runPreview}>{busy === "preview" ? "Checking audience…" : "Preview audience"}</Button>
        {current?.error && <p role="alert" className="text-sm text-danger">{current.error}</p>}
        {current?.data && (
          <div role="status" className="rounded-md border bg-secondary p-4 text-sm">
            <p>{current.data.reviewed} customers reviewed, {current.data.eligible} eligible for {ch}.</p>
            {current.data.excluded.map((x) => <p key={x.key} className="text-muted-foreground">{x.label}: {x.count}</p>)}
          </div>
        )}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {notice && <p role="status" className="text-sm">{notice}</p>}
        {!audienceReady && <p className="text-xs text-muted-foreground">Upload a customer list, map its columns and confirm it before previewing or saving.</p>}
        <Button disabled={busy === "save" || !audienceReady} onClick={save}><Plus /> {busy === "save" ? "Saving…" : "Save Test draft"}</Button>
      </div>
      <div className="min-w-0 space-y-3">
        <h2 className="font-display text-xl font-bold">{kind === "Campaign" ? "Campaigns" : "Newsletters"}</h2>
        {!drafts.length && <p className="text-sm text-muted-foreground">No Test {kind.toLowerCase()} drafts yet.</p>}
        {brevoError && <p role="status" className="text-xs text-muted-foreground">Brevo staff test results are unavailable right now. Drafts and approvals are not affected.</p>}
        {broadcastError && <p role="status" className="text-xs text-muted-foreground">Test dry-run results are unavailable right now. Drafts and approvals are not affected.</p>}
        {drafts.map((c) => {
          const d = (c.details ?? {}) as Record<string, unknown>;
          const pilot = d["channel"] === "Email" ? brevoById.get(c.id) : undefined;
          const state = c.approval_state ?? "";
          const tpl = d["whatsapp_template"] && typeof d["whatsapp_template"] === "object" ? (d["whatsapp_template"] as Record<string, unknown>) : null;
          const savedChannel = staffChannels.find((x) => x === d["channel"]);
          const audience = savedAudienceIds(d);
          const sp = savedPreviews[c.id];
          const dryRun = broadcastById.get(c.id);
          const canRequest = ["Draft", "Changes Requested"].includes(c.status) && !["Approved", "Awaiting approval"].includes(state);
          return (
            <article key={c.id} className="panel min-w-0 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold [overflow-wrap:anywhere]">{c.title}</h3><span className="status-chip bg-secondary">{c.status}</span></div>
              <p className="mt-1 text-xs text-muted-foreground">{c.reference}, {String(d["channel"] ?? "Channel not recorded")}{state ? `, approval ${state}` : ""}</p>
              {typeof d["subject"] === "string" && d["subject"] && <p className="mt-2 text-sm font-semibold [overflow-wrap:anywhere]">{String(d["subject"])}</p>}
              {typeof d["content"] === "string" && <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{String(d["content"])}</p>}
              {tpl && <p className="mt-2 text-xs [overflow-wrap:anywhere]">WhatsApp template: {String(tpl["name"] ?? "name not recorded")}, language {String(tpl["language"] ?? "not recorded")}</p>}
              {savedChannel && audience && <p className="mt-2 text-xs text-muted-foreground">Saved audience: {audience.ids === null ? "all permitted Test customers" : `${audience.ids.length} selected customers`}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {savedChannel && audience && <Button size="sm" variant="outline" disabled={sp?.busy === true} onClick={() => previewSaved(c.id, savedChannel, audience.ids)}>{sp?.busy ? "Checking audience…" : "Preview saved audience"}</Button>}
                {canRequest && <Button size="sm" variant="outline" disabled={busy === c.id} onClick={() => requestApproval(c.id)}><Send /> Request internal approval</Button>}
              </div>
              {canRequest && <p className="mt-2 text-xs text-muted-foreground">{savedChannel === "WhatsApp" ? "After approval, review and queue the live send separately." : "Approval stages a Test run only. Nothing is sent."}</p>}
              {sp?.error && <p role="alert" className="mt-2 text-xs text-danger">{sp.error}</p>}
              {sp?.data && (
                <div role="status" className="mt-2 rounded-md border bg-secondary p-3 text-xs">
                  <p>{sp.data.reviewed} customers reviewed, {sp.data.eligible} eligible for {savedChannel}, {sp.data.excluded.reduce((t, x) => t + x.count, 0)} excluded.</p>
                  {sp.data.excluded.map((x) => <p key={x.key} className="text-muted-foreground">{x.label}: {x.count}</p>)}
                  <p className="mt-1">{sp.data.outboundSent ? "The preview reported an outbound send. Check this campaign before continuing." : "Nothing was sent."}</p>
                </div>
              )}
              {dryRun && <BroadcastDryRun r={dryRun} />}
              {savedChannel === "WhatsApp" && state === "Approved" && tpl &&
                typeof tpl["name"] === "string" && typeof tpl["language"] === "string" && (
                  <WhatsAppCampaignDelivery id={c.id} name={tpl["name"]} language={tpl["language"]}
                    audienceSize={audience?.ids?.length ?? 0} />
                )}
              {pilot && <BrevoStaffTest r={pilot} />}
            </article>
          );
        })}
        <p className="text-xs text-muted-foreground">Email and SMS here use the existing test workflow. Approved WhatsApp campaigns can be sent live after review.</p>
      </div>
    </section>
  );
}
