import { z } from "zod";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD dates.")
  .refine((v) => {
    const parsed = new Date(`${v}T00:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v;
  }, "Use a valid calendar date.").nullable();
export const viewerRangeSchema = z.object({ from: date, to: date }).strict()
  .refine((v) => !v.from || !v.to || v.from <= v.to, "From must be on or before To.");
export type ViewerRange = z.infer<typeof viewerRangeSchema>;
const metric = z.number().finite().nullable();
export const viewerReportSchema = z.object({
  environment: z.literal("Test"), as_of: z.string().datetime({ offset: true }),
  from: date, to: date,
  metrics: z.object({
    enquiries: metric, unique_leads: metric, qualified_enquiries: metric,
    open_opportunities: metric, overdue_open_tasks: metric, unscheduled_open_tasks: metric,
    pending_approvals: metric, completed_meetings: metric, approved_quotations: metric,
    meeting_to_quote_percent: metric, open_retention_reviews: metric,
    verified_paid_orders: metric, collected_inr: metric,
  }),
});
export type ViewerReport = z.infer<typeof viewerReportSchema>;
export function isAggregateViewer(roles: readonly { role: string }[], sample: boolean) {
  return !sample && roles.some((r) => r.role === "Reporting Viewer") &&
    !roles.some((r) => r.role === "Super Admin");
}
const labels: Record<keyof ViewerReport["metrics"], string> = {
  enquiries: "Enquiries", unique_leads: "Unique leads", qualified_enquiries: "Qualified enquiries",
  open_opportunities: "Open opportunities", overdue_open_tasks: "Overdue open tasks",
  unscheduled_open_tasks: "Unscheduled open tasks", pending_approvals: "Pending approvals",
  completed_meetings: "Completed meetings", approved_quotations: "Approved quotations",
  meeting_to_quote_percent: "Meeting to quotation conversion", open_retention_reviews: "Open retention reviews",
  verified_paid_orders: "Verified paid orders", collected_inr: "Collected INR",
};
export function aggregateDisplayRows(report: ViewerReport) {
  return (Object.keys(labels) as (keyof typeof labels)[]).map((key) => {
    const value = report.metrics[key];
    return {
      Metric: labels[key],
      Value: value === null ? "Unavailable" : key === "meeting_to_quote_percent"
        ? `${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}%`
        : key === "collected_inr"
          ? `INR ${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          : value.toLocaleString("en-IN"),
      From: report.from ?? "All dates", To: report.to ?? "Latest",
      Environment: report.environment, "As of": report.as_of,
      Basis: "IST inclusive, record creation dates",
    };
  });
}