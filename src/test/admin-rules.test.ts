import { describe, it, expect } from "vitest";
import {
  validateImport,
  canRetry,
  buildMetrics,
  reportRows,
  defaultReportFilter,
  integrationCatalog,
  configuredStages,
  detectRisks,
} from "@/lib/admin-model";
import { validateTransition } from "@/lib/sales-model";
import type { CommandRecord } from "@/lib/command-model";
const row = (patch: Partial<CommandRecord> = {}): CommandRecord => ({
  id: "a",
  reference: "A",
  module: "customers",
  title: "Customer",
  customer_key: "c",
  company: "Company",
  owner_name: "Unassigned",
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
  created_at: "2026-10-01T00:00:00Z",
  updated_at: "2026-10-01T00:00:00Z",
  details: {},
  related_record_id: null,
  stage_changed_at: "2026-10-01T00:00:00Z",
  ...patch,
});
describe("Final-phase rules", () => {
  it("missing consent is Unknown even with contact info", () =>
    expect(
      validateImport([{ name: "A", email: "a@example.com", phone: "123", company: "" }], [])[0]
        ?.consent,
    ).toBe("Unknown"));
  it("phone/email duplicates require review", () =>
    expect(
      validateImport(
        [{ name: "A", email: "A@example.com", phone: "", company: "" }],
        [row({ details: { email: "a@example.com" } })],
      )[0]?.duplicate,
    ).toBe(true));
  it("duplicate rows in one batch are flagged", () =>
    expect(
      validateImport(
        [
          { name: "A", email: "a@example.com", phone: "", company: "" },
          { name: "B", email: "a@example.com", phone: "", company: "" },
        ],
        [],
      )[1]?.duplicate,
    ).toBe(true));
  it("missing contacts are invalid", () =>
    expect(
      validateImport([{ name: "A", email: "", phone: "", company: "" }], [])[0]?.issues,
    ).toContain("Missing contact information"));
  it("unknown outcome never retries even after review", () =>
    expect(canRetry("Unknown", true)).toBe(false));
  it("failed action requires reconciliation", () => {
    expect(canRetry("Failed", false)).toBe(false);
    expect(canRetry("Failed", true)).toBe(true);
  });
  it("Won does not imply collected revenue", () => {
    const metrics = buildMetrics([row({ module: "pipeline", status: "Won", amount: 100 })]);
    expect(metrics.find((m) => m.name === "Collected")?.value).toBe(
      "Insufficient data to calculate this metric.",
    );
    expect(metrics.find((m) => m.name === "Booked")?.value).toBe(100);
  });
  it("mixed currencies are not summed as one amount", () =>
    expect(
      buildMetrics([
        row({
          module: "orders",
          amount: 100,
          details: { currency: "INR", verified_payment_status: "Paid" },
        }),
        row({
          module: "orders",
          amount: 10,
          details: { currency: "USD", verified_payment_status: "Paid" },
        }),
      ]).find((m) => m.name === "Collected")?.value,
    ).toBe("Insufficient data to calculate this metric."));
  it("financial impact cannot invent cost return", () =>
    expect(buildMetrics([]).find((m) => m.name === "Cost-based return")?.value).toBe(
      "Insufficient data to calculate this metric.",
    ));
  it("filters restrict supporting records", () =>
    expect(
      reportRows([row({ source: "Email" }), row({ source: "Website" })], {
        ...defaultReportFilter,
        source: "Email",
      }),
    ).toHaveLength(1));
  it("all 14 requested integrations exist", () => expect(integrationCatalog).toHaveLength(14));
  it("published custom stages extend validation", () => {
    const stages = configuredStages({ stages: ["New", "Discovery", "Won", "Lost"] });
    expect(() => validateTransition("pipeline", "New", "Discovery", {}, stages)).not.toThrow();
  });
  it("unassigned enquiries surface ownership risk", () =>
    expect(
      detectRisks([row({ module: "leads" })], Date.parse("2026-10-26")).some(
        (r) => r.issue === "Enquiry without an owner",
      ),
    ).toBe(true));
  it("opt-out dormant customers are not eligible", () =>
    expect(
      detectRisks(
        [row({ details: { contact_permission: "Opted out" } })],
        Date.parse("2027-10-26"),
      ).some((r) => r.issue === "Eligible dormant customer"),
    ).toBe(false));
});
