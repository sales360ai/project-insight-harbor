import type { CommandRecord } from "./command-model";
import { detailsOf, text } from "./sales-model";
export const engagementModules = [
  "inbox",
  "campaigns",
  "templates",
  "calls",
  "support",
  "retention",
  "ai",
  "knowledge",
] as const;
export type EngagementModule = (typeof engagementModules)[number];
export const channels = ["Website chat", "WhatsApp", "Email", "SMS replies"] as const;
export const campaignSteps = [
  "Select purpose",
  "Select eligible customers",
  "Prepare content",
  "Preview",
  "Obtain approval",
  "Send / Schedule",
  "Monitor",
];
export const knowledgeSteps = ["Submit", "Process", "Review", "Approve", "Publish", "Test"];
export const segments = [
  "Interested in a selected service",
  "Qualified-and-awaiting-action",
  "Customers at a pipeline stage",
  "Customers from a source",
  "Previous purchasers eligible for follow-up",
  "Dormant customers eligible for reactivation",
];
export const knowledgeCategories = [
  "Company info",
  "Products/services",
  "FAQs",
  "Brochures",
  "Approved pricing/quotation guidance",
  "Policies",
  "Sales guidance",
  "Objection-handling info",
  "Support info",
  "Approved offers/conditions",
];
export const engagementStatuses: Record<string, string[]> = {
  inbox: ["Open", "Human attention", "Resolved", "Closed"],
  campaigns: ["Draft", "Awaiting approval", "Approved", "Paused", "Cancelled"],
  templates: ["Draft", "Awaiting approval", "Approved", "Active", "Archived"],
  calls: ["New", "Recorded", "Cancelled"],
  support: [
    "New",
    "Assigned",
    "Awaiting Customer",
    "Awaiting Internal Action",
    "Resolved",
    "Closed",
  ],
  retention: ["New", "Draft", "Awaiting approval", "Approved", "Paused", "Removed", "Completed"],
  ai: ["Draft", "Awaiting approval", "Approved", "Active", "Paused"],
  knowledge: ["Submitted", "Draft", "Awaiting approval", "Approved", "Published", "Retired"],
};
export type EngagementField = [string, string, string?];
export const engagementFields: Record<string, EngagementField[]> = {
  inbox: [
    ["channel", "Channel", "channel"],
    ["draft", "Customer reply draft", "textarea"],
    ["human_attention", "Human attention required", "checkbox"],
  ],
  campaigns: [
    ["purpose", "Purpose"],
    ["channel", "Channel", "channel"],
    ["segment", "Customer segment", "segment"],
    ["service", "Selected product/service"],
    ["pipeline_stage", "Pipeline stage"],
    ["customer_source", "Customer source"],
    ["content", "Message / template content", "textarea"],
    ["scheduled_at", "Scheduled date & time", "datetime-local"],
    ["timezone", "Timezone"],
    ["reason", "Reason", "textarea"],
  ],
  templates: [
    ["channel", "Channel", "channel"],
    ["purpose", "Purpose"],
    ["sales_stage", "Relevant sales stage"],
    ["language", "Language"],
    ["content", "Template content", "textarea"],
    ["personalization_fields", "Personalization fields (comma separated)"],
  ],
  calls: [
    ["direction", "Direction"],
    ["receiving_number", "Receiving number"],
    ["voice_agent", "Voice agent reference"],
    ["outcome", "Outcome", "textarea"],
    ["recommended_followup", "Recommended follow-up", "textarea"],
    ["calling_controls", "Proposed calling controls for review", "textarea"],
  ],
  support: [
    ["source_channel", "Source channel", "channel"],
    ["issue_category", "Issue category"],
    ["description", "Description", "textarea"],
    ["priority", "Priority", "priority"],
    ["resolution", "Resolution", "textarea"],
    ["commercial_commitment", "Refund / commercial commitment requires approval", "checkbox"],
  ],
  retention: [
    ["channel", "Channel", "channel"],
    ["previous_purchase", "Previous purchase/enquiry reference"],
    ["reason", "Retention / reactivation reason", "textarea"],
    ["service", "Relevant product/service"],
    ["suggested_action", "Suggested action", "textarea"],
    ["next_action_date", "Next action date", "datetime-local"],
    ["content", "Follow-up draft", "textarea"],
    ["outcome", "Resulting outcome", "textarea"],
  ],
  ai: [
    ["purpose", "Purpose", "textarea"],
    ["data_access", "Permitted data access", "textarea"],
    ["approved_sources", "Approved knowledge references"],
    ["business_rules", "Business rules", "textarea"],
    ["instructions", "Instructions", "textarea"],
    ["expected_outputs", "Expected outputs", "textarea"],
    ["autonomous_actions", "Autonomous actions", "textarea"],
    ["approval_actions", "Actions requiring approval", "textarea"],
    ["handoff_conditions", "Human-handoff conditions", "textarea"],
    ["test_reviewed", "Human-reviewed test output accepted", "checkbox"],
  ],
  knowledge: [
    ["category", "Category", "category"],
    ["service", "Relevant product/service"],
    ["source", "Source"],
    ["content", "Submitted / corrected content", "textarea"],
    ["private_customer_data", "Contains private customer information", "checkbox"],
    [
      "explicit_private_publish",
      "Explicitly request private-content publication review",
      "checkbox",
    ],
    ["review_date", "Expiry / review date", "date"],
  ],
};
export const knowledgeSources = ["Manual entry", "Pasted text", "Website", "Landing page", "Document", "Image", "Catalogue"] as const;
export const knowledgeTargets = ["Meera", "Internal Sales Advisor", "Riya", "Follow-up Agent"] as const;
export const blockedEvidence = [
  "messages",
  "provider_status",
  "provider_approval",
  "provider_reference",
  "provider_delivery_results",
  "sending_progress",
  "recording_path",
  "transcript",
  "start_time",
  "end_time",
  "duration",
  "end_reason",
  "readiness_confirmed",
  "test_results",
  "recent_actions",
  "extracted_content",
  "processing_status",
  "storage_verified",
  "versions",
  "current_version",
];
export function personalize(content: string, values: Record<string, string>) {
  const missing = new Set<string>();
  const preview = content.replace(/\{\{\s*([\w]+)\s*\}\}/g, (_, key: string) => {
    const value = values[key]?.trim();
    if (!value) {
      missing.add(key);
      return `⟦Missing: ${key}⟧`;
    }
    return value;
  });
  return { preview, missing: [...missing] };
}
export function templateCanActivate(channel: string, business: string, provider: string) {
  return business === "Approved" && (channel !== "WhatsApp" || provider === "Approved");
}
export function eligibility(
  customer: CommandRecord,
  records: CommandRecord[],
  channel: string,
  now = Date.now(),
  prePurchase = false,
  rules: {frequencyHours?:number;maxContacts?:number} = {},
) {
  const d = detailsOf(customer);
  const reasons: string[] = [];
  const permission = text(d["contact_permission"], "Unknown");
  const consent = Array.isArray(d["consent_channels"]) ? d["consent_channels"] : [];
  if (["Opted out", "Rejected"].includes(permission))
    reasons.push(
      permission === "Opted out" ? "Customer has opted out of this channel." : "Contact rejected",
    );
  if (!consent.includes(channel)) reasons.push("No explicit consent for this channel");
  if (
    d["human_takeover"] === true ||
    records.some(
      (r) =>
        r.module === "inbox" &&
        r.customer_key === customer.customer_key &&
        detailsOf(r)["human_takeover"] === true,
    )
  )
    reasons.push("Human takeover — automation paused");
  const last = Date.parse(text(d["last_contact_sent_at"], ""));
  const hours = Number(rules.frequencyHours ?? d["frequency_hours"] ?? 48);
  if (Number.isFinite(last) && now - last < hours * 3600000)
    reasons.push(`Frequency limit: ${hours} hours`);
  if (rules.maxContacts !== undefined) {
    const confirmed=records.filter(r=>r.module==="inbox"&&r.customer_key===customer.customer_key).flatMap(r=>Array.isArray(detailsOf(r)["messages"])?detailsOf(r)["messages"] as unknown[]:[]).filter(m=>{if(!m||typeof m!=="object")return false;const x=m as Record<string,unknown>;return x["direction"]==="Outbound"&&["Sent","Delivered","Read"].includes(String(x["delivery"]))&&now-Date.parse(String(x["timestamp"]))<86400000;}).length;
    if(confirmed>=rules.maxContacts)reasons.push("Published daily contact-frequency limit reached");
  }
  if (
    prePurchase &&
    records.some(
      (r) =>
        r.module === "orders" &&
        r.customer_key === customer.customer_key &&
        detailsOf(r)["verified_payment_status"] === "Paid",
    )
  )
    reasons.push("Purchase event — pre-purchase follow-up stopped");
  if (
    prePurchase &&
    records.some(
      (r) =>
        r.module === "pipeline" && r.customer_key === customer.customer_key && r.status === "Lost",
    )
  )
    reasons.push("Rejected opportunity — pre-purchase follow-up stopped");
  return { eligible: reasons.length === 0, reasons };
}
export function segmentCustomers(
  records: CommandRecord[],
  segment: string,
  service = "",
  stage = "",
  source = "",
  now = Date.now(),
) {
  return records
    .filter((c) => c.module === "customers")
    .filter((c) => {
      const related = records.filter(
        (r) => r.customer_key === c.customer_key && r.module !== "customers",
      );
      if (segment === segments[0])
        return !service || JSON.stringify(c.details).toLowerCase().includes(service.toLowerCase());
      if (segment === segments[1])
        return related.some((r) => r.module === "leads" && r.status === "Qualified");
      if (segment === segments[2])
        return related.some((r) => r.module === "pipeline" && (!stage || r.status === stage));
      if (segment === segments[3]) return !source || c.source === source;
      if (segment === segments[4])
        return related.some(
          (r) => r.module === "orders" && detailsOf(r)["verified_payment_status"] === "Paid",
        );
      if (segment === segments[5])
        return (
          now -
            Math.max(
              ...[c, ...related].map((r) =>
                Date.parse(text(detailsOf(r)["last_activity"], r.updated_at)),
              ),
            ) >
          30 * 86400000
        );
      return true;
    });
}
export function validateEngagement(
  module: string,
  status: string,
  approval: string,
  d: Record<string, unknown>,
  oldStatus = "",
) {
  if (
    !(engagementStatuses[module] ?? []).includes(status) &&
    !["Awaiting approval", "Approved", "Changes Requested"].includes(status)
  )
    throw new Error("Invalid record status.");
  if (module === "inbox" && !channels.includes(d["channel"] as (typeof channels)[number]))
    throw new Error("Calls belong in the Calls section.");
  if (["Published", "Active"].includes(status) && approval !== "Approved")
    throw new Error("An approved version is required.");
  if (
    module === "templates" &&
    status === "Active" &&
    !templateCanActivate(String(d["channel"]), approval, String(d["provider_approval"]))
  )
    throw new Error("Awaiting provider approval.");
  if (
    module === "knowledge" &&
    status === "Published" &&
    d["private_customer_data"] === true &&
    d["explicit_private_publish"] !== true
  )
    throw new Error("Private customer content requires explicit approved publication.");
  if (
    module === "support" &&
    ["Resolved", "Closed"].includes(status) &&
    String(d["resolution"] ?? "").trim().length < 3
  )
    throw new Error("Record a resolution first.");
  if (
    module === "support" &&
    oldStatus === "Closed" &&
    status === "New" &&
    String(d["decision_reason"] ?? "").trim().length < 3
  )
    throw new Error("Reopening requires an explanation.");
  if (
    ["Cancelled", "Rejected", "Changes Requested", "Closed", "Removed"].includes(status) &&
    String(d["decision_reason"] ?? "").trim().length < 3
  )
    throw new Error("A reason is required.");
}

export const STAFF_CALL_TAB = "Internal Sales Head · Staff";
/** The one agent whose calls are staff-only; matched exactly, never by name. */
export const INTERNAL_SALES_HEAD_AGENT = "agent_0001mad3z25aeapvmenk9xvkv4em";
export const callTabs = ["Customer Support · Meera", "Customer Advisor", STAFF_CALL_TAB, "Other calls"] as const;
export type CallTab = (typeof callTabs)[number];
type CallLike = { source?: string | null; details?: unknown };
/** One home per call, decided only by trusted provider metadata; never by customer name, title or transcript. */
export function callCategory(r: CallLike): CallTab {
  const d = (r.details && typeof r.details === "object" && !Array.isArray(r.details) ? r.details : {}) as Record<string, unknown>;
  if (r.source !== "ElevenLabs" || d["provider"] !== "ElevenLabs") return "Other calls";
  if (d["voice_agent_id"] === INTERNAL_SALES_HEAD_AGENT) return d["voice_agent_role"] === "Internal Staff" ? STAFF_CALL_TAB : "Other calls";
  if (d["voice_agent_role"] === "Customer Support" && d["voice_agent"] === "Meera Customer Support Agent") return "Customer Support · Meera";
  if (d["voice_agent"] === "Sales360 Customer Advisor") return "Customer Advisor";
  return "Other calls";
}
/** A provider-saved staff Test call with a protected recording (same rule as the recording link). */
export function isSavedTestRecording(r: CallLike & { module?: string; environment?: string; is_demo?: boolean; status?: string; reference?: string | null }) {
  const d = (r.details && typeof r.details === "object" && !Array.isArray(r.details) ? r.details : {}) as Record<string, unknown>;
  return r.module === "calls" && r.environment === "Test" && r.is_demo === false && r.source === "ElevenLabs" && r.status === "Recorded" &&
    d["provider"] === "ElevenLabs" && d["provider_event_type"] === "post_call_transcription" && d["recording_available"] === true && /^EL-T-[a-f0-9]{64}$/.test(r.reference ?? "");
}
