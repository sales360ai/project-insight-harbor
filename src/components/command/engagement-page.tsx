import { StaffBrief, StaffCallApproval } from "./staff-brief";
import { ProviderTemplates } from "./template-message";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Plus,
  Search,
  ArrowUpRight,
  MessagesSquare,
  ShieldCheck,
  Sparkles,
  Phone,
  FileText,
  Check,
  Pause,
  Settings2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CommandShell } from "./shell";
import { useWorkspace } from "./workspace";
import { moduleNames, type CommandRecord } from "@/lib/command-model";
import { detailsOf, text } from "@/lib/sales-model";
import {
  engagementStatuses,
  eligibility,
  segments,
  segmentCustomers,
  callTabs,
  callCategory,
  STAFF_CALL_TAB,
  isSavedTestRecording,
  type CallTab,
  type EngagementModule,
} from "@/lib/engagement-model";
import { getWorkspace } from "@/lib/command.functions";
import { EngagementForm, type EngagementSeed } from "./engagement-form";
import { EngagementInbox } from "./engagement-inbox";
import { subscribeInboxChanges } from "./subscribe-inbox-changes";
import { EngagementDetail } from "./engagement-detail";
import { SalesForm, type SalesFormSeed } from "./sales-form";
import { SalesDetail } from "./sales-detail";
import { toast } from "sonner";
import { useEngagementAi } from "./use-engagement-ai";
import {
  inboxTakenOver,
  isLiveWhatsApp,
  visibleInboxRecord,
  whatsappThreads,
} from "@/lib/whatsapp-inbox-model";
export function EngagementPage({
  module,
  records,
  test,
  q = "",
}: {
  module: EngagementModule;
  records: CommandRecord[];
  test: boolean;
  q?: string;
}) {
  const { workspace } = useWorkspace();
  const [fresh, setFresh] = useState<CommandRecord[] | null>(null);
  const current = !test && fresh ? fresh : records;
  const [search, setSearch] = useState(q);
  const [status, setStatus] = useState("All statuses");
  const [tab, setTab] = useState<string>(() => {
    if (module === "campaigns") return "Campaigns";
    if (module !== "calls") return "All records";
    const needle = q.trim().toLowerCase();
    const hit = needle
      ? records.find(
          (r) =>
            r.module === "calls" &&
            [r.title, r.reference, r.owner_name, JSON.stringify(r.details)]
              .join(" ")
              .toLowerCase()
              .includes(needle),
        )
      : undefined;
    return hit ? callCategory(hit) : callTabs[0];
  });
  const [selected, setSelected] = useState<CommandRecord | null>(null);
  const [form, setForm] = useState<EngagementSeed | null>(null);
  const [sales, setSales] = useState<SalesFormSeed | null>(null);
  const [salesDetail, setSalesDetail] = useState<CommandRecord | null>(null);
  const [mentorCustomer, setMentorCustomer] = useState("");
  const [mentorQuestion, setMentorQuestion] = useState("Summarize customer");
  const [mentorResult, setMentorResult] = useState("");
  const [readiness, setReadiness] = useState<Record<string, string>>({});
  const cache = useQueryClient();
  const refreshFn = useServerFn(getWorkspace);
  const refreshRef = useRef(refreshFn);
  refreshRef.current = refreshFn;
  useEffect(() => {
    if (module !== "inbox" || test) {
      setFresh(null);
      return;
    }
    let active = true;
    let loading = false;
    let refreshPending = false;
    const refreshInbox = async () => {
      if (!active || document.hidden) return;
      if (loading) {
        refreshPending = true;
        return;
      }
      loading = true;
      try {
        const workspace = await refreshRef.current();
        if (active) setFresh(workspace.records);
      } catch {
        // Keep the last authenticated inbox during a temporary connection failure.
      } finally {
        loading = false;
        if (refreshPending) {
          refreshPending = false;
          void refreshInbox();
        }
      }
    };
    void refreshInbox();
    const unsubscribe = subscribeInboxChanges("inbox-list", refreshInbox);
    const timer = window.setInterval(() => void refreshInbox(), 15000);
    document.addEventListener("visibilitychange", refreshInbox);
    return () => {
      active = false;
      unsubscribe();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshInbox);
    };
  }, [module, test]);
  const refresh = async () => {
    await cache.invalidateQueries();
    if (!test) {
      const w = await refreshFn();
      setFresh(w.records);
    }
  };
  const can = (a: string) =>
    test || workspace?.permissions.some((p) => p.module === module && p.actions.includes(a));
  const ai = useEngagementAi(test);
  const base = current.filter(
    (r) => r.module === module && (module !== "ai" || (detailsOf(r)["purpose"] && (test || !r.is_demo))),
  );
  const callTab = module === "calls" && (callTabs as readonly string[]).includes(tab);
  const savedTestCalls = module === "calls" && !test ? base.filter(isSavedTestRecording) : [];
  const rows = base.filter(
    (r) =>
      (!callTab || callCategory(r) === (tab as CallTab)) &&
      [r.title, r.reference, r.owner_name, JSON.stringify(r.details)]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (status === "All statuses" || r.status === status),
  );
  const openSales = (s: SalesFormSeed) => {
    if (s.record) setSalesDetail(s.record);
    else setSales(s);
  };
  const conversations =
    module === "inbox"
      ? whatsappThreads(
          base.filter((row) => visibleInboxRecord(row, test)),
          current,
        )
      : [];
  const counts = [
    {
      label:
        module === "inbox"
          ? "Conversations"
          : module === "ai"
            ? "Distinct AI responsibilities"
            : "Total records",
      value: module === "inbox" ? conversations.length : base.length,
      icon: module === "inbox" ? MessagesSquare : FileText,
    },
    {
      label: module === "inbox" ? "Unread" : "Awaiting approval",
      value:
        module === "inbox"
          ? conversations.filter(({ members }) =>
              members.some((r) => detailsOf(r)["unread"] === true),
            ).length
          : base.filter(
              (r) => r.approval_state === "Awaiting approval" || r.status === "Awaiting approval",
            ).length,
      icon: ShieldCheck,
    },
    {
      label: module === "inbox" ? "Human attention" : "Approved, not executed",
      value:
        module === "inbox"
          ? conversations.filter(({ members }) =>
              members.some((r) => detailsOf(r)["human_attention"] === true),
            ).length
          : base.filter(
              (r) => r.approval_state === "Approved" && r.execution_state === "Not started",
            ).length,
      icon: Sparkles,
    },
    {
      label:
        module === "inbox"
          ? "Switched to human"
          : module === "ai"
            ? "Paused roles"
            : "Provider-confirmed sends",
      value:
        module === "inbox"
          ? conversations.filter(({ members }) => members.some(inboxTakenOver)).length
          : module === "ai"
            ? base.filter((r) => r.status === "Paused").length
            : 0,
      icon: Pause,
    },
  ];
  return (
    <CommandShell
      records={current}
      test={test}
      liveWhatsApp={module === "inbox" && !test && base.some(isLiveWhatsApp)}
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mb-2 text-xs text-muted-foreground">
            {["ai", "knowledge"].includes(module)
              ? "AI & Business Knowledge"
              : ["support", "retention"].includes(module)
                ? "After-Sales Operations"
                : "Communication"}{" "}
            / {moduleNames[module]}
          </p>
          <h1 className="command-title">{moduleNames[module]}</h1>
        </div>
        {can("create") && (
          <Button size="sm" onClick={() => setForm({ module })}>
            <Plus />
            {module === "inbox"
              ? "New conversation"
              : module === "campaigns"
                ? "New campaign"
                : module === "templates"
                  ? "New template"
                  : module === "calls"
                    ? "New call record"
                    : module === "support"
                      ? "New support case"
                      : module === "retention"
                        ? "New follow-up"
                        : module === "ai"
                          ? "New instruction draft"
                          : "Submit knowledge"}
          </Button>
        )}
      </div>
      {!can("view") ? (
        <p className="border-y py-20 text-center text-sm">
          You do not have permission to view this record.
        </p>
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {counts.map((c) => (
              <div key={c.label} className="panel px-4 py-3">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  {c.label}
                  <c.icon size={14} />
                </div>
                <p className="mt-2 text-xl font-semibold">{c.value}</p>
              </div>
            ))}
          </div>
          {savedTestCalls.length > 0 ? (
            <div
              role="status"
              className="mb-5 flex flex-wrap items-center justify-between gap-3 border-y py-3 text-xs text-muted-foreground"
            >
              <span className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-primary" />
                Test results: {savedTestCalls.length} saved ElevenLabs Test{" "}
                {savedTestCalls.length === 1 ? "recording" : "recordings"} with summary and
                protected playback.
              </span>
              <span>Test only. Calling controls are reviewed separately.</span>
            </div>
          ) : (
            module !== "inbox" &&
            module !== "templates" && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-y py-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-2">
                  <span className="size-1.5 rounded-full bg-primary" />
                  Integration not connected.
                </span>
                <span>
                  {module === "knowledge"
                    ? "Private uploads, publication requires approval"
                    : module === "calls"
                      ? "Calling not operational, readiness checks required"
                      : "Approval, execution and provider evidence remain separate"}
                </span>
              </div>
            )
          )}
          {module === "templates" && (
            <>
              <ProviderTemplates test={test} records={current} />
              <h2 className="mb-3 text-sm font-semibold">
                {test ? "Sample internal drafts" : "Internal template drafts"}
              </h2>
            </>
          )}
          {module === "inbox" ? (
            <EngagementInbox
              records={current}
              test={test}
              q={q}
              onForm={setForm}
              onSales={openSales}
              onRefresh={refresh}
            />
          ) : (
            <>
              {module === "calls" && (
                <div
                  role="tablist"
                  aria-label="Calls sections"
                  className="mb-5 flex flex-wrap gap-1 border-b"
                >
                  {[
                    ...callTabs.filter((t) => !test || t !== STAFF_CALL_TAB),
                    "Sales Mentor",
                    ...(can("configure") ? ["Calling Controls"] : []),
                  ].map((t) => (
                    <Button
                      key={t}
                      size="sm"
                      variant="ghost"
                      role="tab"
                      aria-selected={tab === t}
                      className={tab === t ? "bg-accent text-primary" : ""}
                      onClick={() => setTab(t)}
                    >
                      {t === "Calling Controls" && <Settings2 />}
                      {t}
                      {(callTabs as readonly string[]).includes(t) && (
                        <span className="text-xs text-muted-foreground">
                          {base.filter((r) => callCategory(r) === t).length}
                        </span>
                      )}
                    </Button>
                  ))}
                </div>
              )}
              {module === "campaigns" && (
                <div className="mb-5 flex gap-1 border-b">
                  {["Campaigns", "Customer segments"].map((t) => (
                    <Button
                      key={t}
                      size="sm"
                      variant="ghost"
                      className={tab === t ? "bg-accent text-primary" : ""}
                      onClick={() => setTab(t)}
                    >
                      {t}
                    </Button>
                  ))}
                </div>
              )}
              {module === "calls" && tab === STAFF_CALL_TAB && !test && <StaffCallApproval />}
              {module === "calls" && tab === "Sales Mentor" ? (
                <section className="max-w-4xl">
                  {!test && <StaffBrief />}
                  <h2 className="mb-4 text-lg font-semibold">
                    Internal Sales Mentor <span className="status-badge ai ml-2">Read-only</span>
                  </h2>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-xs">
                      Permitted customer
                      <select
                        className="form-input mt-2"
                        value={mentorCustomer}
                        onChange={(e) => setMentorCustomer(e.target.value)}
                      >
                        <option value="">Select customer</option>
                        {current
                          .filter((c) => c.module === "customers")
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title}, {c.reference}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="text-xs">
                      Review
                      <select
                        className="form-input mt-2"
                        value={mentorQuestion}
                        onChange={(e) => setMentorQuestion(e.target.value)}
                      >
                        {[
                          "Summarize customer",
                          "Review prior conversations",
                          "Explain opportunity status",
                          "Suggest next action",
                          "Prepare for appointment",
                          "Flag missing qualification information",
                        ].map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <Button
                    className="mt-5"
                    size="sm"
                    disabled={!mentorCustomer || ai.busy}
                    onClick={() => {
                      void ai.run(mentorCustomer, "mentor", mentorQuestion).then((r) => {
                        if (r) setMentorResult(r.text);
                      });
                    }}
                  >
                    <Sparkles />
                    Review permitted context
                  </Button>
                  <p role="status" className="my-5 text-sm">
                    {mentorResult}
                  </p>
                  {ai.error && (
                    <p role="alert" className="mb-4 text-xs text-destructive">
                      {ai.error}
                    </p>
                  )}
                  {mentorCustomer && (
                    <div className="border-y py-5">
                      <h3 className="mb-4 text-xs font-semibold">Accessible customer evidence</h3>
                      {current
                        .filter(
                          (r) =>
                            r.customer_key ===
                            current.find((c) => c.id === mentorCustomer)?.customer_key,
                        )
                        .map((r) => (
                          <div
                            key={r.id}
                            className="flex flex-wrap justify-between gap-2 border-b py-3 text-xs"
                          >
                            <span>
                              {r.reference}, {r.title}
                            </span>
                            <span className="text-muted-foreground">{r.status}</span>
                          </div>
                        ))}
                    </div>
                  )}
                  <p className="mt-5 text-xs text-muted-foreground">
                    Read-only recommendations cannot bypass staff permissions, approved pricing or
                    approval rules.
                  </p>
                </section>
              ) : module === "calls" && tab === "Calling Controls" ? (
                <section>
                  <h2 className="mb-4 text-lg font-semibold">Calling readiness checklist</h2>
                  <p className="mb-5 text-xs text-muted-foreground">
                    Not operational. Account, numbers, permissions and end-to-end tests must all be
                    confirmed.
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {[
                      "Voice-provider account connected",
                      "Approved business numbers verified",
                      "Agent references validated",
                      "Permitted use cases approved",
                      "Approved test contacts confirmed",
                      "Calling hours and contact rules configured",
                      "Recording / transcript access policy approved",
                      "End-to-end authorized call verified",
                    ].map((c) => (
                      <div key={c} className="flex items-start gap-3 border-b py-4">
                        <span className="mt-1 size-4 rounded-sm border" />
                        <div>
                          <p className="text-xs font-medium">{c}</p>
                          <p className="mt-2 text-xs text-muted-foreground">Not confirmed</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-6 grid gap-4 sm:grid-cols-2">
                    {[
                      "Approved business numbers",
                      "Agent references",
                      "Permitted use cases",
                      "Test contacts",
                      "Calling hours / timezone",
                      "Recording access policy",
                    ].map((k) => (
                      <label key={k} className="text-xs">
                        {k}
                        <input
                          className="form-input mt-2"
                          value={readiness[k] ?? ""}
                          onChange={(e) => setReadiness({ ...readiness, [k]: e.target.value })}
                        />
                      </label>
                    ))}
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => toast.info("Voice-provider connection is not configured.")}
                    >
                      Manage voice connection
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setForm({
                          module: "calls",
                          record: base[0]
                            ? {
                                ...base[0],
                                title: "Calling controls approval proposal",
                                details: {
                                  ...detailsOf(base[0]),
                                  calling_controls: JSON.stringify(readiness, null, 2),
                                },
                              }
                            : undefined,
                          status: "New",
                        });
                      }}
                    >
                      Prepare configuration review
                    </Button>
                  </div>
                  <p className="mt-6 border-y py-4 text-xs font-semibold text-primary">
                    Bulk voice calling is NOT automatically enabled by provider capabilities.
                    Separate approval and scope are required.
                  </p>
                </section>
              ) : module === "campaigns" && tab === "Customer segments" ? (
                <section className="divide-y">
                  {segments.map((s) => {
                    const customers = segmentCustomers(current, s);
                    const outcomes = customers.map((c) => ({
                      c,
                      ...eligibility(c, current, "Email"),
                    }));
                    return (
                      <article key={s} className="py-5">
                        <h2 className="text-sm font-semibold">{s}</h2>
                        <p className="mt-2 text-xs text-muted-foreground">
                          {outcomes.filter((c) => c.eligible).length} eligible for Email review ·{" "}
                          {outcomes.filter((c) => !c.eligible).length} excluded
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {outcomes.map((o) => (
                            <span
                              className="status-badge"
                              title={o.reasons.join(", ")}
                              key={o.c.id}
                            >
                              {o.c.title}, {o.eligible ? "Eligible" : o.reasons[0]}
                            </span>
                          ))}
                        </div>
                      </article>
                    );
                  })}
                </section>
              ) : (
                <>
                  <div className="mb-4 flex flex-wrap gap-3">
                    <label className="flex h-9 min-w-48 flex-1 items-center gap-2 rounded-md border px-3">
                      <Search size={14} className="text-muted-foreground" />
                      <input
                        aria-label="Search engagement records"
                        className="min-w-0 flex-1 bg-transparent text-xs outline-none"
                        placeholder="Search records, customers, owners…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </label>
                    <select
                      aria-label="Engagement status"
                      className="filter-select"
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      {[
                        "All statuses",
                        ...new Set([
                          ...(engagementStatuses[module] ?? []),
                          ...base.map((r) => r.status),
                        ]),
                      ].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  {module === "ai" ? (
                    <div className="grid gap-4 md:grid-cols-2">
                      {rows.map((r) => {
                        const d = detailsOf(r);
                        return (
                          <article className="panel flex flex-col p-5" key={r.id}>
                            <div className="mb-4 flex items-center justify-between">
                              <Sparkles size={19} className="text-primary" />
                              <span className="status-badge">{r.status}</span>
                            </div>
                            <h2 className="text-sm font-semibold">{r.title}</h2>
                            <p className="mt-3 flex-1 text-xs leading-6 text-muted-foreground">
                              {text(d["purpose"])}
                            </p>
                            <div className="mt-4 flex flex-wrap gap-2 border-t pt-3">
                              <span className="status-badge ai">Recommendation</span>
                              <span className="status-badge good">Approved action</span>
                              <span className="status-badge">Completed action</span>
                            </div>
                            <div className="mt-4 flex items-center justify-between">
                              <span className="text-xs text-muted-foreground">
                                Version {text(d["current_version"], "1")}, {r.reference}
                              </span>
                              <Button variant="link" size="sm" onClick={() => setSelected(r)}>
                                Inspect role
                                <ArrowUpRight />
                              </Button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <section className="panel overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Reference / title</th>
                              <th>
                                {module === "knowledge" ? "Category / type" : "Customer / purpose"}
                              </th>
                              <th>{module === "calls" ? "Provider status" : "Channel / source"}</th>
                              <th>Owner</th>
                              <th>Status</th>
                              <th>Approval</th>
                              <th>Updated</th>
                              <th />
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((r) => {
                              const d = detailsOf(r);
                              const c = current.find(
                                (c) =>
                                  c.module === "customers" && c.customer_key === r.customer_key,
                              );
                              return (
                                <tr
                                  key={r.id}
                                  tabIndex={0}
                                  onClick={() => setSelected(r)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") setSelected(r);
                                  }}
                                >
                                  <td className="min-w-52">
                                    <p className="font-medium">{module === "calls" && (!r.title.trim() || r.title.trim() === r.reference) ? (c?.title ? `Call with ${c.title}` : `${callCategory(r) === STAFF_CALL_TAB ? "Internal sales advisor" : "Customer"} call`) : r.title}</p>
                                    <span className="text-xs text-muted-foreground">{r.reference}</span>
                                  </td>
                                  <td className="min-w-40">
                                    {module === "knowledge" ? (
                                      <>
                                        {text(d["category"])}
                                        <span className="mt-1 block text-xs text-muted-foreground">
                                          {text(d["file_type"], "Text")}
                                        </span>
                                      </>
                                    ) : (
                                      (c?.title ?? text(d["purpose"], r.company ?? "—"))
                                    )}
                                  </td>
                                  <td className="min-w-32">
                                    {text(
                                      module === "calls" ? d["provider_status"] : d["channel"],
                                      r.source,
                                    )}
                                  </td>
                                  <td className="whitespace-nowrap">{r.owner_name}</td>
                                  <td>
                                    <span className="status-badge">{r.status}</span>
                                    {module === "knowledge" &&
                                      d["private_customer_data"] === true && (
                                        <p className="mt-2 text-xs text-destructive">
                                          Private, not general AI knowledge
                                        </p>
                                      )}
                                  </td>
                                  <td>
                                    <span className="status-badge ai">{r.approval_state}</span>
                                  </td>
                                  <td className="whitespace-nowrap text-muted-foreground">
                                    {new Date(r.updated_at).toLocaleDateString("en-IN")}
                                  </td>
                                  <td>
                                    <ArrowUpRight size={14} />
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {!rows.length && (
                        <p className="py-16 text-center text-xs text-muted-foreground">
                          {!callTab
                            ? "No enquiries match these filters."
                            : base.some((r) => callCategory(r) === tab)
                              ? "No calls in this tab match these filters."
                              : tab === "Customer Support · Meera"
                                ? "No Customer Support calls from Meera have been saved yet."
                                : tab === "Customer Advisor"
                                  ? "No Customer Advisor calls have been saved yet."
                                  : tab === STAFF_CALL_TAB
                                    ? "No Internal Sales Head staff calls have been saved yet."
                                    : "No other calls have been recorded."}
                        </p>
                      )}
                    </section>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
      {selected && !form && !sales && !salesDetail && (
        <EngagementDetail
          record={current.find((r) => r.id === selected.id) ?? selected}
          records={current}
          test={test}
          onClose={() => setSelected(null)}
          onForm={setForm}
          onSales={openSales}
          onRefresh={refresh}
        />
      )}
      {form && (
        <EngagementForm
          key={`${form.record?.id ?? "new"}-${form.status ?? ""}`}
          seed={form}
          records={current}
          test={test}
          onClose={() => setForm(null)}
          onSaved={(r) => {
            setSelected(r);
            void refresh();
          }}
        />
      )}
      {sales && (
        <SalesForm
          seed={sales}
          records={current}
          test={test}
          onClose={() => setSales(null)}
          onSaved={(r) => {
            setSalesDetail(r);
            void refresh();
          }}
        />
      )}
      {salesDetail && !sales && (
        <SalesDetail
          record={salesDetail}
          records={current}
          test={test}
          onClose={() => setSalesDetail(null)}
          onSelect={setSalesDetail}
          onForm={setSales}
        />
      )}
    </CommandShell>
  );
}
