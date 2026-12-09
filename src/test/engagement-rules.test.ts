import { describe, it, expect } from "vitest";
import {
  eligibility,
  personalize,
  templateCanActivate,
  validateEngagement,
} from "@/lib/engagement-model";
import type { CommandRecord } from "@/lib/command-model";
const customer = (details: CommandRecord["details"]): CommandRecord => ({
  id: "c",
  reference: "CUS-1",
  module: "customers",
  title: "Meera",
  customer_key: "sample-01",
  company: "Evergreen",
  owner_name: "Owner",
  assigned_to: null,
  team: "Sales",
  source: "Website",
  status: "Active",
  approval_state: "Not required",
  execution_state: "Not started",
  delivery_state: "Delivery status unavailable.",
  amount: 0,
  next_action: null,
  due_at: null,
  is_ai: false,
  is_demo: true,
  environment: "Test",
  created_at: "2026-10-26",
  updated_at: "2026-10-26",
  details,
  related_record_id: null,
  stage_changed_at: "2026-10-26",
});
describe("Phase 3 business controls", () => {
  it("calls never enter the inbox", () =>
    expect(() => validateEngagement("inbox", "Open", "Not required", { channel: "Calls" })).toThrow(
      "Calls belong",
    ));
  it("missing personalization blocks complete preview", () =>
    expect(personalize("Hello {{name}}, {{service}}", { name: "Meera" })).toEqual({
      preview: "Hello Meera, ⟦Missing: service⟧",
      missing: ["service"],
    }));
  it("WhatsApp activation needs provider and internal approval", () => {
    expect(templateCanActivate("WhatsApp", "Approved", "Pending")).toBe(false);
    expect(templateCanActivate("WhatsApp", "Approved", "Approved")).toBe(true);
  });
  it("provider approval never replaces internal approval", () =>
    expect(templateCanActivate("WhatsApp", "Draft", "Approved")).toBe(false));
  it("opt-outs exclude campaign and retention contact", () =>
    expect(
      eligibility(
        customer({ contact_permission: "Opted out", consent_channels: ["Email"] }),
        [],
        "Email",
      ).eligible,
    ).toBe(false));
  it("human takeover excludes automated contact", () =>
    expect(
      eligibility(customer({ consent_channels: ["Email"], human_takeover: true }), [], "Email")
        .eligible,
    ).toBe(false));
  it("frequency is checked at send time", () => {
    const c = customer({
      consent_channels: ["Email"],
      frequency_hours: 48,
      last_contact_sent_at: "2026-10-25T10:00:00Z",
    });
    expect(eligibility(c, [], "Email", Date.parse("2026-10-26T10:00:00Z")).eligible).toBe(false);
    expect(eligibility(c, [], "Email", Date.parse("2026-10-27T10:00:00Z")).eligible).toBe(true);
  });
  it("purchase stops pre-purchase messages", () => {
    const c = customer({ consent_channels: ["Email"] });
    expect(
      eligibility(
        c,
        [{ ...c, module: "orders", details: { verified_payment_status: "Paid" } }],
        "Email",
        Date.now(),
        true,
      ).eligible,
    ).toBe(false);
  });
  it("private knowledge needs explicit publication permission", () =>
    expect(() =>
      validateEngagement("knowledge", "Published", "Approved", { private_customer_data: true }),
    ).toThrow("explicit"));
  it("upload never implies approval or publication", () =>
    expect(() => validateEngagement("knowledge", "Published", "Not required", {})).toThrow(
      "approved version",
    ));
  it("support resolution requires a real resolution note", () =>
    expect(() => validateEngagement("support", "Resolved", "Not required", {})).toThrow(
      "resolution",
    ));
  it("reopening support requires explanation", () =>
    expect(() => validateEngagement("support", "New", "Not required", {}, "Closed")).toThrow(
      "Reopening",
    ));
});

import { callCategory as cat } from "@/lib/engagement-model";
describe("call tab categories", () => {
  const el = (details: Record<string, unknown>) => ({ source: "ElevenLabs", title: "Meera Customer Support Agent", details: { provider: "ElevenLabs", ...details } });
  it("gives each call exactly one home from provider metadata only", () => {
    expect(cat(el({ voice_agent_role: "Customer Support", voice_agent: "Meera Customer Support Agent" }))).toBe("Customer Support · Meera");
    expect(cat(el({ voice_agent: "Sales360 Customer Advisor" }))).toBe("Customer Advisor");
    expect(cat(el({ voice_agent: "Meera Customer Support Agent" }))).toBe("Other calls");
    expect(cat(el({ voice_agent: "sales360 customer advisor" }))).toBe("Other calls");
    expect(cat({ source: "Manual", details: { provider: "ElevenLabs", voice_agent: "Sales360 Customer Advisor" } })).toBe("Other calls");
    expect(cat({ source: "ElevenLabs", details: { voice_agent: "Sales360 Customer Advisor", transcript: "Meera" } })).toBe("Other calls");
    expect(cat({ source: "ElevenLabs", details: null })).toBe("Other calls");
  });
});
