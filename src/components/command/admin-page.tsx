import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Check, Pause, Play, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";
import { moduleNames, type CommandRecord } from "@/lib/command-model";
import { detectRisks, integrationCatalog, type Risk } from "@/lib/admin-model";
import { getAdminData, revenueAction, saveConfiguration } from "@/lib/admin.functions";
import { text } from "@/lib/sales-model";
import { CommandShell } from "./shell";
import { useWorkspace } from "./workspace";
import { AnimatedNumber } from "./animated-number";
import { ReportsView } from "./admin-reports";
import { ConfigurationView } from "./admin-config";
import { IntegrationsView } from "./admin-integrations";
import { ImportView } from "./admin-import";
import { VirtualList, Field, EmptyState } from "./admin-common";
export function AdminPage({
  module,
  records,
  test,
  dictionary = false,
}: {
  module: string;
  records: CommandRecord[];
  test: boolean;
  dictionary?: boolean;
}) {
  const { workspace } = useWorkspace();
  const queryClient = useQueryClient();
  const read = useServerFn(getAdminData);
  const { data, refetch } = useQuery({
    queryKey: ["admin-data"],
    queryFn: () => read(),
    enabled: !test,
  });
  const refresh = () => {
    void refetch();
    void queryClient.invalidateQueries();
  };
  const [risk, setRisk] = useState<Risk | null>(null);
  const [reason, setReason] = useState("");
  const [selectedAudit, setSelectedAudit] = useState<
    Awaited<ReturnType<typeof getAdminData>>["audit"][number] | null
  >(null);
  const [search, setSearch] = useState("");
  const act = useServerFn(revenueAction),
    save = useServerFn(saveConfiguration);
  const rulePayload = data?.config.find(
    (c) => c.module === "sales-rules" && c.state === "Published",
  )?.payload;
  const ruleData =
    rulePayload && typeof rulePayload === "object" && !Array.isArray(rulePayload)
      ? rulePayload
      : {};
  const risks = detectRisks(
    records,
    Date.now(),
    Number(ruleData["stalled_days"] ?? 14),
    Number(ruleData["dormant_days"] ?? 90),
  );
  const allowed =
    test || workspace?.permissions.some((p) => p.module === module && p.actions.includes("view"));
  const run = async (a: "Accepted" | "Dismissed" | "Completed" | "task" | "approval") => {
    if (test) {
      toast.info("You do not have permission to view this record.");
      return;
    }
    if (!risk) return;
    try {
      await act({ data: { recordId: risk.record.id, issue: risk.issue, action: a, reason } });
      refresh();
      setRisk(null);
      toast.success("Action recorded; no customer message sent.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not record action.");
    }
  };
  const control = async (paused: boolean) => {
    if (test) {
      toast.info("You do not have permission to view this record.");
      return;
    }
    try {
      await save({
        data: {
          module: "health",
          title: "Outreach control",
          payload: { paused },
          reason: paused ? "Pause future automated actions" : "Resume requested after review",
        },
      });
      refresh();
      toast.success("Draft saved — not published.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
    }
  };
  return (
    <CommandShell test={test} records={records}>
      <div className="mb-6">
        <p className="mb-2 text-[10px] text-muted-foreground">
          {["revenue", "reports"].includes(module) ? "Insights" : "Administration"} /{" "}
          {dictionary ? "Metric Dictionary" : moduleNames[module]}
        </p>
        <h1 className="command-title">
          {dictionary ? "Metric Dictionary" : moduleNames[module]}
          <span className="text-primary">.</span>
        </h1>
      </div>
      {!allowed ? (
        <p className="border-y py-16 text-center text-sm text-muted-foreground">
          You do not have permission to view this record.
        </p>
      ) : (
        <>
          {module === "reports" && (
            <ReportsView
              records={records}
              test={test}
              dictionary={dictionary}
              stalledDays={Number(ruleData["stalled_days"] ?? 14)}
            />
          )}{" "}
          {module === "revenue" && (
            <>
              <div className="mb-6 grid gap-4 sm:grid-cols-3">
                <div className="panel p-5">
                  <p className="text-xs text-muted-foreground">Flagged risks / opportunities</p>
                  <p className="mt-3 text-3xl font-semibold">
                    <AnimatedNumber value={risks.length} />
                  </p>
                </div>
                <div className="panel p-5">
                  <p className="text-xs text-muted-foreground">Recommendations</p>
                  <p className="mt-3 text-sm">Review required · not guaranteed revenue</p>
                </div>
                <div className="panel p-5">
                  <p className="text-xs text-muted-foreground">Completed actions</p>
                  <p className="mt-3 text-3xl font-semibold">
                    {
                      records.filter((r) => r.module === "revenue" && r.status === "Completed")
                        .length
                    }
                  </p>
                </div>
              </div>
              {!risks.length ? (
                <EmptyState />
              ) : (
                <VirtualList
                  items={risks}
                  estimate={160}
                  render={(r) => (
                    <article className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 border-b py-5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="status-badge ai">Recommendation</span>
                          <span className="status-badge">{r.priority}</span>
                        </div>
                        <h2 className="mt-3 text-sm font-semibold">{r.issue}</h2>
                        <p className="mt-2 text-xs text-muted-foreground">
                          {r.record.company ?? r.record.title} · {r.record.reference} ·{" "}
                          {r.record.owner_name}
                        </p>
                        <p className="mt-2 text-xs">
                          {r.evidence} · {r.age} days since update
                        </p>
                        <p className="mt-2 text-[10px] text-muted-foreground">
                          {r.explanation} · Known value:{" "}
                          {r.record.amount
                            ? `${r.record.amount.toLocaleString("en-IN")} (record currency)`
                            : "Not recorded"}{" "}
                          · Due: {r.record.due_at ?? "Not scheduled"}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        className="self-start text-xs"
                        onClick={() => {
                          setRisk(r);
                          setReason("");
                        }}
                      >
                        Review
                        <ArrowUpRight size={12} />
                      </Button>
                    </article>
                  )}
                />
              )}
              <h2 className="mb-3 mt-8 text-sm font-semibold">Recorded decisions / outcomes</h2>
              {records
                .filter((r) => r.module === "revenue")
                .map((r) => (
                  <div className="border-b py-4 text-xs" key={r.id}>
                    <span className="status-badge">{r.status}</span>
                    <p className="mt-2">
                      {r.title} · {text(r.details)}
                    </p>
                  </div>
                ))}
            </>
          )}
          {(module === "settings" || module === "sales-rules") && (
            <ConfigurationView
              key={`${module}-${data?.config.length ?? 0}`}
              module={module}
              configs={data?.config ?? []}
              test={test}
              onRefresh={refresh}
            />
          )}{" "}
          {module === "integrations" && (
            <IntegrationsView test={test} configs={data?.config ?? []} onRefresh={refresh} />
          )}{" "}
          {module === "import" && (
            <ImportView
              records={records}
              test={test}
              history={data?.imports ?? []}
              onRefresh={refresh}
            />
          )}{" "}
          {module === "audit" && (
            <>
              <div className="mb-5 flex items-center gap-3">
                <ShieldCheck size={16} className="text-primary" />
                <p className="text-xs text-muted-foreground">
                  Read-only history · secrets redacted · record-access scoped
                </p>
              </div>
              <input
                className="form-input mb-5 max-w-lg"
                aria-label="Search audit history"
                placeholder="Search action, actor, reference"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {data?.audit.length ? (
                <VirtualList
                  items={data.audit.filter((a) =>
                    [a.actor_name, a.action, a.reference]
                      .join(" ")
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )}
                  estimate={105}
                  render={(a) => (
                    <article className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b py-4 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold">{a.action}</p>
                        <p className="mt-2 text-muted-foreground">
                          {a.actor_name} · {new Date(a.created_at).toLocaleString("en-IN")} ·{" "}
                          {a.reference ?? a.module}
                        </p>
                        <p className="mt-2">
                          {a.result} · Version {a.version ?? "—"} ·{" "}
                          {a.reason ?? "No override recorded"}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Review audit values"
                        onClick={() => setSelectedAudit(a)}
                      >
                        <ArrowUpRight />
                      </Button>
                    </article>
                  )}
                />
              ) : (
                <p className="border-y py-16 text-center text-sm text-muted-foreground">
                  {test
                    ? "You do not have permission to view this record."
                    : "No enquiries match these filters."}
                </p>
              )}
            </>
          )}
          {module === "health" && (
            <>
              <div className="mb-6 flex flex-wrap gap-3">
                <Button onClick={() => void control(true)}>
                  <Pause />
                  Pause future actions
                </Button>
                <Button variant="outline" onClick={() => void control(false)}>
                  <Play />
                  Request reviewed resume
                </Button>
              </div>
              <p className="mb-6 border-y py-4 text-xs text-muted-foreground">
                Pausing future outreach does not recall sent messages or stop in-progress calls.
                Unknown results require reconciliation before retry.
              </p>
              <h2 className="mb-4 text-sm font-semibold">Integration health</h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {integrationCatalog.map(([id, name]) => (
                  <div key={id} className="panel p-4 text-xs">
                    <h3 className="font-semibold">{name}</h3>
                    <span className="status-badge mt-3">
                      {id === "supabase" ? "Connected" : "Not Connected"}
                    </span>
                    <p className="mt-3 text-muted-foreground">
                      {id === "supabase"
                        ? "Application records available"
                        : "Integration not connected."}
                    </p>
                    <Button asChild variant="link" className="mt-2 h-auto p-0 text-xs">
                      <Link to="/modules/$module" params={{ module: "integrations" }}>
                        Review next action
                        <ArrowUpRight size={12} />
                      </Link>
                    </Button>
                  </div>
                ))}
              </div>
              <h2 className="mb-4 mt-8 text-sm font-semibold">Automation processes</h2>
              {[
                "Campaign delivery",
                "Pre-purchase follow-up",
                "Call initiation",
                "Knowledge processing",
                "Catalogue sync",
              ].map((n) => (
                <div className="grid gap-3 border-b py-4 sm:grid-cols-3" key={n}>
                  <div className="text-xs font-semibold">
                    {n}
                    <p className="mt-2 font-normal text-muted-foreground">
                      Paused · Trigger not configured
                    </p>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Last success / failure: Not available
                    <br />
                    Pending work: Not verified
                  </p>
                  <div>
                    <p className="text-xs">Integration not connected.</p>
                    <Button variant="outline" className="mt-2 text-xs" disabled>
                      <RefreshCw size={12} />
                      Reconcile before retry
                    </Button>
                  </div>
                </div>
              ))}
              <h2 className="mb-4 mt-8 text-sm font-semibold">Usage & resilience</h2>
              <div className="grid gap-5 sm:grid-cols-2">
                {[
                  "Production AI usage",
                  "Calling usage",
                  "Messaging usage",
                  "Balance / limits",
                  "Backup status",
                  "Latest restore-test record",
                ].map((n) => (
                  <section className="border-b py-4" key={n}>
                    <h3 className="text-xs font-semibold">{n}</h3>
                    <p className="mt-3 text-xs text-muted-foreground">
                      Insufficient data to calculate this metric.
                    </p>
                    <p className="mt-2 text-[10px] text-muted-foreground">
                      Provider evidence not available · review the provider portal
                    </p>
                  </section>
                ))}
              </div>
              <Field
                label="Usage warning threshold (requires provider evidence)"
                value={reason}
                type="number"
                onChange={setReason}
              />
            </>
          )}
        </>
      )}
      <Dialog
        open={!!risk}
        onOpenChange={(o) => {
          if (!o) setRisk(null);
        }}
      >
        <DialogContent>
          <DialogTitle>{risk?.issue}</DialogTitle>
          <DialogDescription>Recommendation — review evidence before action</DialogDescription>
          <p className="text-sm">{risk?.evidence}</p>
          <p className="text-xs text-muted-foreground">
            Suggested: {risk?.suggested} · Owner: {risk?.record.owner_name}
          </p>
          {risk && (
            <Button variant="link" asChild>
              <Link
                to="/modules/$module"
                params={{ module: risk.record.module }}
                search={{ q: risk.record.reference }}
              >
                Open supporting record
                <ArrowUpRight />
              </Link>
            </Button>
          )}
          <Field
            label="Decision reason / recorded outcome"
            value={reason}
            onChange={setReason}
            type="textarea"
          />
          <div className="flex flex-wrap gap-2">
            {(["Accepted", "task", "approval", "Dismissed", "Completed"] as const).map((a) => (
              <Button
                key={a}
                variant="outline"
                disabled={reason.trim().length < 3}
                onClick={() => void run(a)}
              >
                {a === "task"
                  ? "Create task"
                  : a === "approval"
                    ? "Request approval"
                    : a === "Accepted"
                      ? "Accept"
                      : a === "Dismissed"
                        ? "Dismiss"
                        : "Record completed action"}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!selectedAudit}
        onOpenChange={(o) => {
          if (!o) setSelectedAudit(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] max-w-3xl overflow-auto">
          <DialogTitle>Audit evidence</DialogTitle>
          <DialogDescription>{selectedAudit?.action}</DialogDescription>
          <div className="grid gap-4 sm:grid-cols-2">
            {["previous_values", "updated_values"].map((k) => (
              <div key={k}>
                <h3 className="mb-2 text-xs font-semibold">
                  {k === "previous_values" ? "Previous values" : "Updated values"}
                </h3>
                <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all bg-muted p-3 text-[10px]">
                  {JSON.stringify(selectedAudit?.[k as "previous_values"], null, 2)}
                </pre>
              </div>
            ))}
          </div>
          <p className="text-xs">
            Approval: {selectedAudit?.approval_reference ?? "—"} · Provider reference:{" "}
            {selectedAudit?.provider_reference ?? "—"} · Error: {selectedAudit?.error ?? "—"}
          </p>
        </DialogContent>
      </Dialog>
    </CommandShell>
  );
}
