import { describe, it, expect } from "vitest";
import { ackGate, evaluateAck, staffRecipient } from "@/lib/enquiry-ack-model";
import { parseBrevoTemplate } from "@/lib/message-templates-model";
import type { CommandRecord } from "@/lib/command-model";

const enquiry = (
  over: Partial<CommandRecord> = {},
  d: Record<string, unknown> = {},
): CommandRecord => ({
  id: "e1",
  reference: "ENQ-SYNTHETIC",
  module: "leads",
  title: "Synthetic Enquiry",
  customer_key: "syn-01",
  company: "Synthetic Co",
  owner_name: "Owner",
  assigned_to: null,
  team: "Sales",
  source: "Website — Preview",
  status: "New",
  approval_state: "Not required",
  execution_state: "Not started",
  delivery_state: "Delivery status unavailable.",
  amount: 0,
  next_action: null,
  due_at: null,
  is_ai: false,
  is_demo: false,
  environment: "Test",
  created_at: "2026-12-25T10:00:00Z",
  updated_at: "2026-12-25T10:00:00Z",
  details: {
    customer_name: "Asha <b>Rao</b>",
    email: "asha@example.com",
    product_interest: "AI Agents",
    original_text: "Synthetic enquiry text",
    submission_type: "enquiry",
    contact_permission: "Unknown",
    ...d,
  },
  related_record_id: null,
  stage_changed_at: "2026-12-25T10:00:00Z",
  ...over,
});
const template = (
  active = true,
  html = "<p>Hi {{ params.NAME }}, ref {{params.reference}} for {{ params.service }}</p><script>x()</script>",
) =>
  parseBrevoTemplate({
    id: 4,
    name: "Enquiry Received",
    subject: "Thanks {{ params.FIRSTNAME }}",
    isActive: active,
    htmlContent: html,
  });
const run = (o: Partial<Parameters<typeof evaluateAck>[0]> = {}) =>
  evaluateAck({
    enquiry: enquiry(),
    template: template(),
    catalogueError: null,
    recipientSetting: undefined,
    ...o,
  });

describe("website enquiry acknowledgement acceptance check", () => {
  it("only an administrator with two-step verification passes the gate", () => {
    expect(ackGate(true, "aal2")).toBe("ok");
    expect(ackGate(true, "aal1")).toBe("mfa");
    expect(ackGate(true, undefined)).toBe("mfa");
    expect(ackGate(false, "aal2")).toBe("denied");
  });
  it("accepts exactly one staff address", () => {
    expect(staffRecipient(" Staff@Example.com ")).toBe("staff@example.com");
    for (const bad of [
      undefined,
      "",
      "a@example.com,b@example.com",
      "a@example.com; b@example.com",
      "*@example.com",
      "Staff <a@example.com>",
      "a@example.com b@example.com",
    ])
      expect(staffRecipient(bad)).toBeNull();
  });
  it("fills template #4 from the website enquiry, as text, and never enables sending", () => {
    const r = run({ recipientSetting: "staff@example.com" });
    expect(r.state).toBe("Preview ready");
    expect(r.subject).toBe("Thanks Asha");
    expect(r.html).toContain("ENQ-SYNTHETIC");
    expect(r.html).toContain("AI Agents");
    expect(r.html).not.toContain("<b>Rao</b>");
    expect(r.html).not.toContain("<script");
    expect(r.sent).toBe(false);
    expect(r.staffDispatch.enabled).toBe(false);
    expect(r.staffDispatch.recipientConfigured).toBe(true);
    expect(r.staffDispatch.blockers).toHaveLength(1);
  });
  it("reports a missing or multi-address staff recipient as a dispatch blocker", () => {
    expect(run().staffDispatch.blockers.join(" ")).toContain("No staff recipient is configured");
    const many = run({ recipientSetting: "a@example.com,b@example.com" });
    expect(many.staffDispatch.recipientConfigured).toBe(false);
    expect(many.staffDispatch.blockers.join(" ")).toContain("exactly one email address");
  });
  it("blocks with the real reason instead of a ready status", () => {
    expect(run({ template: null }).reasons).toContain(
      "Brevo template #4 was not found. Refresh the list.",
    );
    expect(run({ template: template(false) }).reasons).toContain(
      "This email template is inactive in Brevo.",
    );
    expect(
      run({ template: null, catalogueError: "Brevo refused the template list (HTTP 401)." })
        .reasons,
    ).toEqual(["Brevo refused the template list (HTTP 401)."]);
    expect(run({ template: template(true, "<p>{{ params.coupon }}</p>") }).reasons).toContain(
      "Missing template variables: coupon",
    );
    expect(run({ enquiry: enquiry({}, { contact_permission: "Opted out" }) }).reasons).toContain(
      "Customer has opted out of this channel.",
    );
    expect(run({ enquiry: enquiry({}, { email: "" }) }).reasons).toContain(
      "The enquiry has no valid email address.",
    );
    for (const e of [
      enquiry({ environment: "Live" }),
      enquiry({ is_demo: true }),
      enquiry({ module: "customers" }),
      enquiry({ source: "Manual" }),
    ])
      expect(run({ enquiry: e }).reasons).toContain("Choose a Test website enquiry.");
    expect(run({ template: null }).staffDispatch.blockers).toContain(
      "The preview must pass first.",
    );
  });
});
