import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import {
  FileText,
  ShieldCheck,
  Edit,
  Plus,
  Sparkles,
  Pause,
  History,
  Phone,
  Download,
  Copy,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { type CommandRecord, moduleNames } from "@/lib/command-model";
import { detailsOf, text } from "@/lib/sales-model";
import { personalize, eligibility, type EngagementModule } from "@/lib/engagement-model";
import {
  requestEngagementApproval,
  checkCommunication,
  knowledgeFileLink,
  callRecordingLink,
  readCallTranscript,
} from "@/lib/engagement.functions";
import { getRecordHistory, getStaffHistory } from "@/lib/command.functions";
import { useWorkspace } from "./workspace";
import { type EngagementSeed } from "./engagement-form";
import { type SalesFormSeed } from "./sales-form";
import { useEngagementAi } from "./use-engagement-ai";
import { CampaignFlow, KnowledgeFlow } from "./engagement-workflows";
export function EngagementDetail({
  record,
  records,
  test,
  onClose,
  onForm,
  onSales,
  onRefresh,
}: {
  record: CommandRecord;
  records: CommandRecord[];
  test: boolean;
  onClose: () => void;
  onForm: (s: EngagementSeed) => void;
  onSales: (s: SalesFormSeed) => void;
  onRefresh: () => Promise<void>;
}) {
  const ai = useEngagementAi(test);
  const [testOutput, setTestOutput] = useState("");
  const d = detailsOf(record);
  const { workspace } = useWorkspace();
  const [tab, setTab] = useState("Overview");
  const [sample, setSample] = useState("Meera");
  const [service, setService] = useState("");
  const [notice, setNotice] = useState("");
  const request = useServerFn(requestEngagementApproval);
  const recordingLink = useServerFn(callRecordingLink);
  const transcriptFn = useServerFn(readCallTranscript);
  const [transcript, setTranscript] = useState<{ id: string; text: string; loading?: boolean }>();
  const [recording, setRecording] = useState<{
    state: "idle" | "loading" | "ready" | "error";
    url: string;
    message: string;
  }>({ state: "idle", url: "", message: "" });
  const recordingRun = useRef(0);
  useEffect(() => {
    recordingRun.current += 1;
    setRecording({ state: "idle", url: "", message: "" });
    return () => {
      recordingRun.current += 1;
    };
  }, [record.id]);
  const recordingEligible =
    !!workspace &&
    !test &&
    record.module === "calls" &&
    record.environment === "Test" &&
    record.is_demo === false &&
    record.source === "ElevenLabs" &&
    record.status === "Recorded" &&
    d["provider"] === "ElevenLabs" &&
    d["provider_event_type"] === "post_call_transcription" &&
    d["recording_available"] === true &&
    /^EL-T-[a-f0-9]{64}$/.test(record.reference ?? "");
  const loadRecording = async () => {
    if (!recordingEligible) {
      setNotice(
        "No authorized recording is available. Recordings require a short-lived permission-checked link.",
      );
      return;
    }
    const run = ++recordingRun.current;
    setRecording({ state: "loading", url: "", message: "" });
    try {
      const res = await recordingLink({ data: { id: record.id } });
      if (run !== recordingRun.current) return;
      setRecording(
        res.url
          ? { state: "ready", url: res.url, message: "" }
          : {
              state: "error",
              url: "",
              message: res.error ?? "This recording is not available right now.",
            },
      );
    } catch {
      if (run !== recordingRun.current) return;
      setRecording({
        state: "error",
        url: "",
        message: "This recording is not available right now.",
      });
    }
  };
  const send = useServerFn(checkCommunication);
  const link = useServerFn(knowledgeFileLink);
  const { data: history = [] } = useQuery({
    queryKey: ["engagement-history", record.id, test],
    queryFn: () =>
      test
        ? getRecordHistory({ data: { id: record.id, test: true } })
        : getStaffHistory({ data: { id: record.id } }),
    enabled: tab === "Activity",
  });
  const can = (action: string) =>
    test ||
    workspace?.permissions.some((p) => p.module === record.module && p.actions.includes(action));
  const customer = records.find(
    (c) => c.module === "customers" && c.customer_key === record.customer_key,
  );
  const edit = (status?: string) =>
    onForm({ module: record.module as EngagementModule, record, status });
  const approval = async () => {
    if (test) {
      setNotice("Test samples are read-only. Sign in to request approval.");
      return;
    }
    try {
      await request({ data: { id: record.id } });
      await onRefresh();
      setNotice("Approval requested — no execution or sending.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not request approval.");
    }
  };
  const preview = personalize(text(d["content"], ""), {
    name: sample,
    service,
    company: customer?.company ?? "",
    quotation: "",
  });
  const eligible = customer ? eligibility(customer, records, text(d["channel"], "Email")) : null;
  const hidden = new Set([
    "messages",
    "notes",
    "content",
    "extracted_content",
    "instructions",
    "recent_actions",
    "versions",
  ]);
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="max-h-[92dvh] w-[calc(100%-2rem)] min-w-0 max-w-5xl grid-cols-[minmax(0,1fr)] overflow-x-hidden overflow-y-auto [&>*]:min-w-0">
        <DialogTitle>{record.title}</DialogTitle>
        <DialogDescription>
          {record.reference}, {moduleNames[record.module]} ·{" "}
          {test ? "Synthetic Test record" : record.owner_name}
        </DialogDescription>
        <div className="flex flex-wrap items-center gap-2 border-y py-3">
          <span className="status-badge">{record.status}</span>
          <span className="status-badge ai">Approval: {record.approval_state}</span>
          <span className="status-badge">Execution: {record.execution_state}</span>
          <span className="text-xs text-muted-foreground">{record.delivery_state}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {can("edit") && (
            <Button size="sm" variant="outline" onClick={() => edit()}>
              <Edit />
              Edit / assign
            </Button>
          )}
          {can("edit") && (
            <Button size="sm" variant="outline" onClick={() => void approval()}>
              <ShieldCheck />
              Request approval
            </Button>
          )}
          {customer && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onSales({ module: "tasks", customer, related: record })}
              >
                <Plus />
                Create task
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onSales({ module: "appointments", customer, related: record })}
              >
                <Plus />
                Schedule appointment
              </Button>
            </>
          )}
          {record.module === "support" && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onForm({ module: "inbox", customer, related: record })}
              >
                Prepare reply
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  edit(
                    record.status === "Closed" || record.status === "Resolved"
                      ? "New"
                      : "Awaiting Internal Action",
                  )
                }
              >
                Escalate / reopen
              </Button>
            </>
          )}
          {record.module === "retention" && (
            <>
              <Button size="sm" variant="outline" onClick={() => edit("Paused")}>
                <Pause />
                Pause / remove
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  if (test) {
                    setNotice("Test activity — not sent to a customer.");
                    return;
                  }
                  void send({ data: { id: record.id, testContacts: false } })
                    .then((r) => setNotice(r.error))
                    .catch((e) => setNotice(String(e.message)));
                }}
              >
                Check eligibility & send
              </Button>
            </>
          )}
          {record.module === "templates" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                onForm({
                  module: "templates",
                  record: {
                    ...record,
                    title: `${record.title}, new version`,
                    details: { ...d, version: Number(d["version"] ?? 1) + 1 },
                  },
                  status: "Draft",
                })
              }
            >
              <Copy />
              Create new version
            </Button>
          )}
          {record.module === "calls" && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setNotice(
                    "Calling is not operational. Confirm every readiness item before initiating an authorized call.",
                  )
                }
              >
                <Phone />
                Initiate authorized call
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={recording.state === "loading"}
                onClick={() => void loadRecording()}
              >
                <Download />
                {recording.state === "loading" ? "Loading recording…" : "Recording"}
              </Button>
            </>
          )}
        </div>
        <div className="flex gap-1 border-b">
          {["Overview", "Activity"].map((t) => (
            <Button
              key={t}
              variant="ghost"
              size="sm"
              className={tab === t ? "text-primary bg-accent" : ""}
              onClick={() => setTab(t)}
            >
              {t === "Activity" && <History />}
              {t}
            </Button>
          ))}
        </div>
        {tab === "Activity" ? (
          <div className="space-y-4 py-4">
            {history.map((h) => (
              <article key={h.id} className="border-b pb-3 text-xs">
                <p>{h.action}</p>
                <p className="mt-2 text-muted-foreground">
                  {h.actor_name}, {new Date(h.created_at).toLocaleString("en-IN")}
                </p>
              </article>
            ))}
            {!history.length && (
              <p className="text-xs text-muted-foreground">No activity available.</p>
            )}
          </div>
        ) : record.module === "campaigns" ? (
          <CampaignFlow
            record={record}
            records={records}
            test={test}
            onEdit={(updates) =>
              onForm({
                module: "campaigns",
                record: updates
                  ? {
                      ...record,
                      details: JSON.parse(
                        JSON.stringify({ ...d, ...updates }),
                      ) as CommandRecord["details"],
                    }
                  : record,
              })
            }
            onRefresh={onRefresh}
          />
        ) : record.module === "knowledge" ? (
          <>
            <KnowledgeFlow
              record={record}
              records={records}
              test={test}
              onEdit={() => edit()}
              onRequest={() => void approval()}
            />
            {Boolean(d["storage_path"]) && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void link({ data: { id: record.id } })
                    .then((r) => window.open(r.url, "_blank", "noopener,noreferrer"))
                    .catch((e) => toast.error(e.message));
                }}
              >
                <FileText />
                Open private source, 60-second link
              </Button>
            )}
          </>
        ) : (
          <div className="space-y-5 py-3">
            {record.module === "ai" && (
              <>
                <div className="flex flex-wrap gap-3 border-y py-4">
                  {["Recommendation", "Approved action", "Completed action"].map((s, i) => (
                    <span
                      key={s}
                      className={`status-badge ${i === 0 ? "ai" : i === 1 ? "good" : ""}`}
                    >
                      {s}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Recommendations, approved actions and completed actions are three distinct states.
                  Approval never implies execution.
                </p>
                <h3 className="text-sm font-semibold">
                  Instructions, version {text(d["current_version"], "1")}
                </h3>
                <p className="whitespace-pre-wrap text-xs leading-6">{text(d["instructions"])}</p>
                <div className="flex flex-wrap gap-2">
                  {record.reference.startsWith("AI-LIVE-") && record.status === "Active" && (
                    <Button size="sm" disabled={ai.busy} onClick={() => {
                      void ai.run(record.id, "role_review", "Review current records for this role. Follow its stated scope and show specific priorities with evidence.").then((result) => {
                        if (result) setTestOutput(result.text);
                      });
                    }}>Run live review</Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={ai.busy}
                    onClick={() => {
                      void ai
                        .run(
                          record.id,
                          "role_test",
                          "Test these instructions against a synthetic missing-budget enquiry. Explain expected recommendations and handoff. Never execute actions.",
                        )
                        .then((r) => {
                          if (r) {
                            setTestOutput(r.text);
                            void onRefresh();
                          }
                        });
                    }}
                  >
                    <Sparkles />
                    Test changes
                  </Button>
                  {can("configure") && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => edit("Active")}>
                        Publish approved version
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => edit("Paused")}>
                        <Pause />
                        Pause role
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setNotice(
                            "Select an earlier approved instruction version for a new reviewed draft.",
                          );
                          setTab("Versions");
                        }}
                      >
                        <RotateCcw />
                        Roll back
                      </Button>
                    </>
                  )}
                </div>
                {testOutput && (
                  <section className="ai-summary rounded-md p-4 text-xs whitespace-pre-wrap">
                    {testOutput}
                  </section>
                )}
                <div className="divide-y">
                  {Array.isArray(d["recent_actions"]) &&
                    d["recent_actions"].map((v, i) => {
                      const a = v as Record<string, unknown>;
                      return (
                        <div key={i} className="flex flex-wrap items-center gap-3 py-3">
                          <span
                            className={`status-badge ${a["state"] === "Recommendation" ? "ai" : a["state"] === "Approved action" ? "good" : ""}`}
                          >
                            {text(a["state"])}
                          </span>
                          <p className="text-xs">{text(a["text"])}</p>
                        </div>
                      );
                    })}
                </div>
                {tab === "Versions" && (
                  <div className="border-y py-4">
                    <h4 className="mb-3 text-xs font-semibold">Approved instruction history</h4>
                    {Array.isArray(d["versions"]) &&
                      d["versions"].map((v, i) => {
                        const x = v as Record<string, unknown>;
                        return (
                          <div key={i} className="mb-3">
                            <p className="text-xs">
                              Version {text(x["version"])}, {text(x["approval"])}
                            </p>
                            <Button
                              className="mt-2"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                onForm({
                                  module: "ai",
                                  record: {
                                    ...record,
                                    details: JSON.parse(
                                      JSON.stringify({ ...d, instructions: x["instructions"] }),
                                    ) as CommandRecord["details"],
                                  },
                                  status: "Draft",
                                })
                              }
                            >
                              Restore as draft for review
                            </Button>
                          </div>
                        );
                      })}
                  </div>
                )}
              </>
            )}
            {record.module === "templates" && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-xs">
                    Sample name
                    <input
                      className="form-input mt-2"
                      value={sample}
                      onChange={(e) => setSample(e.target.value)}
                    />
                  </label>
                  <label className="text-xs">
                    Sample service
                    <input
                      className="form-input mt-2"
                      value={service}
                      onChange={(e) => setService(e.target.value)}
                    />
                  </label>
                </div>
                <p className="whitespace-pre-wrap border-y py-5 text-sm">{preview.preview}</p>
                {preview.missing.length > 0 && (
                  <p className="text-xs text-destructive">
                    Missing personalization: {preview.missing.join(", ")}
                  </p>
                )}
                <p className="text-xs">
                  Business: {record.approval_state}, Provider:{" "}
                  {text(d["provider_approval"], "Awaiting provider approval.")}
                </p>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => edit("Active")}>
                    Activate approved version
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => edit("Archived")}>
                    Archive
                  </Button>
                </div>
              </>
            )}
            {record.module === "calls" && (
              <>
                <h3 className="text-sm font-semibold">Transcript</h3>
                <p className="whitespace-pre-wrap text-xs leading-6">
                  {transcript?.id === record.id
                    ? transcript.text
                    : text(d["transcript"], "Full transcript has not been loaded.")}
                </p>
                {!test &&
                  record.source === "ElevenLabs" &&
                  !record.is_demo &&
                  d["provider_event_type"] === "post_call_transcription" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="my-2"
                      disabled={transcript?.id === record.id && transcript.loading === true}
                      onClick={() => {
                        const id = record.id;
                        setTranscript({ id, text: "Loading transcript…", loading: true });
                        void transcriptFn({ data: { id } }).then(
                          (result) =>
                            setTranscript({
                              id,
                              text:
                                result.transcript ?? "No transcript has been saved for this call.",
                            }),
                          () =>
                            setTranscript({
                              id,
                              text: "The transcript could not be loaded. Try again.",
                            }),
                        );
                      }}
                    >
                      Load transcript
                    </Button>
                  )}
                <section className="ai-summary rounded-md p-4">
                  <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold text-primary">
                    <Sparkles size={14} />
                    AI-generated summary
                  </h3>
                  <p className="text-xs leading-6">
                    {text(d["ai_summary"], "No AI summary available.")}
                  </p>
                </section>
              </>
            )}
            {record.module === "retention" && (
              <div className="border-y py-4">
                <h3 className="mb-3 text-sm font-semibold">Communication eligibility</h3>
                <p className="text-xs">
                  {eligible?.eligible
                    ? "Eligible for review — approval and provider connection still required"
                    : (eligible?.reasons.join(", ") ?? "Customer permission unavailable")}
                </p>
                <p className="mt-3 text-xs text-muted-foreground">
                  The same consent and frequency controls as Campaigns apply again immediately
                  before sending.
                </p>
                <Button
                  className="mt-4"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (record.approval_state !== "Approved") {
                      setNotice("An approved sequence and approved content are required.");
                      return;
                    }
                    edit();
                  }}
                >
                  Enroll in approved sequence
                </Button>
              </div>
            )}
            <dl className="grid gap-5 sm:grid-cols-2">
              {Object.entries(d)
                .filter(([k]) => !hidden.has(k))
                .map(([k, v]) => (
                  <div key={k} className="min-w-0 border-b pb-3">
                    <dt className="mb-2 text-xs capitalize text-muted-foreground">
                      {k.replaceAll("_", " ")}
                    </dt>
                    <dd className="whitespace-pre-wrap break-words text-xs leading-6">{text(v)}</dd>
                  </div>
                ))}
            </dl>
            {text(d["notes"], "") && (
              <section className="border-y border-dashed bg-muted p-4">
                <h3 className="mb-2 text-xs font-semibold">
                  INTERNAL NOTES, NOT CUSTOMER MESSAGES
                </h3>
                <p className="whitespace-pre-wrap text-xs">{text(d["notes"])}</p>
              </section>
            )}
          </div>
        )}
        {ai.error && (
          <p role="alert" className="text-xs text-destructive">
            {ai.error}
          </p>
        )}
        {record.module === "calls" && recording.state === "ready" && (
          <div className="border-y py-3">
            <audio
              controls
              preload="metadata"
              src={recording.url}
              className="w-full"
              aria-label="Call recording"
              onError={() =>
                setRecording({
                  state: "error",
                  url: "",
                  message: "The recording could not be played or its link expired.",
                })
              }
            />
          </div>
        )}
        {record.module === "calls" && recording.state === "error" && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 border-y py-3 text-xs text-destructive"
          >
            <span className="min-w-0">{recording.message}</span>
            <Button size="sm" variant="outline" onClick={() => void loadRecording()}>
              <RotateCcw />
              Try again
            </Button>
          </div>
        )}
        {notice && (
          <p role="status" className="border-y py-3 text-xs text-primary">
            {notice}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
