import { describe, expect, it } from "vitest";
import type { CommandRecord } from "@/lib/command-model";
import { buildMetrics, meetingToQuote, salesHeadSummary, summaryPopulation, isProviderPaid } from "@/lib/admin-model";
const now = new Date("2026-11-16T12:00:00Z");
let n = 0;
const rec = (p: Partial<CommandRecord>): CommandRecord =>
  ({ id: `id${++n}`, reference: `R-${n}`, module: "tasks", title: "t", customer_key: "c1", company: null, owner_name: "Asha", assigned_to: null, team: "Sales", source: "Website", status: "Pending", approval_state: "Not required", execution_state: "Not started", delivery_state: "", amount: 0, next_action: null, due_at: null, is_ai: false, is_demo: false, environment: "Test", created_at: "2026-11-01T00:00:00Z", updated_at: "2026-11-01T00:00:00Z", details: {}, related_record_id: null, stage_changed_at: "2026-11-15T00:00:00Z", ...p }) as CommandRecord;
const metric = (rs: CommandRecord[], name: string) => buildMetrics(rs).find((m) => m.name === name)!.value;

describe("Sales Head Summary", () => {
  it("keeps staff Test and sample populations separate", () => {
    const rs = [rec({ is_demo: false }), rec({ is_demo: true }), rec({ environment: "Live" })];
    expect(summaryPopulation(rs, false)).toEqual([rs[0]]);
    expect(summaryPopulation(rs, true)).toEqual([rs[1]]);
  });
  it("counts open opps, overdue and unscheduled tasks separately", () => {
    const s = salesHeadSummary([
      rec({ module: "pipeline", status: "Won" }), rec({ module: "pipeline", status: "Lost" }), rec({ module: "pipeline", status: "Proposal" }),
      rec({ due_at: "2026-11-10T00:00:00Z" }), rec({ due_at: "2026-11-10T00:00:00Z", status: "Completed" }),
      rec({ due_at: "2026-11-20T00:00:00Z" }), rec({ due_at: null }), rec({ due_at: null, status: "Cancelled" }),
    ], 14, now);
    expect([s.openOpportunities, s.overdueTasks, s.unscheduledTasks]).toEqual([1, 1, 1]);
    expect(s.asOf).toContain("IST");
  });
  it("counts duplicate pending approvals once per related record", () => {
    const s = salesHeadSummary([
      rec({ module: "approvals", status: "Awaiting approval", related_record_id: "q1" }),
      rec({ module: "approvals", status: "Awaiting approval", related_record_id: "q1" }),
      rec({ module: "approvals", status: "Awaiting approval" }),
      rec({ module: "approvals", status: "Awaiting approval", approval_state: "Approved" }),
    ], 14, now);
    expect(s.awaitingApproval).toBe(2);
  });
  it("prioritises and caps actions at six", () => {
    const rs = [
      rec({ module: "pipeline", status: "Proposal", stage_changed_at: "2026-10-01T00:00:00Z", owner_name: "Unassigned" }),
      ...Array.from({ length: 7 }, () => rec({ due_at: "2026-11-10T00:00:00Z" })),
    ];
    const s = salesHeadSummary(rs, 14, now);
    expect(s.actions).toHaveLength(6);
    expect(s.actions.every((a) => a.reason === "Overdue task")).toBe(true);
    expect(salesHeadSummary([rs[0]!], 14, now).actions[0]).toMatchObject({ owner: "Unassigned", reason: "Stalled over 14 days" });
  });
});
describe("Meeting → quotation", () => {
  const meet = (p: Partial<CommandRecord>) => rec({ module: "appointments", status: "Completed", related_record_id: "o1", details: { outcome_reason: "Good" }, ...p });
  const quote = (p: Partial<CommandRecord>) => rec({ module: "quotations", status: "Sent", related_record_id: "o1", ...p });
  it("requires same opportunity and customer and live quote", () => {
    expect(meetingToQuote([meet({}), quote({})])).toBe("100.0%");
    expect(meetingToQuote([meet({}), quote({ related_record_id: "o2" })])).toBe("0.0%");
    expect(meetingToQuote([meet({}), quote({ status: "Superseded" })])).toBe("0.0%");
  });
  it("excludes no-shows and unlinked meetings as unavailable", () => {
    expect(meetingToQuote([meet({ status: "No-show" }), quote({})])).toMatch(/Insufficient/);
    expect(meetingToQuote([meet({ related_record_id: null }), quote({})])).toMatch(/Insufficient/);
  });
});
describe("Collected evidence", () => {
  const paid = { verified_payment_status: "Paid", provider_confirmed: true, transaction_reference: "T1" };
  it("excludes simulated and unconfirmed payments", () => {
    const real = rec({ module: "orders", amount: 100, details: paid });
    const sim = rec({ module: "orders", amount: 50, details: { ...paid, payment_simulated: true } });
    const noRef = rec({ module: "orders", amount: 50, details: { ...paid, transaction_reference: "" } });
    expect([isProviderPaid(real), isProviderPaid(sim), isProviderPaid(noRef)]).toEqual([true, false, false]);
    expect(metric([real, sim, noRef], "Collected")).toBe(100);
    expect(metric([sim], "Collected")).toMatch(/Insufficient/);
    const fixture = rec({ module: "orders", amount: 70, details: { ...paid, simulated_payment_status: "Paid" } });
    expect(isProviderPaid(fixture)).toBe(false);
    expect(metric([real, fixture], "Collected")).toBe(100);
    expect(metric([real, sim, noRef], "Repeat purchasers")).toBe(0);
  });
});
