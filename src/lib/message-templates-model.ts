// Browser-safe rules for provider message templates (Meta WhatsApp, Brevo) and individual Test follow-ups.
import type { CommandRecord } from "./command-model";
import { detailsOf, text } from "./sales-model";
import { eligibility } from "./engagement-model";
import { normaliseDestination } from "./outreach-model";

export type TemplateChannel = "WhatsApp" | "Email";
export type ProviderTemplate = {
  channel: TemplateChannel;
  provider: "Meta WhatsApp" | "Brevo";
  id: string;
  name: string;
  status: string;
  language: string | null;
  category: string | null;
  subject: string | null;
  body: string;
  html: string | null;
  footer: string | null;
  buttons: string[];
  variables: string[];
  examples: Record<string, string>;
  updatedAt: string | null;
  sendable: boolean;
  unsupported: string | null;
};
export type TemplateCatalogue = {
  connected: boolean;
  templates: ProviderTemplate[];
  total: number;
  error: string | null;
};

export const TEST_NOT_SENT = "Test activity — not sent to a customer.";
const WA_VAR = /\{\{\s*(\w+)\s*\}\}/g;
export const EMAIL_VAR = /\{\{\s*params\.([\w.]+)\s*(?:\|[^}]*)?\}\}/g;
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const uniqueVars = (source: string, pattern: RegExp) => [
  ...new Set([...source.matchAll(pattern)].map((m) => m[1] ?? "").filter(Boolean)),
];

/** Maps one Meta template; anything that is not a usable record returns null. */
export function parseWhatsAppTemplate(raw: unknown): ProviderTemplate | null {
  const t = obj(raw);
  const id = str(t["id"]),
    name = str(t["name"]);
  if (!id || !name) return null;
  const parts = Array.isArray(t["components"]) ? t["components"].map(obj) : [];
  const part = (type: string) => parts.find((c) => str(c["type"]).toUpperCase() === type);
  const header = part("HEADER"),
    bodyPart = part("BODY");
  const body = str(bodyPart?.["text"]);
  const variables = uniqueVars(body, WA_VAR);
  const sample = obj(bodyPart?.["example"])["body_text"];
  const first = Array.isArray(sample) && Array.isArray(sample[0]) ? (sample[0] as unknown[]) : [];
  const examples: Record<string, string> = {};
  variables.forEach((v, i) => {
    const e = str(first[i]);
    if (e) examples[v] = e;
  });
  const buttonList = (
    Array.isArray(part("BUTTONS")?.["buttons"]) ? (part("BUTTONS")?.["buttons"] as unknown[]) : []
  ).map(obj);
  const headerFormat = str(header?.["format"]).toUpperCase();
  const extraVariable =
    (header && (headerFormat !== "TEXT" || WA_VAR.test(str(header["text"])))) ||
    buttonList.some(
      (b) => /\{\{/.test(str(b["url"])) || str(b["type"]).toUpperCase() === "COPY_CODE",
    );
  WA_VAR.lastIndex = 0;
  const status = str(t["status"]).toUpperCase() || "UNKNOWN";
  return {
    channel: "WhatsApp",
    provider: "Meta WhatsApp",
    id,
    name,
    status,
    language: str(t["language"]) || null,
    category: str(t["category"]) || null,
    subject: null,
    body,
    html: null,
    footer: str(part("FOOTER")?.["text"]) || null,
    buttons: buttonList.map((b) => str(b["text"])).filter(Boolean),
    variables,
    examples,
    updatedAt: null,
    sendable: status === "APPROVED" && body.length > 0,
    unsupported: extraVariable
      ? "This template has a media header or a header/button variable, which individual follow-ups do not support yet."
      : null,
  };
}

/** Removes anything active from saved email HTML. The preview also runs inside a script-less sandboxed frame. */
export function sanitizeEmailHtml(html: string) {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(
      /<(script|iframe|object|embed|form|noscript|svg|math|template|frame|frameset|applet|audio|video)\b[\s\S]*?<\/\1\s*>/gi,
      "",
    )
    .replace(
      /<\/?(script|iframe|object|embed|form|noscript|svg|math|template|frame|frameset|applet|audio|video|link|meta|base|input|button|textarea|select)\b[^>]*>/gi,
      "",
    )
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(
      /\s+(href|src|action|formaction|xlink:href|srcdoc)\s*=\s*(?:"\s*(?:javascript|vbscript|data)\s*:[^"]*"|'\s*(?:javascript|vbscript|data)\s*:[^']*'|(?:javascript|vbscript|data)\s*:[^\s>]*)/gi,
      "",
    )
    .replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/expression\s*\(|@import\b|url\(\s*['"]?\s*javascript:/gi, "");
}
export const emailPreviewDocument = (html: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src https: data:"><base target="_blank"></head><body>${sanitizeEmailHtml(html)}</body></html>`;
export const htmlToText = (html: string) =>
  sanitizeEmailHtml(html)
    .replace(/<style\b[\s\S]*?<\/style\s*>/gi, "")
    .replace(/<(br|\/p|\/div|\/tr|\/h[1-6]|\/li)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*/g, "\n\n")
    .trim();

/** Maps one saved Brevo email template. HTML is sanitised here, before it leaves the server. */
export function parseBrevoTemplate(raw: unknown): ProviderTemplate | null {
  const t = obj(raw);
  const id = str(t["id"]),
    name = str(t["name"]);
  if (!id || !name) return null;
  const html = sanitizeEmailHtml(str(t["htmlContent"])).slice(0, 300000);
  const subject = str(t["subject"]);
  const active = t["isActive"] === true;
  return {
    channel: "Email",
    provider: "Brevo",
    id,
    name,
    status: active ? "Active" : "Inactive",
    language: null,
    category: str(t["tag"]) || null,
    subject: subject || null,
    body: htmlToText(html).slice(0, 15000),
    html: html || null,
    footer: null,
    buttons: [],
    variables: uniqueVars(`${subject} ${html}`, EMAIL_VAR),
    examples: {},
    updatedAt: str(t["modifiedAt"]) || null,
    sendable: active,
    unsupported: null,
  };
}

/** Fills a template for preview; unfilled variables stay visible as missing. */
export function renderTemplate(t: ProviderTemplate, values: Record<string, string>) {
  const missing = new Set<string>();
  const fill = (source: string) =>
    source.replace(t.channel === "WhatsApp" ? WA_VAR : EMAIL_VAR, (_, key: string) => {
      const v = values[key]?.trim();
      if (!v) {
        missing.add(key);
        return `⟦Missing: ${key}⟧`;
      }
      return v;
    });
  const preview = fill(t.body),
    subject = t.subject === null ? null : fill(t.subject);
  return {
    preview,
    subject,
    missing: t.variables.filter((v) => missing.has(v) || !values[v]?.trim()),
  };
}

export function templateDestination(customer: CommandRecord, channel: TemplateChannel) {
  const d = detailsOf(customer);
  return normaliseDestination(channel, text(d[channel === "Email" ? "email" : "phone"], ""));
}

/** Every rule a single template follow-up must pass. In Test a pass is recorded, never sent. */
export function evaluateTemplateTest(input: {
  template: ProviderTemplate;
  customer: CommandRecord;
  records: CommandRecord[];
  values: Record<string, string>;
  paused?: boolean;
  now?: number;
  maxContacts?: number;
}) {
  const { template: t, customer, values } = input;
  const reasons: string[] = [];
  if (customer.module !== "customers" || customer.is_demo)
    reasons.push("Choose an existing Test customer.");
  if (!t.sendable)
    reasons.push(
      t.channel === "WhatsApp"
        ? "Awaiting provider approval."
        : "This email template is inactive in Brevo.",
    );
  if (t.unsupported) reasons.push(t.unsupported);
  if (!templateDestination(customer, t.channel))
    reasons.push(
      t.channel === "WhatsApp"
        ? "Customer has no valid WhatsApp number with a country code."
        : "Customer has no valid email address.",
    );
  const { preview, subject, missing } = renderTemplate(t, values);
  if (missing.length) reasons.push(`Missing template variables: ${missing.join(", ")}`);
  for (const v of t.variables) {
    const value = values[v] ?? "";
    if (value.length > 1024) reasons.push(`Variable ${v} is longer than 1,024 characters.`);
    else if (t.channel === "WhatsApp" && /[\n\r\t]| {4,}/.test(value.trim()))
      reasons.push(`Variable ${v} cannot contain line breaks, tabs or long runs of spaces.`);
  }
  if (input.paused) reasons.push("Future outreach paused — review before resuming.");
  reasons.push(
    ...eligibility(
      customer,
      input.records,
      t.channel,
      input.now ?? Date.now(),
      false,
      input.maxContacts === undefined ? {} : { maxContacts: input.maxContacts },
    ).reasons,
  );
  const unique = [...new Set(reasons)];
  return {
    outcome: unique.length ? ("Blocked" as const) : ("Test validated" as const),
    reasons: unique,
    preview,
    subject,
  };
}

/** Meta's positional body parameters, for the day a live dispatch is authorised. Not used in Test. */
export const whatsappBodyParameters = (t: ProviderTemplate, values: Record<string, string>) =>
  t.variables.map((v) => ({ type: "text" as const, text: (values[v] ?? "").trim() }));
