import type { CommandRecord } from "./command-model";
import { detailsOf, pipelineStages } from "./sales-model";
export const adminModules = [
  "revenue",
  "reports",
  "integrations",
  "settings",
  "sales-rules",
  "import",
  "health",
  "audit",
] as const;
export const integrationCatalog = [
  ["woocommerce", "WordPress / WooCommerce", "Catalogue, orders and verified payments"],
  ["forms", "Website forms", "Enquiry intake and field mapping"],
  ["chat", "Website chat", "Customer conversations"],
  ["whatsapp", "Meta WhatsApp", "Approved business messaging"],
  ["sms", "SMS gateway", "SMS delivery and supported replies"],
  ["smtp", "Client SMTP", "Outgoing business email"],
  ["email", "Email receiving", "Inbound mailbox conversations"],
  ["rumik", "Rumik AI", "Authorized individual voice calls"],
  ["openai", "OpenAI", "Permission-scoped AI assistance"],
  ["supabase", "Supabase", "Staff authentication and application records"],
  ["n8n", "n8n", "Approved workflow automation"],
  ["calendar", "Selected calendar", "Availability and verified bookings"],
  ["payments", "WooCommerce payment gateway", "Verified payment and refund evidence"],
  ["crm", "External CRM", "Optional controlled record exchange"],
] as const;
export const reportCategories = [
  "Lead generation",
  "Sales responsiveness",
  "Sales conversion",
  "Pipeline",
  "Revenue",
  "Retention",
  "AI effectiveness",
  "Automation reliability",
  "Financial impact",
] as const;
export type ReportFilter = {
  from: string;
  to: string;
  source: string;
  product: string;
  person: string;
  stage: string;
  segment: string;
};
export const defaultReportFilter: ReportFilter = {
  from: "",
  to: "",
  source: "All",
  product: "All",
  person: "All",
  stage: "All",
  segment: "All",
};
export function reportRows(records: CommandRecord[], f: ReportFilter) {
  return records.filter((r) => {
    const d = detailsOf(r);
    return (
      (!f.from || r.created_at >= f.from) &&
      (!f.to || r.created_at <= f.to + "T23:59:59.999Z") &&
      (f.source === "All" || r.source === f.source) &&
      (f.person === "All" || r.owner_name === f.person) &&
      (f.stage === "All" || r.status === f.stage) &&
      (f.product === "All" ||
        String(d["product_interest"] ?? d["product_service"] ?? d["interests"] ?? r.title).includes(
          f.product,
        )) &&
      (f.segment === "All" ||
        (f.segment === "Previous purchasers" &&
          records.some(
            (o) =>
              o.module === "orders" &&
              o.customer_key === r.customer_key &&
              isProviderPaid(o),
          )) ||
        (f.segment === "Qualified leads" &&
          records.some(
            (o) =>
              o.module === "leads" && o.customer_key === r.customer_key && o.status === "Qualified",
          )))
    );
  });
}
const insufficient = "Insufficient data to calculate this metric.";
const simulatedKeys = ["simulated", "is_simulated", "payment_simulated", "simulated_payment"];
/** Provider-confirmed Paid evidence only; any simulated flag disqualifies the row. */
export function isProviderPaid(r: CommandRecord) {
  const d = detailsOf(r);
  return (
    r.module === "orders" &&
    d["verified_payment_status"] === "Paid" &&
    d["provider_confirmed"] === true &&
    String(d["transaction_reference"] ?? d["payment_reference"] ?? "").trim().length > 0 &&
    (d["simulated_payment_status"] === undefined || d["simulated_payment_status"] === null) &&
    !simulatedKeys.some((k) => d[k] === true || d[k] === "true")
  );
}
const deadQuote = ["Cancelled", "Rejected", "Superseded", "Expired"];
const opportunityOf = (r: CommandRecord) =>
  String(r.related_record_id ?? detailsOf(r)["opportunity_id"] ?? "") || null;
/** Completed meetings with outcome whose opportunity+customer has a live quotation. */
export function meetingToQuote(records: CommandRecord[]): string {
  const meetings = records.filter(
    (r) =>
      r.module === "appointments" &&
      r.status === "Completed" &&
      String(detailsOf(r)["outcome_reason"] ?? detailsOf(r)["outcome"] ?? "").trim() &&
      opportunityOf(r) &&
      r.customer_key,
  );
  if (!meetings.length) return insufficient;
  const quotes = records.filter((r) => r.module === "quotations" && !deadQuote.includes(r.status));
  const hit = meetings.filter((m) =>
    quotes.some((q) => opportunityOf(q) === opportunityOf(m) && q.customer_key === m.customer_key),
  ).length;
  return `${((hit / meetings.length) * 100).toFixed(1)}%`;
}
export type SummaryAction = {
  reason: string;
  reference: string;
  owner: string;
  module: string;
  rank: number;
  at: number;
};
export type SalesHeadSummary = {
  openOpportunities: number;
  overdueTasks: number;
  awaitingApproval: number;
  unscheduledTasks: number;
  actions: SummaryAction[];
  asOf: string;
};
/** Population for the summary: staff sees Test non-demo, sample sees Test demo. */
export function summaryPopulation(records: CommandRecord[], sample: boolean) {
  return records.filter((r) => r.environment === "Test" && r.is_demo === sample);
}
export function salesHeadSummary(
  records: CommandRecord[],
  stalledDays = 14,
  asOf: Date = new Date(),
): SalesHeadSummary {
  const now = asOf.getTime();
  const due = (r: CommandRecord) => (r.due_at ? new Date(r.due_at).getTime() : NaN);
  const openTask = (r: CommandRecord) =>
    r.module === "tasks" && !["Completed", "Cancelled"].includes(r.status);
  const overdue = records.filter((r) => openTask(r) && !Number.isNaN(due(r)) && due(r) < now);
  const unscheduled = records.filter((r) => openTask(r) && !r.due_at);
  const opps = records.filter((r) => r.module === "pipeline" && !["Won", "Lost"].includes(r.status));
  const pending = records.filter(
    (r) =>
      r.module === "approvals" &&
      r.status === "Awaiting approval" &&
      !["Approved", "Rejected"].includes(r.approval_state),
  );
  const seen = new Set<string>();
  const approvals = pending
    .slice()
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.reference.localeCompare(b.reference))
    .filter((r) => {
      const k = r.related_record_id ? `rel:${r.related_record_id}` : `req:${r.id}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  const stalledMs = stalledDays * 86400000;
  const row = (r: CommandRecord, reason: string, rank: number, at: number): SummaryAction => ({
    reason,
    reference: r.reference,
    owner: r.owner_name?.trim() && r.owner_name !== "Unassigned" ? r.owner_name : "Unassigned",
    module: r.module,
    rank,
    at,
  });
  const actions: SummaryAction[] = [
    ...overdue.map((r) => row(r, "Overdue task", 0, due(r))),
    ...approvals.map((r) => row(r, "Awaiting approval", 1, new Date(r.created_at).getTime())),
    ...opps.flatMap((r) => {
      if (!Number.isNaN(due(r)) && due(r) < now) return [row(r, "Next action overdue", 2, due(r))];
      const changed = new Date(r.stage_changed_at).getTime();
      return now - changed > stalledMs ? [row(r, `Stalled over ${stalledDays} days`, 3, changed)] : [];
    }),
  ]
    .sort((a, b) => a.rank - b.rank || a.at - b.at || a.reference.localeCompare(b.reference))
    .slice(0, 6);
  return {
    openOpportunities: opps.length,
    overdueTasks: overdue.length,
    awaitingApproval: approvals.length,
    unscheduledTasks: unscheduled.length,
    actions,
    asOf: asOf.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) + " IST",
  };
}
export type Metric = {
  name: string;
  meaning: string;
  calculation: string;
  source: string;
  owner: string;
  limitations: string;
  value: string | number;
  category: string;
};
export function buildMetrics(records: CommandRecord[], stalledDays = 14): Metric[] {
  const by = (m: string) => records.filter((r) => r.module === m);
  const leads = by("leads"),
    opps = by("pipeline"),
    orders = by("orders"),
    tasks = by("tasks"),
    appts = by("appointments"),
    quotes = by("quotations");
  const paid = orders.filter(isProviderPaid);
  const knownCurrency = (rs: CommandRecord[]) =>
    new Set(rs.map((r) => String(detailsOf(r)["currency"] ?? "INR"))).size <= 1;
  const total = (rs: CommandRecord[]) =>
    rs.length && knownCurrency(rs) ? rs.reduce((s, r) => s + r.amount, 0) : insufficient;
  const ratio = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : insufficient);
  const conversion = (a: CommandRecord[], b: CommandRecord[]) =>
    ratio(
      new Set(
        a
          .filter((r) => b.some((s) => s.customer_key && s.customer_key === r.customer_key))
          .map((r) => r.customer_key),
      ).size,
      new Set(a.map((r) => r.customer_key).filter(Boolean)).size,
    );
  const metric = (
    category: string,
    name: string,
    value: string | number,
    calculation: string,
    source: string,
    limitations = "Record-linked observation; no causal attribution.",
  ): Metric => ({
    category,
    name,
    value,
    meaning: name,
    calculation,
    source,
    owner:
      category === "Revenue" || category === "Financial impact" ? "Finance" : "Sales Operations",
    limitations,
  });
  return [
    metric("Lead generation", "Enquiries", leads.length, "Count enquiry records", "Enquiries"),
    metric(
      "Lead generation",
      "Unique leads",
      new Set(leads.map((r) => r.customer_key).filter(Boolean)).size,
      "Distinct linked customer identities",
      "Enquiries / Customers",
      "Unlinked enquiries excluded; duplicates require review.",
    ),
    metric(
      "Lead generation",
      "Qualified-lead rate",
      ratio(leads.filter((r) => r.status === "Qualified").length, leads.length),
      "Qualified enquiries / all enquiries × 100",
      "Enquiries",
    ),
    metric(
      "Lead generation",
      "Sources",
      new Set(leads.map((r) => r.source)).size,
      "Distinct original source labels",
      "Enquiries",
    ),
    metric(
      "Sales responsiveness",
      "Uncontacted leads",
      leads.filter((r) => !detailsOf(r)["last_contact"]).length,
      "Enquiries without recorded last contact",
      "Enquiries",
      "Missing contact evidence is not proof that no contact occurred.",
    ),
    metric(
      "Sales responsiveness",
      "Response time",
      insufficient,
      "First outbound provider-confirmed timestamp − inbound timestamp",
      "Provider message events",
      "Requires confirmed chronological provider events.",
    ),
    metric(
      "Sales responsiveness",
      "Overdue follow-ups",
      tasks.filter(
        (r) =>
          r.due_at &&
          new Date(r.due_at).getTime() < Date.now() &&
          !["Completed", "Cancelled"].includes(r.status),
      ).length,
      "Open tasks past due time",
      "Tasks",
    ),
    metric(
      "Sales conversion",
      "Enquiry → meeting",
      conversion(
        leads,
        appts.filter((r) => ["Completed", "Confirmed"].includes(r.status)),
      ),
      "Distinct enquiry customers with confirmed/completed meeting / enquiry customers",
      "Enquiries / Appointments",
      "Same-period customer linkage, not a controlled cohort or causal measure.",
    ),
    metric(
      "Sales conversion",
      "Meeting → quotation",
      meetingToQuote([...appts, ...quotes]),
      "Completed meetings with outcome that have a live quotation on the same opportunity and customer / completed meetings with outcome",
      "Appointments / Quotations",
      "Cancelled, rejected, superseded and expired quotations excluded; meetings without linked opportunity evidence are not counted.",
    ),
    metric(
      "Sales conversion",
      "Quotation → win",
      conversion(
        quotes,
        opps.filter((r) => r.status === "Won"),
      ),
      "Quotation customers with won opportunity / quotation customers",
      "Quotations / Pipeline",
    ),
    metric(
      "Pipeline",
      "Open opportunities",
      opps.filter((r) => !["Won", "Lost"].includes(r.status)).length,
      "Count nonterminal opportunities",
      "Pipeline",
    ),
    metric(
      "Pipeline",
      "Pipeline value",
      total(opps.filter((r) => !["Won", "Lost"].includes(r.status))),
      "Sum known open opportunity values within one currency",
      "Pipeline",
      "Not guaranteed revenue; mixed currencies require conversion evidence.",
    ),
    metric(
      "Pipeline",
      "Stalled opportunities",
      opps.filter(
        (r) =>
          !["Won", "Lost"].includes(r.status) &&
          Date.now() - new Date(r.stage_changed_at).getTime() > stalledDays * 86400000,
      ).length,
      `Open opportunities beyond ${stalledDays} days in stage`,
      "Pipeline",
    ),
    metric(
      "Pipeline",
      "Average ageing (days)",
      opps.length
        ? Math.round(
            opps.reduce(
              (s, r) => s + (Date.now() - new Date(r.stage_changed_at).getTime()) / 86400000,
              0,
            ) / opps.length,
          )
        : insufficient,
      "Mean days since recorded stage change",
      "Pipeline",
    ),
    metric(
      "Revenue",
      "Booked",
      total(opps.filter((r) => r.status === "Won")),
      "Sum won opportunity value",
      "Pipeline",
      "Booked is not paid; currency must be consistent.",
    ),
    metric(
      "Revenue",
      "Collected",
      total(paid),
      "Sum orders with Paid status, provider_confirmed and a recorded payment reference",
      "WooCommerce / payment gateway",
      "Simulated payment flags are excluded; missing payment evidence is unavailable, not zero. Synthetic Test rows are not real receipts; amounts are gross order amounts.",
    ),
    metric(
      "Revenue",
      "Refunds",
      orders.some((r) => typeof detailsOf(r)["refund_amount"] === "number")
        ? orders.reduce((s, r) => s + Number(detailsOf(r)["refund_amount"] ?? 0), 0)
        : insufficient,
      "Sum provider-confirmed refund amounts",
      "WooCommerce / payment gateway",
    ),
    metric(
      "Revenue",
      "Average deal value",
      paid.length && knownCurrency(paid)
        ? paid.reduce((s, r) => s + r.amount, 0) / paid.length
        : insufficient,
      "Provider-confirmed paid order amount / provider-confirmed paid orders",
      "WooCommerce",
      "Simulated payments excluded; mixed currencies are unavailable.",
    ),
    metric(
      "Retention",
      "Repeat purchasers",
      Array.from(new Set(paid.map((r) => r.customer_key).filter(Boolean))).filter(
        (k) => paid.filter((r) => r.customer_key === k).length > 1,
      ).length,
      "Customers with more than one provider-confirmed paid order (simulated excluded)",
      "WooCommerce / Customers",
    ),
    metric(
      "Retention",
      "Reactivation",
      by("retention").filter((r) => r.status === "Completed" && detailsOf(r)["outcome"]).length,
      "Reviewed completed reactivation outcomes",
      "Retention",
    ),
    metric(
      "Retention",
      "Referral contribution",
      insufficient,
      "Verified referred orders / orders",
      "Referral attribution evidence",
      "No verified referral attribution available.",
    ),
    metric(
      "AI effectiveness",
      "Recommendation acceptance",
      ratio(
        by("revenue").filter((r) => ["Accepted", "Completed"].includes(r.status)).length,
        by("revenue").length,
      ),
      "Accepted recommendations / all recommendations",
      "Revenue Intelligence",
    ),
    metric(
      "AI effectiveness",
      "Overrides",
      records.filter((r) => detailsOf(r)["override_reason"]).length,
      "Records with explicit override evidence",
      "Reviewed AI actions",
    ),
    metric(
      "AI effectiveness",
      "Escalations",
      by("support").filter((r) => detailsOf(r)["escalated"]).length,
      "Explicit support escalations",
      "Support",
    ),
    metric(
      "AI effectiveness",
      "Reviewed-answer issues",
      insufficient,
      "Count human-reviewed answer issues",
      "AI review evidence",
    ),
    metric(
      "Automation reliability",
      "Successful actions",
      insufficient,
      "Provider-confirmed successful actions",
      "Execution events",
    ),
    metric(
      "Automation reliability",
      "Failures",
      insufficient,
      "Confirmed failed executions",
      "Execution events",
    ),
    metric(
      "Automation reliability",
      "Duplicate prevention",
      insufficient,
      "Audited idempotency blocks",
      "Reconciliation events",
    ),
    metric(
      "Automation reliability",
      "Recovery",
      insufficient,
      "Reconciled and safely recovered failed runs",
      "Execution events",
    ),
    metric(
      "Financial impact",
      "Attribution",
      insufficient,
      "Difference using an explicit comparison method",
      "Controlled comparison evidence",
      "Revenue after a message does not prove causation.",
    ),
    metric(
      "Financial impact",
      "Recovered opportunities",
      insufficient,
      "Reviewed recovery outcome linked to prior flagged risk",
      "Recovery evidence",
    ),
    metric(
      "Financial impact",
      "Cost-based return",
      insufficient,
      "(Attributed benefit − verified cost) / verified cost",
      "Verified provider costs / comparison evidence",
      "No verified cost or causal comparison data available.",
    ),
  ];
}
export type Risk = {
  id: string;
  record: CommandRecord;
  issue: string;
  evidence: string;
  priority: string;
  explanation: string;
  suggested: string;
  age: number;
};
export function detectRisks(
  records: CommandRecord[],
  now = Date.now(),
  stalledDays = 14,
  dormantDays = 90,
): Risk[] {
  const risks: Risk[] = [];
  const add = (
    r: CommandRecord,
    issue: string,
    evidence: string,
    suggested: string,
    priority = "High",
  ) =>
    risks.push({
      id: r.id + "-" + issue,
      record: r,
      issue,
      evidence,
      suggested,
      priority,
      explanation:
        priority === "High"
          ? "Ownership or time-sensitive follow-up gap"
          : "Review age and contact eligibility before acting",
      age: Math.max(0, Math.floor((now - new Date(r.updated_at).getTime()) / 86400000)),
    });
  for (const r of records) {
    const d = detailsOf(r);
    if (r.module === "leads" && r.owner_name === "Unassigned")
      add(r, "Enquiry without an owner", "No owner recorded", "Assign an owner");
    if (r.module === "leads" && !d["last_contact"])
      add(r, "Uncontacted lead", "No last-contact evidence", "Review contact history");
    if (r.module === "inbox" && (d["human_attention"] || r.status === "Unanswered"))
      add(
        r,
        "Unanswered message",
        "Conversation requires human attention",
        "Review conversation and draft reply",
      );
    if (
      r.module === "tasks" &&
      r.due_at &&
      new Date(r.due_at).getTime() < now &&
      !["Completed", "Cancelled"].includes(r.status)
    )
      add(r, "Overdue follow-up", `Due ${r.due_at}`, "Reschedule and record next action");
    if (
      r.module === "pipeline" &&
      !["Won", "Lost"].includes(r.status) &&
      now - new Date(r.stage_changed_at).getTime() > stalledDays * 86400000
    )
      add(
        r,
        "Opportunity stuck in stage",
        `${r.status} since ${r.stage_changed_at}`,
        "Review blockers and next action",
      );
    if (
      r.module === "quotations" &&
      !["Rejected", "Superseded", "Expired"].includes(r.status) &&
      !records.some(
        (t) =>
          t.module === "tasks" &&
          t.customer_key === r.customer_key &&
          !["Completed", "Cancelled"].includes(t.status),
      )
    )
      add(
        r,
        "Quotation without follow-up",
        "No open related follow-up task",
        "Create quotation follow-up",
      );
    if (
      r.module === "appointments" &&
      ["Completed", "No-show"].includes(r.status) &&
      !records.some(
        (t) =>
          t.module === "tasks" &&
          t.customer_key === r.customer_key &&
          !["Completed", "Cancelled"].includes(t.status),
      )
    )
      add(
        r,
        "Missed appointment follow-up",
        "No open follow-up task",
        "Record outcome and create task",
      );
    if (
      r.module === "customers" &&
      now - new Date(r.updated_at).getTime() > dormantDays * 86400000 &&
      d["contact_permission"] === "Allowed" &&
      !d["human_takeover"]
    )
      add(
        r,
        "Eligible dormant customer",
        "Recorded permission; eligibility must be rechecked before outreach",
        "Review consent and prepare follow-up",
        "Medium",
      );
  }
  return risks;
}
export type ImportContact = { name: string; email: string; phone: string; company: string };
export function validateImport(rows: ImportContact[], existing: CommandRecord[]) {
  const seen = new Set<string>();
  return rows.map((r, index) => {
    const issues: string[] = [];
    if (!r.name.trim()) issues.push("Missing name");
    if (!r.phone.trim() && !r.email.trim()) issues.push("Missing contact information");
    if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) issues.push("Invalid email");
    const email = r.email.trim().toLowerCase(),
      phone = r.phone.replace(/\D/g, "");
    const keys = [email && "e:" + email, phone && "p:" + phone].filter(Boolean);
    const duplicate =
      keys.some((k) => seen.has(k)) ||
      existing.some(
        (c) =>
          c.module === "customers" &&
          ((email && String(detailsOf(c)["email"] ?? "").toLowerCase() === email) ||
            (phone && String(detailsOf(c)["phone"] ?? "").replace(/\D/g, "") === phone)),
      );
    keys.forEach((k) => seen.add(k));
    return { row: r, index, issues, duplicate, consent: "Unknown" as const };
  });
}
export function canRetry(outcome: string, reconciled: boolean) {
  return outcome === "Failed" && reconciled;
}
export function configuredStages(payload: unknown) {
  if (
    payload &&
    typeof payload === "object" &&
    "stages" in payload &&
    Array.isArray(payload.stages) &&
    payload.stages.every((s) => typeof s === "string")
  )
    return payload.stages as string[];
  return [...pipelineStages];
}
