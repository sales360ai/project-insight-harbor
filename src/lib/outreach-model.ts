export type Prospect = { id: string; name: string; email: string; phone: string; company: string; segment: string; consent: Consent; emailConsent?: Consent; whatsappConsent?: Consent };
export type Consent = "Opted in" | "Unknown" | "Opted out";
export type OutreachChannel = "Email" | "WhatsApp";
export type OutreachKind = "Campaign" | "Newsletter";
export type OutreachCampaign = { id: string; name: string; kind: OutreachKind; channel: OutreachChannel; segment: string; subject: string; message: string; status: "Draft" | "Scheduled in demo" | "Sent in demo"; audience: number; createdAt: string };
/** Permission for one channel; falls back to the single saved value on older prospects. */
export const channelConsent = (p: Prospect, channel: OutreachChannel): Consent => (channel === "Email" ? p.emailConsent : p.whatsappConsent) ?? p.consent;
/** Only opted-in contacts with the needed address are reachable. */
export function reachable(prospects: Prospect[], segment: string, channel: OutreachChannel) {
  return prospects.filter((p) => (segment === "All prospects" || p.segment === segment) && channelConsent(p, channel) === "Opted in" && (channel === "Email" ? !!p.email : !!p.phone));
}
export const sampleProspects: Prospect[] = [
  { id: "sp1", name: "Anita Rao", email: "anita@freshbasket.example", phone: "+919800000001", company: "Fresh Basket", segment: "Retail stores", consent: "Opted in" },
  { id: "sp2", name: "Karan Mehta", email: "karan@urbanloom.example", phone: "", company: "Urban Loom", segment: "D2C brands", consent: "Opted in" },
  { id: "sp3", name: "Divya Iyer", email: "", phone: "+919800000003", company: "Spice Route Cafe", segment: "Retail stores", consent: "Unknown" },
  { id: "sp4", name: "Rahul Sen", email: "rahul@techcart.example", phone: "+919800000004", company: "TechCart", segment: "D2C brands", consent: "Opted out" },
];
export type StaffOutreachChannel = "Email" | "WhatsApp" | "SMS";
export const staffChannels: StaffOutreachChannel[] = ["Email", "WhatsApp", "SMS"];
type Rec = { module: string; environment: string; is_demo: boolean; details: unknown };
const det = (r: Rec) => (r.details && typeof r.details === "object" ? (r.details as Record<string, unknown>) : {});
/** Staff Test customers: permitted Test, non-demo customer records only. */
export const staffCustomers = <T extends Rec>(records: T[]) => records.filter((r) => r.module === "customers" && r.environment === "Test" && !r.is_demo);
/** Persisted staff outreach drafts saved through the Test preview path. */
export const staffDrafts = <T extends Rec>(records: T[]) => records.filter((r) => r.module === "campaigns" && r.environment === "Test" && !r.is_demo && det(r)["outreach_mode"] === "test_preview");
/** Keeps one draft UUID per identical submission so network retries never create a second draft. */
export function draftIdKeeper(newId: () => string = () => crypto.randomUUID()) {
  let last: { key: string; id: string } | null = null;
  return {
    idFor(input: unknown) { const key = JSON.stringify(input); if (!last || last.key !== key) last = { key, id: newId() }; return last.id; },
    done() { last = null; },
  };
}
const outcomeNames: Record<string, string> = { eligible: "Eligible", inactive_customer: "Inactive customer", contact_not_permitted: "Missing contact permission", channel_consent_missing: "Missing permission for this channel", no_consent: "No consent", opted_out: "Opted out", missing_destination: "No address for this channel", missing_email: "No email address", missing_phone: "No phone number", duplicate_destination: "Duplicate address", not_permitted: "Not permitted", invalid_destination: "Invalid address", suppressed: "Suppressed" };
export const outcomeLabel = (k: string) => outcomeNames[k] ?? (k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()));
/** Normalises the preview RPC payload; throws if counts are missing so staff never see invented numbers. */
export function readPreview(v: unknown) {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const reviewed = o["reviewed"], eligible = o["eligible"];
  if (typeof reviewed !== "number" || typeof eligible !== "number") throw new Error("Preview returned no audience counts.");
  const raw = o["outcomes"];
  const outcomes: { key: string; label: string; count: number }[] = [];
  if (Array.isArray(raw)) for (const x of raw) { const e = (x ?? {}) as Record<string, unknown>; const key = String(e["decision"] ?? e["outcome"] ?? e["reason"] ?? ""); const count = Number(e["count"] ?? 1); if (key) { const f = outcomes.find((y) => y.key === key); if (f) f.count += count; else outcomes.push({ key, label: outcomeLabel(key), count }); } }
  else if (raw && typeof raw === "object") for (const [key, c] of Object.entries(raw)) outcomes.push({ key, label: outcomeLabel(key), count: Number(c) || 0 });
  return { reviewed, eligible, excluded: outcomes.filter((x) => x.key !== "eligible"), outboundSent: o["outbound_sent"] === true };
}

export type UploadChannel = "Email" | "WhatsApp";
export const UPLOAD_MAX_ROWS = 5000;
export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
/** A parsed list: one header row and data rows, addressed by column position so duplicate headers stay distinct. */
export type UploadTable = { headers: string[]; rows: string[][] };
export const mappingFields = [
  { key: "name", label: "Name" }, { key: "email", label: "Email" }, { key: "phone", label: "Phone with country code" }, { key: "company", label: "Company" },
  { key: "segment", label: "Segment" }, { key: "emailConsent", label: "Email permission" }, { key: "whatsappConsent", label: "WhatsApp permission" },
] as const;
export type MappingField = (typeof mappingFields)[number]["key"];
export type ColumnMapping = Record<MappingField, number | null>;
const cellText = (v: unknown) => String(v ?? "").replace(/^\uFEFF/, "").trim();
/** Turns parsed rows (first row = headers) into a table, or says why the file cannot be used. */
export function toUploadTable(grid: unknown[][]): UploadTable | { error: string } {
  const lines = grid.map((r) => (Array.isArray(r) ? r.map(cellText) : [])).filter((r) => r.some(Boolean));
  const head = lines[0];
  if (!head) return { error: "The file is empty. Add a header row and at least one row, then choose it again." };
  const rows = lines.slice(1);
  if (!rows.length) return { error: "The file has a header row but no rows under it." };
  if (rows.length > UPLOAD_MAX_ROWS) return { error: `The file has more than ${UPLOAD_MAX_ROWS.toLocaleString("en-IN")} rows. Split it and upload in parts.` };
  const width = rows.reduce((w, r) => Math.max(w, r.length), head.length);
  return { headers: Array.from({ length: width }, (_, i) => head[i] ?? ""), rows };
}
export const columnLabel = (headers: string[], i: number) => `Column ${i + 1}: ${headers[i] || "no header"}`;
const headerHints: Record<MappingField, string[]> = {
  name: ["name", "fullname", "contactname", "customername"],
  email: ["email", "emailaddress", "emailid", "mail"],
  phone: ["phone", "phonenumber", "phoneno", "mobile", "mobilenumber", "mobileno", "whatsapp", "whatsappnumber", "whatsappno"],
  company: ["company", "companyname", "organisation", "organization"],
  segment: ["segment", "group", "list"],
  emailConsent: ["emailconsent", "emailpermission", "emailoptin"],
  whatsappConsent: ["whatsappconsent", "whatsapppermission", "whatsappoptin"],
};
/** Suggests a column only for a clear header match; the first matching column wins and each column is suggested once. */
export function suggestMapping(headers: string[]): ColumnMapping {
  const keys = headers.map((h) => h.toLowerCase().replace(/[^a-z]/g, ""));
  const used = new Set<number>();
  const out = {} as ColumnMapping;
  for (const f of mappingFields) {
    const i = keys.findIndex((k, n) => !used.has(n) && headerHints[f.key].includes(k));
    out[f.key] = i >= 0 ? i : null;
    if (i >= 0) used.add(i);
  }
  return out;
}
/** Explicit yes or no only; anything else, including blank, stays Unknown. */
export function consentValue(v: string): Consent {
  const t = v.trim().toLowerCase().replace(/[\s_-]+/g, " ");
  if (/^(yes|y|true|1|opted in|opt in|optin|subscribed|permitted|allowed)$/.test(t)) return "Opted in";
  if (/^(no|n|false|0|opted out|opt out|optout|unsubscribed|do not contact|dnc|stop|rejected)$/.test(t)) return "Opted out";
  return "Unknown";
}
/** Same rules as the server match: lowercase email, or a phone with + and country code after removing spaces, brackets, dots and hyphens. */
export function normaliseDestination(channel: UploadChannel, raw: string): string | null {
  if (channel === "Email") { const e = raw.trim().toLowerCase(); return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null; }
  const p = raw.trim().replace(/[ ().-]/g, "");
  return /^\+[1-9][0-9]{7,14}$/.test(p) ? p : null;
}
const at = (r: string[], i: number | null) => (i === null ? "" : (r[i] ?? ""));
/** What must be mapped before a preview makes sense. Empty string means the mapping is usable. */
export function mappingProblem(mapping: ColumnMapping, purpose: "prospects" | "campaign", channel: UploadChannel) {
  if (purpose === "campaign") {
    if (channel === "Email" && mapping.email === null) return "Choose the column that holds the email address.";
    if (channel === "WhatsApp" && mapping.phone === null) return "Choose the column that holds the phone number with its country code.";
    return "";
  }
  if (mapping.name === null) return "Choose the column that holds the name.";
  if (mapping.email === null && mapping.phone === null) return "Choose a column for Email or Phone.";
  return "";
}
export type RowOutcome = "ready" | "duplicate" | "invalid" | "opted_out";
export const rowOutcomeLabel: Record<RowOutcome, string> = { ready: "Ready to match", duplicate: "Duplicate", invalid: "Invalid", opted_out: "Opted out" };
/** Sorts every row into one bucket for the channel. A destination with an explicit opt-out on any of its rows is excluded; permission in the file never makes a row eligible. */
export function uploadPreview(table: UploadTable, mapping: ColumnMapping, channel: UploadChannel) {
  const col = channel === "Email" ? mapping.email : mapping.phone;
  const consentCol = channel === "Email" ? mapping.emailConsent : mapping.whatsappConsent;
  const dest = table.rows.map((r) => normaliseDestination(channel, at(r, col)));
  const optedOut = new Set<string>();
  table.rows.forEach((r, i) => { const d = dest[i]; if (d && consentCol !== null && consentValue(at(r, consentCol)) === "Opted out") optedOut.add(d); });
  const seen = new Set<string>(); const destinations: string[] = [];
  const outcomes: RowOutcome[] = dest.map((d) => {
    if (!d) return "invalid";
    if (seen.has(d)) return "duplicate";
    seen.add(d);
    if (optedOut.has(d)) return "opted_out";
    destinations.push(d);
    return "ready";
  });
  const count = (o: RowOutcome) => outcomes.filter((x) => x === o).length;
  return { rows: table.rows.length, ready: count("ready"), duplicates: count("duplicate"), invalid: count("invalid"), optOuts: count("opted_out"), outcomes, destinations };
}
export type UploadPreview = ReturnType<typeof uploadPreview>;
/** The mapped values of one row, for the preview table. */
export const mappedRow = (table: UploadTable, mapping: ColumnMapping, i: number) => Object.fromEntries(mappingFields.map((f) => [f.key, at(table.rows[i] ?? [], mapping[f.key])])) as Record<MappingField, string>;
/** Adds mapped rows to the prospect list. An existing prospect (same email or phone) is kept as it is; only an explicit opt-out is applied to it, and an opt-out is never lifted. */
export function mergeProspects(existing: Prospect[], table: UploadTable, mapping: ColumnMapping, defaultSegment: string, newId: (i: number) => string = (i) => `p-${Date.now()}-${i}`) {
  const prospects = existing.map((p) => ({ ...p }));
  let added = 0, updated = 0, unchanged = 0, skipped = 0;
  table.rows.forEach((r, i) => {
    const name = at(r, mapping.name);
    const email = normaliseDestination("Email", at(r, mapping.email)) ?? "";
    const phone = normaliseDestination("WhatsApp", at(r, mapping.phone)) ?? "";
    if (!name || (!email && !phone)) { skipped += 1; return; }
    const emailConsent = mapping.emailConsent === null ? "Unknown" : consentValue(at(r, mapping.emailConsent));
    const whatsappConsent = mapping.whatsappConsent === null ? "Unknown" : consentValue(at(r, mapping.whatsappConsent));
    const found = prospects.find((p) => (!!email && p.email.toLowerCase() === email) || (!!phone && p.phone.replace(/[ ().-]/g, "") === phone));
    if (found) {
      let changed = false;
      if (emailConsent === "Opted out" && channelConsent(found, "Email") !== "Opted out") { found.emailConsent = "Opted out"; changed = true; }
      if (whatsappConsent === "Opted out" && channelConsent(found, "WhatsApp") !== "Opted out") { found.whatsappConsent = "Opted out"; changed = true; }
      if (changed) updated += 1; else unchanged += 1;
      return;
    }
    prospects.push({ id: newId(i), name, email, phone, company: at(r, mapping.company), segment: at(r, mapping.segment) || defaultSegment || "General", consent: emailConsent === whatsappConsent ? emailConsent : "Unknown", emailConsent, whatsappConsent });
    added += 1;
  });
  return { prospects, added, updated, unchanged, skipped };
}
export type ImportRow = { name: string; email: string; phone: string; company: string };
export const IMPORT_SAVE_MAX = 500;
/**
 * The rows a confirmed import may save to Test. Only name, email, phone and company are kept: permission columns are
 * never carried, so a saved contact starts as Unknown. A row with an explicit opt-out, or sharing a destination with one, is held back.
 */
export function importRows(table: UploadTable, mapping: ColumnMapping) {
  const parsed = table.rows.map((r) => ({
    name: at(r, mapping.name).trim(), company: at(r, mapping.company).trim(),
    email: normaliseDestination("Email", at(r, mapping.email)) ?? "", phone: normaliseDestination("WhatsApp", at(r, mapping.phone)) ?? "",
    emailOut: mapping.emailConsent !== null && consentValue(at(r, mapping.emailConsent)) === "Opted out",
    phoneOut: mapping.whatsappConsent !== null && consentValue(at(r, mapping.whatsappConsent)) === "Opted out",
  }));
  const outEmail = new Set(parsed.filter((r) => r.emailOut && r.email).map((r) => r.email));
  const outPhone = new Set(parsed.filter((r) => r.phoneOut && r.phone).map((r) => r.phone));
  const seenEmail = new Set<string>(), seenPhone = new Set<string>();
  const rows: ImportRow[] = []; let skipped = 0, optedOut = 0, duplicates = 0;
  for (const r of parsed) {
    if (!r.name || (!r.email && !r.phone)) { skipped += 1; continue; }
    if (r.emailOut || r.phoneOut || outEmail.has(r.email) || outPhone.has(r.phone)) { optedOut += 1; continue; }
    if ((r.email && seenEmail.has(r.email)) || (r.phone && seenPhone.has(r.phone))) { duplicates += 1; continue; }
    if (r.email) seenEmail.add(r.email);
    if (r.phone) seenPhone.add(r.phone);
    rows.push({ name: r.name.slice(0, 200), email: r.email, phone: r.phone, company: r.company.slice(0, 200) });
  }
  return { rows, skipped, optedOut, duplicates };
}
/** Splits rows into new contacts and ones that already exist as customers (same email, or same phone digits), so a repeated import adds nothing. */
export function splitExisting(rows: ImportRow[], existing: unknown[]) {
  const digits = (v: string) => v.replace(/\D/g, "");
  const emails = new Set<string>(), phones = new Set<string>();
  for (const d of existing) {
    const o = d && typeof d === "object" ? (d as Record<string, unknown>) : {};
    if (typeof o["email"] === "string" && o["email"].trim()) emails.add(o["email"].trim().toLowerCase());
    if (typeof o["phone"] === "string" && digits(o["phone"])) phones.add(digits(o["phone"]));
  }
  const fresh = rows.filter((r) => !(r.email && emails.has(r.email)) && !(r.phone && phones.has(digits(r.phone))));
  return { fresh, already: rows.length - fresh.length };
}
export type UploadMatch = { customer_ids: string[]; reviewed: number; matched: number; unmatched: number; invalid: number; duplicate_rows: number; ambiguous: number };
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Normalises the upload-match RPC payload; throws when ids or counts are missing so an unchecked list is never treated as an audience. */
export function readUploadMatch(v: unknown): UploadMatch {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const ids = o["customer_ids"];
  if (!Array.isArray(ids) || ids.some((x) => typeof x !== "string" || !uuidRe.test(x))) throw new Error("The match returned no customer list.");
  const n = (k: string) => { const x = o[k]; if (typeof x !== "number" || !Number.isFinite(x) || x < 0) throw new Error("The match returned no counts."); return x; };
  return { customer_ids: ids as string[], reviewed: n("reviewed"), matched: n("matched"), unmatched: n("unmatched"), invalid: n("invalid"), duplicate_rows: n("duplicate_rows"), ambiguous: n("ambiguous") };
}
export const waTemplateNameRe = /^[a-z0-9_]{1,512}$/;
export const waLanguageRe = /^[a-z]{2,3}(_[A-Z]{2})?$/;
/** WhatsApp template rules: lowercase name with numbers/underscores, language like en_US or hi. Empty string means valid. */
export function waTemplateError(name: string, language: string) {
  if (!waTemplateNameRe.test(name)) return "Template name must use lowercase letters, numbers and underscores (1 to 512 characters).";
  if (!waLanguageRe.test(language)) return "Language must be a code such as en_US or hi.";
  return "";
}
/** The exact audience stored on a saved Test draft: an id list (possibly empty), or null for all permitted customers. */
export function savedAudienceIds(details: unknown): { ids: string[] | null } | null {
  const v = (details && typeof details === "object" ? (details as Record<string, unknown>) : {})["outreach_customer_ids"];
  if (v === null || v === undefined) return { ids: null };
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string" || !uuidRe.test(x))) return null;
  return { ids: v as string[] };
}
