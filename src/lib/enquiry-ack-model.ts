// Browser-safe rules for the website enquiry acknowledgement acceptance check. Preview only: nothing here sends.
import type { CommandRecord } from "./command-model";
import { EMAIL_VAR, renderTemplate, type ProviderTemplate } from "./message-templates-model";

export const ENQUIRY_ACK_TEMPLATE_ID = "4";
/** Name of the setting holding the one staff address a future staff dispatch may use. */
export const ENQUIRY_ACK_RECIPIENT_SETTING = "ENQUIRY_ACK_STAFF_RECIPIENT";
export const ACK_NOT_SENT = "Preview only — no email was sent.";

const details = (r: CommandRecord): Record<string, unknown> =>
  r.details && typeof r.details === "object" && !Array.isArray(r.details)
    ? (r.details as Record<string, unknown>)
    : {};
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const EMAIL = /^[^\s@,;<>*]+@[^\s@,;<>*]+\.[^\s@,;<>*]+$/;

/** Exactly one plain address, or null. Lists, wildcards and display names are refused. */
export function staffRecipient(raw: string | undefined | null): string | null {
  const v = (raw ?? "").trim().toLowerCase();
  return v.length <= 254 && EMAIL.test(v) ? v : null;
}

/** Admin + two-step session. Everyone else is refused before anything is read. */
export function ackGate(isAdmin: boolean, aal: unknown): "ok" | "mfa" | "denied" {
  if (!isAdmin) return "denied";
  return aal === "aal2" ? "ok" : "mfa";
}

export const isWebsiteTestEnquiry = (r: CommandRecord) =>
  r.module === "leads" && r.environment === "Test" && !r.is_demo && /^website\b/i.test(r.source);

const sources: Record<string, (r: CommandRecord, d: Record<string, unknown>) => string> = {
  name: (_r, d) => str(d["customer_name"]),
  firstname: (_r, d) => str(d["customer_name"]).split(/\s+/)[0] ?? "",
  email: (_r, d) => str(d["email"]),
  phone: (_r, d) => str(d["phone"]),
  company: (r) => str(r.company),
  service: (_r, d) => str(d["product_interest"]),
  message: (_r, d) => str(d["original_text"]).slice(0, 500),
  reference: (r) => r.reference,
  page: (_r, d) => str(d["source_page"]),
  date: (r) => r.created_at.slice(0, 10),
};
const aliases: Record<string, keyof typeof sources> = {
  name: "name",
  fullname: "name",
  customername: "name",
  contactname: "name",
  firstname: "firstname",
  fname: "firstname",
  email: "email",
  phone: "phone",
  mobile: "phone",
  company: "company",
  companyname: "company",
  service: "service",
  interest: "service",
  product: "service",
  productinterest: "service",
  message: "message",
  enquiry: "message",
  requirement: "message",
  requirements: "message",
  reference: "reference",
  ref: "reference",
  enquiryreference: "reference",
  enquiryid: "reference",
  page: "page",
  source: "page",
  sourcepage: "page",
  date: "date",
  receivedon: "date",
  submittedat: "date",
};
/** Fills the template's own variables from what the website enquiry actually holds; unknown names stay empty. */
export function ackValues(enquiry: CommandRecord, variables: string[]) {
  const d = details(enquiry);
  const out: Record<string, string> = {};
  for (const v of variables) {
    const key = aliases[v.toLowerCase().replace(/[^a-z]/g, "")];
    out[v] = key ? (sources[key]?.(enquiry, d) ?? "") : "";
  }
  return out;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** The already-sanitised template HTML with values filled in as text, never as markup. */
export const fillAckHtml = (html: string, values: Record<string, string>) =>
  html.replace(EMAIL_VAR, (_, key: string) => {
    const v = values[key]?.trim();
    return escapeHtml(v || `⟦Missing: ${key}⟧`);
  });

export type AckStatus = {
  state: "Preview ready" | "Blocked";
  reasons: string[];
  notes: string[];
  template: { id: string; name: string; status: string } | null;
  enquiryReference: string;
  subject: string | null;
  preview: string;
  html: string | null;
  values: Record<string, string>;
  staffDispatch: { enabled: false; recipientConfigured: boolean; blockers: string[] };
  sent: false;
  delivery: typeof ACK_NOT_SENT;
};

/** The whole acceptance decision. `staffDispatch.enabled` is always false: this path cannot send. */
export function evaluateAck(input: {
  enquiry: CommandRecord;
  template: ProviderTemplate | null;
  catalogueError: string | null;
  recipientSetting: string | undefined | null;
}): AckStatus {
  const { enquiry, template: t } = input;
  const d = details(enquiry);
  const reasons: string[] = [];
  const notes: string[] = [];
  if (!isWebsiteTestEnquiry(enquiry)) reasons.push("Choose a Test website enquiry.");
  if (!EMAIL.test(str(d["email"]))) reasons.push("The enquiry has no valid email address.");
  if (str(d["contact_permission"]) === "Opted out")
    reasons.push("Customer has opted out of this channel.");
  if (input.catalogueError) reasons.push(input.catalogueError);
  else if (!t)
    reasons.push(`Brevo template #${ENQUIRY_ACK_TEMPLATE_ID} was not found. Refresh the list.`);
  else if (!t.sendable) reasons.push("This email template is inactive in Brevo.");
  const values = t ? ackValues(enquiry, t.variables) : {};
  const rendered = t ? renderTemplate(t, values) : { preview: "", subject: null, missing: [] };
  if (rendered.missing.length)
    reasons.push(`Missing template variables: ${rendered.missing.join(", ")}`);
  if (t && /\{\{\s*contact\./i.test(`${t.subject ?? ""} ${t.html ?? ""}`))
    notes.push("Contact attributes are filled by Brevo at delivery and are shown unfilled here.");
  const raw = (input.recipientSetting ?? "").trim();
  const recipient = staffRecipient(raw);
  const blockers = ["Staff dispatch is not built into this app; this check can only preview."];
  if (!raw)
    blockers.push(
      `No staff recipient is configured. Save one address as ${ENQUIRY_ACK_RECIPIENT_SETTING}.`,
    );
  else if (!recipient)
    blockers.push(`${ENQUIRY_ACK_RECIPIENT_SETTING} must hold exactly one email address.`);
  if (reasons.length) blockers.push("The preview must pass first.");
  return {
    state: reasons.length ? "Blocked" : "Preview ready",
    reasons: [...new Set(reasons)],
    notes,
    template: t ? { id: t.id, name: t.name, status: t.status } : null,
    enquiryReference: enquiry.reference,
    subject: rendered.subject,
    preview: rendered.preview,
    html: t?.html ? fillAckHtml(t.html, values) : null,
    values,
    staffDispatch: { enabled: false, recipientConfigured: recipient !== null, blockers },
    sent: false,
    delivery: ACK_NOT_SENT,
  };
}
