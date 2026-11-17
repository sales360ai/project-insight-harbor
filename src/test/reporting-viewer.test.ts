import { describe, expect, it } from "vitest";
import { aggregateDisplayRows, isAggregateViewer, viewerRangeSchema, viewerReportSchema } from "@/lib/reporting-viewer-model";

describe("Reporting Viewer Test aggregates", () => {
  it("uses aggregate mode only for signed-in non-admin viewer populations", () => {
    expect(isAggregateViewer([{ role: "Reporting Viewer" }], false)).toBe(true);
    expect(isAggregateViewer([{ role: "Reporting Viewer" }, { role: "Super Admin" }], false)).toBe(false);
    expect(isAggregateViewer([{ role: "Reporting Viewer" }], true)).toBe(false);
    expect(isAggregateViewer([{ role: "Sales/Operations User" }], false)).toBe(false);
  });
  it("accepts nullable inclusive dates and rejects invalid or reversed ranges", () => {
    expect(viewerRangeSchema.parse({ from: null, to: null })).toEqual({ from: null, to: null });
    expect(viewerRangeSchema.safeParse({ from: "2026-11-17", to: "2026-11-17" }).success).toBe(true);
    for (const from of ["2026-02-30", "2026-13-01", "17-11-2026", "2026-1-01"])
      expect(viewerRangeSchema.safeParse({ from, to: null }).success).toBe(false);
    expect(viewerRangeSchema.safeParse({ from: "2026-11-18", to: "2026-11-17" }).success).toBe(false);
    expect(viewerRangeSchema.safeParse({ from: null, to: null, actor: "x" }).success).toBe(false);
  });
  it("preserves null versus zero and uses canonical percent and plain INR export values", () => {
    const report = viewerReportSchema.parse({
      environment: "Test", as_of: "2026-11-17T05:03:00Z", from: "2026-11-01", to: "2026-11-17",
      metrics: { enquiries: 0, unique_leads: null, qualified_enquiries: 2, open_opportunities: 3,
        overdue_open_tasks: 4, unscheduled_open_tasks: 5, pending_approvals: 6, completed_meetings: 7,
        approved_quotations: 8, meeting_to_quote_percent: 25.5, open_retention_reviews: 9,
        verified_paid_orders: 10, collected_inr: 123456.5 },
    });
    const rows = aggregateDisplayRows(report);
    expect(rows).toHaveLength(13);
    expect(rows[0]?.Value).toBe("0");
    expect(rows[1]?.Value).toBe("Unavailable");
    expect(rows.find((r) => r.Metric === "Meeting to quotation conversion")?.Value).toBe("25.5%");
    expect(rows.find((r) => r.Metric === "Collected INR")?.Value).toBe("INR 1,23,456.50");
    expect(rows.every((r) => r.Environment === "Test" && r.From === "2026-11-01" && r.To === "2026-11-17")).toBe(true);
    expect(viewerReportSchema.safeParse({ ...report, environment: "Live" }).success).toBe(false);
    expect(viewerReportSchema.safeParse({ ...report, metrics: { enquiries: 0 } }).success).toBe(false);
  });
});