import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { matchOutreachUpload, outreachBrevoResults, outreachBroadcastResults, previewOutreachAudience, saveOutreachDraft, type BrevoTestResult, type BroadcastTestResult } from "@/lib/outreach.functions";
import { requestEngagementApproval } from "@/lib/engagement.functions";
import { draftIdKeeper, readPreview, readUploadMatch, savedAudienceIds, staffChannels, staffCustomers, staffDrafts, uploadDestinations, waTemplateError, UPLOAD_MAX_BYTES, type StaffOutreachChannel, type UploadMatch } from "@/lib/outreach-model";
import type { CommandRecord } from "@/lib/command-model";
import { Upload, Plus, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs } from "./admin-common";
import { CommandShell } from "./shell";
import { useWorkspace } from "./workspace";
import { mapProspects, reachable, sampleProspects, type OutreachCampaign, type OutreachChannel, type OutreachKind, type Prospect } from "@/lib/outreach-model";

const tabs = ["Prospects", "Segments", "Campaigns", "Newsletters"] as const;
const input = "h-11 w-full rounded-md border bg-background px-3 text-sm";

export function OutreachPage() {
  const { workspace } = useWorkspace();
  const [tab, setTab] = useState<string>("Prospects");
  const [prospects, setProspects] = useState<Prospect[]>(sampleProspects);
  const [campaigns, setCampaigns] = useState<OutreachCampaign[]>([]);
  const [importSegment, setImportSegment] = useState("");
  const [notice, setNotice] = useState("");
  const [skipped, setSkipped] = useState<{ row: number; reason: string }[]>([]);
  const [search, setSearch] = useState("");
  const [segmentFilter, setSegmentFilter] = useState("All prospects");
  const file = useRef<HTMLInputElement>(null);
  const segments = useMemo(() => Array.from(new Set(prospects.map((p) => p.segment))).sort(), [prospects]);

  async function importFile(f: File | undefined) {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return setNotice("File is larger than 5 MB. Split it and import in parts.");
    try {
      let rows: Record<string, unknown>[];
      if (/\.csv$/i.test(f.name)) {
        const Papa = (await import("papaparse")).default;
        const res = Papa.parse<Record<string, unknown>>(await f.text(), { header: true, skipEmptyLines: true });
        if (res.errors.length) return setNotice(`Could not read the CSV: ${res.errors[0]?.message ?? "format error"}`);
        rows = res.data;
      } else {
        const XLSX = await import("xlsx");
        const wb = XLSX.read(await f.arrayBuffer());
        const sheet = wb.Sheets[wb.SheetNames[0] ?? ""];
        rows = sheet ? XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false }) : [];
      }
      const { added, skipped } = mapProspects(rows, importSegment.trim(), prospects);
      setProspects((p) => [...p, ...added]);
      setSkipped(skipped);
      setNotice(`${rows.length} rows read: ${added.length} prospects added, ${skipped.length} skipped.`);
    } catch {
      setNotice("Could not read this file. Use CSV or Excel (.xlsx).");
    } finally {
      if (file.current) file.current.value = "";
    }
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
      <input ref={file} type="file" className="hidden" aria-label="Import prospects file" accept=".csv,.xlsx,.xls" onChange={(e) => importFile(e.target.files?.[0])} />

      {tab === "Prospects" && (
        <section className="min-w-0 space-y-5">
          <div className="panel flex flex-wrap items-end gap-3 p-5">
            <label className="min-w-0 flex-1 basis-60 text-sm font-semibold">Segment for rows without one
              <input className={`${input} mt-2`} value={importSegment} placeholder="For example Trade fair 2026" onChange={(e) => setImportSegment(e.target.value)} />
            </label>
            <Button onClick={() => file.current?.click()}><Upload /> Import CSV or Excel</Button>
          </div>
          <p className="text-xs text-muted-foreground">Columns: name, email, phone (with +country code), company, segment, consent. Consent must say yes to be contacted; blank means Unknown. Duplicates are skipped.</p>
          {skipped.length > 0 && <ul className="panel space-y-1 p-5 text-sm">{skipped.slice(0, 20).map((s) => <li key={s.row}>Row {s.row}: {s.reason}</li>)}{skipped.length > 20 && <li>and {skipped.length - 20} more</li>}</ul>}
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
                    <td data-label="Consent"><span className={`status-chip ${p.consent === "Opted in" ? "bg-success-soft text-success" : p.consent === "Opted out" ? "bg-danger-soft text-danger" : "bg-secondary"}`}>{p.consent}</span></td>
                    <td className="p-2"><Button size="icon" variant="ghost" aria-label={`Remove ${p.name}`} onClick={() => setProspects((x) => x.filter((y) => y.id !== p.id))}><Trash2 /></Button></td>
                  </tr>
                ))}
                {!shown.length && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">No prospects match.</td></tr>}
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
/** Reads rows in the browser with the existing CSV/Excel parsers; the file itself is never stored or uploaded. */
async function readListRows(f: File): Promise<Record<string, unknown>[]> {
  if (/\.csv$/i.test(f.name)) {
    const Papa = (await import("papaparse")).default;
    const res = Papa.parse<Record<string, unknown>>(await f.text(), { header: true, skipEmptyLines: true });
    if (res.errors.some((e) => e.type === "Quotes" || e.type === "Delimiter")) throw new Error("format");
    return res.data;
  }
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await f.arrayBuffer());
  const sheet = wb.Sheets[wb.SheetNames[0] ?? ""];
  return sheet ? XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false }) : [];
}
type UploadState = { fileName: string; status: "checking" | "done" | "error"; match?: UploadMatch; blank?: number; error?: string };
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
  const [mode, setMode] = useState<"all" | "selected" | "upload">("all");
  const [upload, setUpload] = useState<UploadState | null>(null);
  const uploadRun = useRef(0);
  const uploadInput = useRef<HTMLInputElement>(null);
  const [waName, setWaName] = useState("");
  const [waLanguage, setWaLanguage] = useState("");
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
  // Match results belong to one channel, file and mode: any change discards them and any check still in flight.
  useEffect(() => { uploadRun.current += 1; setUpload(null); if (uploadInput.current) uploadInput.current.value = ""; }, [ch, mode]);
  useEffect(() => { if (!canUpload && mode === "upload") setMode("all"); }, [canUpload, mode]);

  async function checkUpload(f: File | undefined) {
    const run = (uploadRun.current += 1);
    if (!f) return setUpload(null);
    if (ch === "SMS") return;
    const fail = (error: string) => { if (uploadRun.current === run) setUpload({ fileName: f.name, status: "error", error }); };
    if (!/\.(csv|xlsx)$/i.test(f.name)) return fail("Use a CSV or Excel (.xlsx) file.");
    if (f.size > UPLOAD_MAX_BYTES) return fail("File is larger than 5 MB. Split it and upload in parts.");
    setUpload({ fileName: f.name, status: "checking" });
    let rows: Record<string, unknown>[];
    try { rows = await readListRows(f); } catch { return fail("Could not read this file. Use CSV or Excel (.xlsx)."); }
    const parsed = uploadDestinations(rows, ch);
    if ("error" in parsed) return fail(parsed.error);
    try {
      const match = readUploadMatch(await matchFn({ data: { channel: ch, destinations: parsed.destinations } }));
      if (uploadRun.current === run) setUpload({ fileName: f.name, status: "done", match, blank: parsed.blank });
    } catch (e) { fail(e instanceof Error && !/[@+\d]{6,}/.test(e.message) ? e.message : "Could not check this list against Test customers. Try again."); }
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
    if (!audienceReady) return setError("Upload a customer list and wait for the check to finish.");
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
            <option value="selected">Selected customers</option>
            {canUpload && <option value="upload">Upload customer list</option>}
          </select>
        </label>
        {mode === "upload" && canUpload && (
          <div className="min-w-0 space-y-2 rounded-md border p-3 text-sm">
            <input ref={uploadInput} type="file" className="hidden" aria-label="Upload customer list file" accept=".csv,.xlsx" onChange={(e) => checkUpload(e.target.files?.[0])} />
            <Button variant="outline" disabled={upload?.status === "checking"} onClick={() => uploadInput.current?.click()}><Upload /> {upload ? "Choose another file" : "Choose CSV or Excel file"}</Button>
            <p className="text-xs text-muted-foreground">Needs {ch === "Email" ? "an Email column" : "a WhatsApp, Mobile or Phone column"}. Up to 5,000 rows and 5 MB. Rows are matched to existing Test customers only. The file is not stored, and consent columns in it never grant permission.</p>
            {upload && <p className="text-xs [overflow-wrap:anywhere]">File: {upload.fileName}</p>}
            {upload?.status === "checking" && <p role="status">Checking the list against Test customers…</p>}
            {upload?.status === "error" && <p role="alert" className="text-danger">{upload.error}</p>}
            {upload?.status === "done" && upload.match && (
              <div role="status" className="rounded-md bg-secondary p-3">
                <p>{upload.match.reviewed} rows reviewed, {upload.match.matched} matched to {upload.match.customer_ids.length} Test customers.</p>
                <p className="text-muted-foreground">Unmatched: {upload.match.unmatched}</p>
                <p className="text-muted-foreground">Invalid: {upload.match.invalid}</p>
                <p className="text-muted-foreground">Duplicate rows: {upload.match.duplicate_rows}</p>
                <p className="text-muted-foreground">Matched more than one customer: {upload.match.ambiguous}</p>
                {!!upload.blank && <p className="text-muted-foreground">Rows with no address: {upload.blank}</p>}
                {!upload.match.customer_ids.length && <p className="mt-1 font-semibold">No customers matched, so this audience is empty.</p>}
              </div>
            )}
          </div>
        )}
        {mode === "selected" && (
          <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-3 text-sm">
            {customers.map((c) => (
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
        {!audienceReady && <p className="text-xs text-muted-foreground">Upload and check a customer list before previewing or saving.</p>}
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
              {canRequest && <p className="mt-2 text-xs text-muted-foreground">Approval stages a Test run only. Nothing is sent.</p>}
              {sp?.error && <p role="alert" className="mt-2 text-xs text-danger">{sp.error}</p>}
              {sp?.data && (
                <div role="status" className="mt-2 rounded-md border bg-secondary p-3 text-xs">
                  <p>{sp.data.reviewed} customers reviewed, {sp.data.eligible} eligible for {savedChannel}, {sp.data.excluded.reduce((t, x) => t + x.count, 0)} excluded.</p>
                  {sp.data.excluded.map((x) => <p key={x.key} className="text-muted-foreground">{x.label}: {x.count}</p>)}
                  <p className="mt-1">{sp.data.outboundSent ? "The preview reported an outbound send. Check this campaign before continuing." : "Nothing was sent."}</p>
                </div>
              )}
              {dryRun && <BroadcastDryRun r={dryRun} />}
              {pilot && <BrevoStaffTest r={pilot} />}
            </article>
          );
        })}
        <p className="text-xs text-muted-foreground">Test drafts only. No email, WhatsApp or SMS is sent from this page.</p>
      </div>
    </section>
  );
}
