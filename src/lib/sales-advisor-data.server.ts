import type { SupabaseClient } from "@supabase/supabase-js";
import { tool } from "ai";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { isProviderPaid } from "./admin-model";
import { moduleNames, type CommandRecord } from "./command-model";
import { viewerRangeSchema, viewerReportSchema } from "./reporting-viewer-model";
import { detailsOf } from "./sales-model";
import { isLiveWhatsApp } from "./whatsapp-inbox-model";
import {
  advisorModules,
  advisorSearchText,
  workspaceDay,
  type AdvisorSource,
} from "./sales-advisor-model";
import { resolveProfileId, publicAccounts } from "./social-connect-model";
import { zernioGet } from "./social-connect.server";

type Options = {
  db: SupabaseClient<Database>;
  userId: string;
  admin: boolean;
  aggregateOnly: boolean;
  signal: AbortSignal;
};

const recordFields =
  "id,module,reference,title,company,owner_name,team,source,status,amount,details,due_at,updated_at,approval_state,execution_state,delivery_state,next_action,customer_key";
const detailFields: Record<string, string[]> = {
  leads: [
    "original_text",
    "requirement",
    "product_interest",
    "budget",
    "contact_permission",
    "summary",
  ],
  customers: ["contact_permission", "industry", "segment", "interests", "summary"],
  tasks: ["task_type", "priority", "requirement", "callback_state", "follow_up_state"],
  appointments: [
    "appointment_type",
    "timezone",
    "location",
    "purpose",
    "calendar_status",
    "outcome",
  ],
  quotations: ["document_type", "currency", "valid_until", "terms", "scope", "version"],
  orders: ["currency", "verified_payment_status", "provider_confirmed", "fulfilment_status"],
  products: ["description", "sku", "currency", "category", "availability"],
  inbox: ["channel", "last_activity"],
  calls: ["direction", "summary", "duration", "provider_status", "recording_available"],
  campaigns: ["channel", "objective", "segment"],
  support: ["issue", "priority", "summary"],
  knowledge: ["content", "summary", "body", "article", "category", "review_date"],
};

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function safeText(value: string, limit: number) {
  return value
    .slice(0, limit)
    .replace(/\b(?:sk|sb_secret|lovc)[_-][\w-]{12,}\b/g, "[redacted]")
    .replace(/\bBearer\s+[\w.+/=-]{12,}/gi, "[redacted]");
}

function pick(value: unknown, keys: string[], limit = 280) {
  const input = asObject(value);
  const output: Record<string, string | number | boolean> = {};
  for (const key of keys) {
    const v = input[key];
    if (typeof v === "string") output[key] = safeText(v, limit);
    if (typeof v === "boolean" || typeof v === "number") output[key] = v;
  }
  return output;
}

const queryTerm = z.string().max(120).nullable();
const openOnly =
  "(Completed,Cancelled,Canceled,Closed,Resolved,Won,Lost,Rejected,Expired,Superseded)";

export function advisorData({ db, userId, admin, aggregateOnly, signal }: Options) {
  const evidence = new Map<string, AdvisorSource>();
  const now = new Date();
  const day = workspaceDay(now);
  const permissions = new Map<string, Promise<boolean>>();
  function canRead(module: string) {
    if (!permissions.has(module)) {
      const permission = Promise.resolve(
        db
          .rpc("command_can", {
            _module: module,
            _action: "view",
          })
          .abortSignal(signal),
      ).then(({ data, error }) => !error && data === true);
      permissions.set(module, permission);
    }
    return permissions.get(module)!;
  }

  function addSource(module: string, reference?: string) {
    evidence.set(`${module}:${reference ?? ""}`, {
      module,
      label: moduleNames[module] ?? (module === "social-media" ? "Social Media" : module),
      ...(reference ? { reference } : {}),
    });
  }

  function viewRecord(
    row: Pick<
      CommandRecord,
      | "module"
      | "reference"
      | "details"
      | "title"
      | "company"
      | "owner_name"
      | "team"
      | "source"
      | "status"
      | "amount"
      | "due_at"
      | "updated_at"
      | "approval_state"
      | "execution_state"
      | "delivery_state"
      | "next_action"
    >,
  ) {
    const { module, reference, details, ...fields } = row;
    addSource(module, reference);
    return {
      module,
      reference,
      ...pick(fields, Object.keys(fields), 220),
      details: pick(
        details,
        detailFields[module] ?? ["summary"],
        module === "knowledge" ? 1100 : 360,
      ),
    };
  }

  const tools = {
    find_records: tool({
      description:
        "Search the staff member's real Command Centre records. Use one area at a time. Quotations also contain proposals. Use a short exact reference, person name or business name rather than a full sentence. Returns a count and up to 12 records. No sample records.",
      inputSchema: z
        .object({
          module: z.enum(advisorModules),
          search: queryTerm,
          owner: queryTerm,
          mine: z.boolean(),
          status: queryTerm,
          document: z.enum(["Quotation", "Proposal"]).nullable(),
          due: z.enum(["today", "overdue", "upcoming"]).nullable(),
          created: viewerRangeSchema,
        })
        .strict(),
      execute: async (input) => {
        if (aggregateOnly || !(await canRead(input.module))) return { state: "access_required" };
        const search = input.search && advisorSearchText(input.search);
        if (input.search && !search) return { state: "invalid_search" };
        let query = db
          .from("command_records")
          .select(recordFields, { count: "exact" })
          .eq("module", input.module)
          .eq("is_demo", false);
        if (search)
          query = query.or(
            `reference.ilike.*${search}*,title.ilike.*${search}*,company.ilike.*${search}*`,
          );
        if (input.owner) query = query.ilike("owner_name", advisorSearchText(input.owner));
        if (input.mine) query = query.eq("assigned_to", userId);
        if (input.status) query = query.ilike("status", advisorSearchText(input.status));
        if (input.document && input.module === "quotations")
          query = query.eq("details->>document_type", input.document);
        if (input.created.from)
          query = query.gte("created_at", `${input.created.from}T00:00:00+05:30`);
        if (input.created.to)
          query = query.lte("created_at", `${input.created.to}T23:59:59.999+05:30`);
        if (input.due) {
          query = query.not("status", "in", openOnly);
          if (input.due === "today") query = query.gte("due_at", day.start).lt("due_at", day.end);
          if (input.due === "overdue") query = query.lt("due_at", now.toISOString());
          if (input.due === "upcoming") query = query.gte("due_at", now.toISOString());
        }
        if (input.module === "knowledge") {
          query = query
            .eq("status", "Published")
            .eq("approval_state", "Approved")
            .or(`details->>review_date.is.null,details->>review_date.gte.${day.date}`)
            .or("details->>private_customer_data.is.null,details->>private_customer_data.eq.false");
        }
        const result = await query
          .order(input.due ? "due_at" : "updated_at", { ascending: Boolean(input.due) })
          .limit(12)
          .abortSignal(signal);
        if (result.error) return { state: "unavailable" };
        addSource(input.module);
        return {
          total: result.count,
          records: result.data.map(viewRecord),
          asOf: now.toISOString(),
        };
      },
    }),
    customer_timeline: tool({
      description:
        "Find the related records for one customer, using an exact customer or enquiry reference returned by find_records. Only areas the signed-in staff member can read. Use contact=true only when they explicitly ask for the matched customer's contact details.",
      inputSchema: z
        .object({
          reference: z.string().regex(/^[\w-]{2,100}$/),
          contact: z.boolean(),
        })
        .strict(),
      execute: async ({ reference, contact }) => {
        if (aggregateOnly) return { state: "access_required" };
        const base = await db
          .from("command_records")
          .select("module,customer_key")
          .eq("reference", reference)
          .eq("is_demo", false)
          .in("module", ["customers", "leads"])
          .abortSignal(signal)
          .maybeSingle();
        if (base.error) return { state: "unavailable" };
        if (!base.data?.customer_key || !(await canRead(base.data.module)))
          return { state: "not_found" };
        const areas = [
          "customers",
          "leads",
          "pipeline",
          "tasks",
          "appointments",
          "quotations",
          "orders",
          "inbox",
          "calls",
          "support",
          "retention",
        ];
        const allowed = (
          await Promise.all(areas.map(async (area) => ((await canRead(area)) ? area : null)))
        ).filter((area): area is string => area !== null);
        const records = await db
          .from("command_records")
          .select(recordFields, { count: "exact" })
          .eq("customer_key", base.data.customer_key)
          .eq("is_demo", false)
          .in("module", allowed)
          .order("updated_at", { ascending: false })
          .limit(15)
          .abortSignal(signal);
        if (records.error) return { state: "unavailable" };
        const permitted = (await canRead("customers"))
          ? await db
              .from("command_records")
              .select(recordFields)
              .eq("module", "customers")
              .eq("customer_key", base.data.customer_key)
              .eq("is_demo", false)
              .abortSignal(signal)
              .maybeSingle()
          : null;
        return {
          total: records.count,
          records: records.data.map(viewRecord),
          customer: permitted?.data ? viewRecord(permitted.data) : null,
          contact:
            contact && permitted?.data ? pick(permitted.data.details, ["phone", "email"]) : null,
        };
      },
    }),
    recent_whatsapp_conversation: tool({
      description:
        "Read the latest actual inbound and outbound WhatsApp messages for one customer. Use this when asked for a latest conversation, what was discussed, or a WhatsApp recap. First resolve the customer or enquiry reference through find_records. The returned messages are ordered oldest to newest.",
      inputSchema: z.object({ reference: z.string().regex(/^[\w-]{2,100}$/) }).strict(),
      execute: async ({ reference }) => {
        if (aggregateOnly || !(await canRead("inbox"))) return { state: "access_required" };
        const base = await db
          .from("command_records")
          .select("module,customer_key")
          .eq("reference", reference)
          .eq("is_demo", false)
          .in("module", ["customers", "leads"])
          .abortSignal(signal)
          .maybeSingle();
        if (base.error) return { state: "unavailable" };
        if (!base.data?.customer_key || !(await canRead(base.data.module)))
          return { state: "not_found" };
        // The service-only inbox lookup receives exclusively inbox IDs visible to the caller.
        const inbox = await db
          .from("command_records")
          .select("*")
          .eq("module", "inbox")
          .eq("customer_key", base.data.customer_key)
          .eq("is_demo", false)
          .eq("details->>channel", "WhatsApp")
          .eq("details->>whatsapp_provider_state", "Live")
          .order("details->>last_activity", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false })
          .limit(40)
          .abortSignal(signal);
        if (inbox.error) return { state: "unavailable" };
        const rows = inbox.data.filter(isLiveWhatsApp);
        const head = rows[0];
        if (!head) return { state: "no_visible_whatsapp_messages" };
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const thread = await supabaseAdmin.rpc("command_whatsapp_inbox_info", {
          _ids: rows.filter((row) => row.environment === head.environment).map((row) => row.id),
        }).abortSignal(signal);
        if (thread.error) return { state: "unavailable" };
        const messages = asObject(thread.data)["messages"];
        if (!Array.isArray(messages) || !messages.length)
          return { state: "no_visible_whatsapp_messages" };
        const recent = messages.flatMap((value) => {
          const message = asObject(value);
          const body = message["text"];
          const timestamp = message["timestamp"];
          const direction = message["direction"];
          const delivery = message["delivery"];
          if (
            typeof body !== "string" || !body.trim() ||
            typeof timestamp !== "string" ||
            (direction !== "Inbound" && direction !== "Outbound") ||
            /rejected|failed|unconfirmed|pending|synthetic/i.test(String(delivery ?? ""))
          ) return [];
          return [{
            timestamp,
            speaker: direction === "Inbound" ? "Customer" : message["author"] === "Riya" ? "Riya" : "Sales360",
            text: safeText(body, 1000),
            ...(typeof delivery === "string" ? { delivery: safeText(delivery, 80) } : {}),
          }];
        }).slice(-16);
        if (!recent.length) return { state: "no_visible_whatsapp_messages" };
        addSource("inbox", head.reference);
        return { channel: "WhatsApp", messages: recent };
      },
    }),
    sales_report: tool({
      description:
        "Read live workspace sales metrics for the stated IST creation dates. Null dates mean all visible dates. Use for totals, pipeline analysis, workload, conversion and verified order collections.",
      inputSchema: viewerRangeSchema,
      execute: async ({ from, to }) => {
        if (!(await canRead("reports"))) return { state: "access_required" };
        addSource("reports");
        if (aggregateOnly) {
          const report = await db
            .rpc("command_reporting_viewer_test", {
              ...(from ? { _from: from } : {}),
              ...(to ? { _to: to } : {}),
            })
            .abortSignal(signal);
          const parsed = viewerReportSchema.safeParse(report.data);
          return parsed.success && !report.error ? parsed.data : { state: "unavailable" };
        }
        const measures = [
          { name: "enquiries", module: "leads" },
          { name: "qualified_enquiries", module: "leads", status: "Qualified" },
          { name: "open_opportunities", module: "pipeline", open: true },
          { name: "won_opportunities", module: "pipeline", status: "Won" },
          { name: "lost_opportunities", module: "pipeline", status: "Lost" },
          { name: "open_followups", module: "tasks", open: true },
          { name: "open_followups_due_today", module: "tasks", open: true, dueToday: true },
          { name: "overdue_open_followups", module: "tasks", open: true, overdue: true },
          { name: "appointments", module: "appointments" },
          { name: "quotations_and_proposals", module: "quotations" },
          {
            name: "pending_approvals",
            module: "approvals",
            statuses: [
              "Pending",
              "Awaiting approval",
              "Awaiting Approval",
              "Awaiting Internal Approval",
            ],
          },
        ];
        const out = await Promise.all(
          measures.map(async (m) => {
            if (!(await canRead(m.module))) return [m.name, null] as const;
            let q = db
              .from("command_records")
              .select("id", { head: true, count: "exact" })
              .eq("module", m.module)
              .eq("is_demo", false);
            if (from) q = q.gte("created_at", `${from}T00:00:00+05:30`);
            if (to) q = q.lte("created_at", `${to}T23:59:59.999+05:30`);
            if (m.status) q = q.eq("status", m.status);
            if (m.statuses) q = q.in("status", m.statuses);
            if (m.open) q = q.not("status", "in", openOnly);
            if (m.dueToday) q = q.gte("due_at", day.start).lt("due_at", day.end);
            if (m.overdue) q = q.lt("due_at", now.toISOString());
            const result = await q.abortSignal(signal);
            return [m.name, result.error ? null : result.count] as const;
          }),
        );
        let verifiedCollections = null;
        if (await canRead("orders")) {
          let q = db
            .from("command_records")
            .select("*", { count: "exact" })
            .eq("module", "orders")
            .eq("is_demo", false)
            .eq("details->>verified_payment_status", "Paid")
            .eq("details->>provider_confirmed", "true");
          if (from) q = q.gte("created_at", `${from}T00:00:00+05:30`);
          if (to) q = q.lte("created_at", `${to}T23:59:59.999+05:30`);
          const result = await q.limit(1000).abortSignal(signal);
          if (!result.error && result.count !== null && result.count === result.data.length) {
            const paid = result.data.filter(isProviderPaid);
            const totals: Record<string, number> = {};
            for (const row of paid) {
              const currency = String(detailsOf(row)["currency"] ?? "INR").toUpperCase();
              if (/^[A-Z]{3}$/.test(currency))
                totals[currency] = (totals[currency] ?? 0) + Number(row.amount);
            }
            verifiedCollections = { confirmedOrders: paid.length, totalsByCurrency: totals };
          }
        }
        return {
          from,
          to,
          asOf: now.toISOString(),
          basis: "Visible non-demo records; dates in Asia/Kolkata",
          metrics: Object.fromEntries(out),
          verifiedCollections,
        };
      },
    }),
    workspace_information: tool({
      description:
        "Read the approved business settings, published sales rules, integration configuration, or staff roster. Reveals only whitelisted fields and no credentials. Staff roster requires admin access; use owner filters in find_records for assignments.",
      inputSchema: z
        .object({ topic: z.enum(["settings", "sales-rules", "integrations", "users", "health"]) })
        .strict(),
      execute: async ({ topic }) => {
        if (aggregateOnly || !(await canRead(topic))) return { state: "access_required" };
        addSource(topic);
        if (topic === "users") {
          if (!admin) return { state: "access_required" };
          const staff = await db
            .from("staff_profiles")
            .select("id,full_name,team,active")
            .order("full_name")
            .limit(30)
            .abortSignal(signal);
          if (staff.error) return { state: "unavailable" };
          if (!staff.data.length) return { staff: [] };
          const roles = await db
            .from("command_user_roles")
            .select("user_id,role,scope")
            .in(
              "user_id",
              staff.data.map(({ id }) => id),
            )
            .abortSignal(signal);
          return {
            staff: staff.data.map(({ id, ...member }) => ({
              ...member,
              roles: roles.error
                ? null
                : roles.data
                    .filter((role) => role.user_id === id)
                    .map(({ role, scope }) => ({ role, scope })),
            })),
          };
        }
        const result = await db
          .from("command_config")
          .select("title,state,version,updated_at,payload")
          .eq("module", topic)
          .eq("state", "Published")
          .order("updated_at", { ascending: false })
          .limit(15)
          .abortSignal(signal);
        if (result.error) return { state: "unavailable" };
        const fields =
          topic === "settings"
            ? [
                "business_name",
                "contact_phone",
                "address",
                "website",
                "support_email",
                "timezone",
                "business_hours",
                "currency",
                "languages",
              ]
            : topic === "sales-rules"
              ? [
                  "routing",
                  "assignment",
                  "followup_timings",
                  "appointment_rules",
                  "frequency_limit",
                  "quiet_hours",
                  "stop_conditions",
                ]
              : ["provider", "status", "connection_status", "last_checked_at", "health_status"];
        return {
          configurations: result.data.map(({ payload, ...info }) => ({
            ...info,
            settings: pick(payload, fields),
          })),
        };
      },
    }),
    social_activity: tool({
      description:
        "Check live connected social accounts and recent provider-confirmed publishing details from the workspace's Zernio profile. Post details require admin access.",
      inputSchema: z.object({ kind: z.enum(["connections", "recent_posts"]) }).strict(),
      execute: async ({ kind }) => {
        if (aggregateOnly || !(await canRead("campaigns")) || (kind === "recent_posts" && !admin))
          return { state: "access_required" };
        const key = process.env["ZERNIO_API_KEY"]?.trim();
        const profile = resolveProfileId(
          process.env["ZERNIO_PROFILE_ID"],
          process.env["ZERNIO_SOCIAL_PROFILE_ID"],
        );
        if (!key || profile.state !== "ok") return { state: "setup_required" };
        const [all, disconnected] = await Promise.all([
          zernioGet("/accounts", { profileId: profile.profileId }, key),
          zernioGet("/accounts", { profileId: profile.profileId, status: "disconnected" }, key),
        ]);
        if (!all.ok || !disconnected.ok) return { state: "unavailable" };
        const accounts = publicAccounts(all.body, disconnected.body, profile.profileId);
        if (!accounts) return { state: "unavailable" };
        addSource("social-media");
        if (kind === "connections") return { accounts };
        const ids = new Set<string>();
        const rows = Array.isArray(all.body) ? all.body : asObject(all.body)["accounts"];
        for (const raw of Array.isArray(rows) ? rows : []) {
          const account = asObject(raw);
          const profileId = asObject(account["profileId"])["_id"] ?? account["profileId"];
          const id = account["_id"] ?? account["id"];
          if (profileId === profile.profileId && typeof id === "string") ids.add(id);
        }
        if (!ids.size) return { accounts, posts: [] };
        const result = await zernioGet(
          "/posts",
          { profileId: profile.profileId, status: "published", page: "1", limit: "12" },
          key,
        );
        if (!result.ok || !Array.isArray(asObject(result.body)["posts"]))
          return { state: "unavailable", accounts };
        const posts = (asObject(result.body)["posts"] as unknown[])
          .slice(0, 12)
          .flatMap((entry) => {
            const post = asObject(entry);
            const raw = post["platforms"];
            const platforms = (Array.isArray(raw) ? raw : []).flatMap((entry) => {
              const target = asObject(entry);
              const id = asObject(target["accountId"])["_id"] ?? target["accountId"];
              return typeof id === "string" && ids.has(id)
                ? [pick(target, ["platform", "status", "platformPostUrl", "publishedAt"])]
                : [];
            });
            return platforms.length
              ? [{ ...pick(post, ["title", "content", "publishedAt", "status"]), platforms }]
              : [];
          });
        return {
          accounts,
          posts,
          scope: "Recent published posts with a matching connected workspace account",
        };
      },
    }),
  };
  return { tools, sources: () => Array.from(evidence.values()), day };
}
