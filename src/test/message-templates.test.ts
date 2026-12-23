import { describe, it, expect } from "vitest";
import {
  evaluateTemplateTest,
  parseBrevoTemplate,
  parseWhatsAppTemplate,
  renderTemplate,
  sanitizeEmailHtml,
  whatsappBodyParameters,
} from "@/lib/message-templates-model";
import { brevoCatalogue, whatsappCatalogue } from "@/lib/message-templates.server";
import type { CommandRecord } from "@/lib/command-model";

const customer = (details: CommandRecord["details"]): CommandRecord => ({
  id: "c1",
  reference: "CUS-SYN",
  module: "customers",
  title: "Synthetic Customer",
  customer_key: "syn-01",
  company: "Synthetic Co",
  owner_name: "Owner",
  assigned_to: null,
  team: "Sales",
  source: "Test",
  status: "Active",
  approval_state: "Not required",
  execution_state: "Not started",
  delivery_state: "Delivery status unavailable.",
  amount: 0,
  next_action: null,
  due_at: null,
  is_ai: false,
  is_demo: false,
  environment: "Test",
  created_at: "2026-12-01",
  updated_at: "2026-12-01",
  details,
  related_record_id: null,
  stage_changed_at: "2026-12-01",
});
const wa = (name: string, status: string, text = "Hi {{1}}, your ticket {{2}} is {{3}}.") => ({
  id: `id_${name}`,
  name,
  status,
  language: "en",
  category: "UTILITY",
  components: [
    { type: "BODY", text, example: { body_text: [["Rahul", "SUP-1", "open"]] } },
    { type: "FOOTER", text: "Sales360.ai" },
    { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Resolved" }] },
  ],
});
const consented = {
  phone: "+919900000001",
  email: "syn@example.com",
  contact_permission: "Granted",
  consent_channels: ["WhatsApp", "Email"],
};
const template = parseWhatsAppTemplate(wa("support_update", "APPROVED"))!;
const filled = { "1": "Asha", "2": "SUP-9", "3": "resolved" };
const env = { LOVABLE_API_KEY: "k", WHATSAPP_API_KEY: "c", BREVO_API_KEY: "b" };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("provider template catalogue", () => {
  it("reads every WhatsApp page and returns only templates approved by Meta", async () => {
    const urls: string[] = [];
    const fetcher = (async (u: string | URL | Request) => {
      urls.push(String(u));
      return String(u).includes("after=p2")
        ? json({ data: [wa("c", "APPROVED")], paging: { cursors: { after: "p3" } } })
        : json({
            data: [wa("a", "APPROVED"), wa("b", "PENDING"), wa("r", "REJECTED")],
            paging: { cursors: { after: "p2" }, next: "https://next" },
          });
    }) as typeof fetch;
    const c = await whatsappCatalogue(env, fetcher);
    expect(urls).toHaveLength(2);
    expect(c.total).toBe(4);
    expect(c.templates.map((t) => t.name)).toEqual(["a", "c"]);
    expect(c.templates[0]).toMatchObject({
      status: "APPROVED",
      language: "en",
      variables: ["1", "2", "3"],
      examples: { "1": "Rahul" },
      footer: "Sales360.ai",
      buttons: ["Resolved"],
    });
  });
  it("reports a missing Brevo connection instead of sample rows, and never calls out", async () => {
    let calls = 0;
    const c = await brevoCatalogue({ LOVABLE_API_KEY: "k" }, (async () => {
      calls += 1;
      return json({});
    }) as typeof fetch);
    expect(c).toMatchObject({ connected: false, templates: [], total: 0 });
    expect(c.error).toContain("Brevo is not connected");
    expect(calls).toBe(0);
  });
  it("reads every Brevo page with status, subject and sanitised HTML", async () => {
    const row = (id: number, isActive: boolean) => ({
      id,
      name: `T${id}`,
      subject: "Hello {{ params.first_name }}",
      isActive,
      htmlContent: `<p onclick="x()">Hi {{params.first_name}}</p><script>alert(1)</script><a href="javascript:x()">go</a>`,
    });
    const fetcher = (async (u: string | URL | Request) =>
      json({
        count: 51,
        templates: String(u).includes("offset=50")
          ? [row(51, false)]
          : Array.from({ length: 50 }, (_, i) => row(i + 1, true)),
      })) as typeof fetch;
    const c = await brevoCatalogue(env, fetcher);
    expect(c.total).toBe(51);
    expect(c.templates[50]).toMatchObject({ id: "51", status: "Inactive", sendable: false });
    expect(c.templates[0]).toMatchObject({
      status: "Active",
      subject: "Hello {{ params.first_name }}",
      variables: ["first_name"],
    });
    expect(c.templates[0]?.html).not.toMatch(/script|onclick|javascript:/i);
  });
  it("returns a safe provider error with the HTTP status only", async () => {
    const c = await whatsappCatalogue(env, (async () =>
      json({ error: { message: "secret detail" } }, 403)) as typeof fetch);
    expect(c.error).toContain("HTTP 403");
    expect(c.error).not.toContain("secret detail");
  });
});

describe("email preview sanitisation", () => {
  it("removes scripts, handlers, frames, forms and script links", () => {
    const out = sanitizeEmailHtml(
      `<div onload=x() style="color:red">ok<iframe src="https://x"></iframe><form action="/x"><input name=a></form><img src="javascript:alert(1)"><meta http-equiv="refresh" content="0"><b>bold</b></div>`,
    );
    expect(out).toContain("<b>bold</b>");
    expect(out).not.toMatch(/onload|iframe|<form|<input|javascript:|<meta/i);
  });
});

describe("individual template follow-up in Test", () => {
  it("validates a synthetic customer with all variables, and builds positional parameters", () => {
    const r = evaluateTemplateTest({
      template,
      customer: customer(consented),
      records: [],
      values: filled,
    });
    expect(r).toMatchObject({
      outcome: "Test validated",
      reasons: [],
      preview: "Hi Asha, your ticket SUP-9 is resolved.",
    });
    expect(whatsappBodyParameters(template, filled).map((p) => p.text)).toEqual([
      "Asha",
      "SUP-9",
      "resolved",
    ]);
  });
  it("blocks a customer who opted out", () => {
    const r = evaluateTemplateTest({
      template,
      customer: customer({ ...consented, contact_permission: "Opted out" }),
      records: [],
      values: filled,
    });
    expect(r.outcome).toBe("Blocked");
    expect(r.reasons).toContain("Customer has opted out of this channel.");
  });
  it("blocks a channel without explicit consent", () => {
    const r = evaluateTemplateTest({
      template,
      customer: customer({ ...consented, consent_channels: ["Email"] }),
      records: [],
      values: filled,
    });
    expect(r.reasons).toContain("No explicit consent for this channel");
  });
  it("blocks missing variables and names them", () => {
    const r = evaluateTemplateTest({
      template,
      customer: customer(consented),
      records: [],
      values: { "1": "Asha", "3": " " },
    });
    expect(r.outcome).toBe("Blocked");
    expect(r.reasons).toContain("Missing template variables: 2, 3");
    expect(renderTemplate(template, { "1": "Asha" }).preview).toContain("⟦Missing: 2⟧");
  });
  it("blocks an invalid destination, a line break in a variable and paused outreach", () => {
    const r = evaluateTemplateTest({
      template,
      customer: customer({ ...consented, phone: "99000 00001" }),
      records: [],
      values: { ...filled, "2": "a\nb" },
      paused: true,
    });
    expect(r.reasons).toEqual(
      expect.arrayContaining([
        "Customer has no valid WhatsApp number with a country code.",
        "Variable 2 cannot contain line breaks, tabs or long runs of spaces.",
        "Future outreach paused — review before resuming.",
      ]),
    );
  });
  it("blocks a template Meta has not approved and one with a media header", () => {
    const pending = parseWhatsAppTemplate(wa("p", "PENDING"))!;
    expect(
      evaluateTemplateTest({
        template: pending,
        customer: customer(consented),
        records: [],
        values: filled,
      }).reasons,
    ).toContain("Awaiting provider approval.");
    const media = parseWhatsAppTemplate({
      ...wa("m", "APPROVED"),
      components: [
        { type: "HEADER", format: "IMAGE" },
        { type: "BODY", text: "Hi" },
      ],
    })!;
    expect(
      evaluateTemplateTest({
        template: media,
        customer: customer(consented),
        records: [],
        values: {},
      }).outcome,
    ).toBe("Blocked");
  });
  it("stops while a human has taken over the conversation", () => {
    const r = evaluateTemplateTest({
      template,
      customer: customer({ ...consented, human_takeover: true }),
      records: [],
      values: filled,
    });
    expect(r.reasons).toContain("Human takeover — automation paused");
  });
  it("validates a direct email follow-up and blocks a missing address or inactive template", () => {
    const email = parseBrevoTemplate({
      id: 7,
      name: "Follow up",
      subject: "For {{params.name}}",
      isActive: true,
      htmlContent: "<p>Hello {{ params.name }},</p><p>Thanks.</p>",
    })!;
    const ok = evaluateTemplateTest({
      template: email,
      customer: customer(consented),
      records: [],
      values: { name: "Asha" },
    });
    expect(ok).toMatchObject({ outcome: "Test validated", subject: "For Asha" });
    expect(ok.preview).toContain("Hello Asha,");
    expect(
      evaluateTemplateTest({
        template: email,
        customer: customer({ ...consented, email: "" }),
        records: [],
        values: { name: "Asha" },
      }).reasons,
    ).toContain("Customer has no valid email address.");
    const inactive = parseBrevoTemplate({
      id: 8,
      name: "Old",
      subject: "x",
      isActive: false,
      htmlContent: "<p>x</p>",
    })!;
    expect(
      evaluateTemplateTest({
        template: inactive,
        customer: customer(consented),
        records: [],
        values: {},
      }).reasons,
    ).toContain("This email template is inactive in Brevo.");
  });
});
