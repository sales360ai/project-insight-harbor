import { useState } from "react";
import {
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Send,
  Pause,
  Search,
  Sparkles,
  FileText,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import {
  campaignSteps,
  knowledgeSteps,
  segments,
  segmentCustomers,
  eligibility,
  personalize,
} from "@/lib/engagement-model";
import { checkCommunication, requestEngagementApproval, processKnowledgeSource } from "@/lib/engagement.functions";
import { detailsOf, text } from "@/lib/sales-model";
import type { CommandRecord } from "@/lib/command-model";
import { toast } from "sonner";
import { useEngagementAi } from "./use-engagement-ai";
export function StepBar({
  steps,
  step,
  onStep,
}: {
  steps: string[];
  step: number;
  onStep: (n: number) => void;
}) {
  return (
    <div className="mb-6 flex w-full min-w-0 max-w-full flex-wrap gap-y-1 border-b pb-3">
      {steps.map((name, i) => (
        <Button
          key={name}
          variant="ghost"
          size="sm"
          className={`shrink-0 text-xs ${step === i ? "bg-accent text-primary" : "text-muted-foreground"}`}
          onClick={() => onStep(i)}
        >
          <span className="mr-1 flex size-5 items-center justify-center rounded-full border text-xs">
            {i + 1}
          </span>
          {name}
          {i < steps.length - 1 && <ArrowRight size={12} />}
        </Button>
      ))}
    </div>
  );
}
export function CampaignFlow({
  record,
  records,
  test,
  onEdit,
  onRefresh,
}: {
  record: CommandRecord;
  records: CommandRecord[];
  test: boolean;
  onEdit: (updates?: Record<string, unknown>) => void;
  onRefresh?: () => Promise<void>;
}) {
  const d = detailsOf(record);
  const [step, setStep] = useState(0);
  const [segment, setSegment] = useState(text(d["segment"], segments[0]));
  const [content, setContent] = useState(text(d["content"], ""));
  const [channel, setChannel] = useState(text(d["channel"], "Email"));
  const [service, setService] = useState(text(d["service"], ""));
  const [stage, setStage] = useState(text(d["pipeline_stage"], ""));
  const [source, setSource] = useState(text(d["customer_source"], ""));
  const [purpose, setPurpose] = useState(text(d["purpose"], "Service interest follow-up"));
  const [result, setResult] = useState("");
  const ai = useEngagementAi(test);
  const check = useServerFn(checkCommunication);
  const request = useServerFn(requestEngagementApproval);
  const candidates = segmentCustomers(records, segment, service, stage, source);
  const evaluated = candidates.map((c) => ({
    customer: c,
    ...eligibility(c, records, channel, Date.now(), purpose === "Qualified follow-up"),
  }));
  const included = evaluated.filter((c) => c.eligible);
  const sample = included[0]?.customer;
  const preview = personalize(content, {
    name: sample?.title ?? "",
    service,
    company: sample?.company ?? "",
  });
  const changed =
    segment !== text(d["segment"], segments[0]) ||
    content !== text(d["content"], "") ||
    channel !== text(d["channel"], "Email") ||
    service !== text(d["service"], "") ||
    stage !== text(d["pipeline_stage"], "") ||
    source !== text(d["customer_source"], "") ||
    purpose !== text(d["purpose"], "Service interest follow-up");
  const act = async (action: string) => {
    if (changed) {
      setResult(
        "Save the reviewed audience and content before requesting approval, testing or sending.",
      );
      return;
    }
    if (test) {
      setResult(
        "Test activity — not sent to a customer. Staff sign-in and a connected provider are required.",
      );
      return;
    }
    try {
      if (action === "approval") {
        await request({ data: { id: record.id } });
        await onRefresh?.();
        setResult("Approval requested — nothing sent.");
      } else {
        const r = await check({ data: { id: record.id, testContacts: action === "test" } });
        setResult(r.error);
      }
    } catch (e) {
      setResult(e instanceof Error ? e.message : "Unable to proceed.");
    }
  };
  return (
    <div>
      <StepBar steps={campaignSteps} step={step} onStep={setStep} />
      <div className="min-h-72">
        {step === 0 && (
          <section>
            <h3 className="mb-4 text-lg font-semibold">Campaign purpose</h3>
            <label className="text-xs">
              Purpose
              <select
                className="form-input mt-2 max-w-lg"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
              >
                {[
                  "Service interest follow-up",
                  "Qualified follow-up",
                  "Post-purchase follow-up",
                  "Customer reactivation",
                ].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label className="mt-4 block text-xs">
              Channel
              <select
                className="form-input mt-2 max-w-lg"
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
              >
                <option>Email</option>
                <option>WhatsApp</option>
                <option>SMS replies</option>
              </select>
            </label>
            <p className="mt-5 text-xs text-muted-foreground">
              Bulk voice calling requires separate approval and scope. It is not enabled by campaign
              approval.
            </p>
          </section>
        )}
        {step === 1 && (
          <section>
            <h3 className="mb-4 text-lg font-semibold">Eligible customers</h3>
            <select
              aria-label="Campaign segment"
              className="form-input mb-4"
              value={segment}
              onChange={(e) => setSegment(e.target.value)}
            >
              {segments.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <div className="mb-4 grid gap-3 sm:grid-cols-3">
              {[
                ["Selected service", service, setService],
                ["Pipeline stage", stage, setStage],
                ["Customer source", source, setSource],
              ].map(([label, value, set]) => (
                <label key={label as string} className="text-xs">
                  {label as string}
                  <input
                    className="form-input mt-2"
                    value={value as string}
                    onChange={(e) => (set as (v: string) => void)(e.target.value)}
                  />
                </label>
              ))}
            </div>
            <div className="mb-4 flex gap-4 text-sm">
              <strong>{included.length} eligible</strong>
              <span className="text-muted-foreground">
                {evaluated.length - included.length} excluded
              </span>
            </div>
            <div className="divide-y">
              {evaluated.map((c) => (
                <div
                  key={c.customer.id}
                  className="flex flex-wrap justify-between gap-2 py-3 text-xs"
                >
                  <span>
                    {c.customer.title}, {c.customer.reference}
                  </span>
                  <span className={c.eligible ? "text-primary" : "text-destructive"}>
                    {c.eligible ? "Eligible" : c.reasons.join(", ")}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
        {step === 2 && (
          <section>
            <h3 className="mb-4 text-lg font-semibold">Prepare content</h3>
            <textarea
              aria-label="Campaign content"
              className="form-input min-h-40"
              value={content}
              maxLength={20000}
              onChange={(e) => setContent(e.target.value)}
            />
            <div className="mt-3 flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={ai.busy}
                onClick={() => {
                  void ai
                    .run(
                      record.id,
                      "draft",
                      "Prepare a campaign draft for the saved purpose and segment. Use personalization fields and do not make commercial promises.",
                    )
                    .then((r) => {
                      if (r) setContent(r.text);
                    });
                }}
              >
                <Sparkles />
                Generate AI draft
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  onEdit({
                    purpose,
                    channel,
                    segment,
                    service,
                    pipeline_stage: stage,
                    customer_source: source,
                    content,
                  })
                }
              >
                <FileText />
                Save content changes
              </Button>
            </div>
          </section>
        )}
        {step === 3 && (
          <section>
            <h3 className="mb-4 text-lg font-semibold">Preview</h3>
            <p className="mb-3 text-xs text-muted-foreground">
              {sample?.title ?? "No eligible sample recipient"}, {channel}
            </p>
            <p className="whitespace-pre-wrap border-y py-6 text-sm">
              {preview.preview || "No content prepared."}
            </p>
            {preview.missing.length > 0 && (
              <p className="mt-3 text-xs text-destructive">
                Missing personalization: {preview.missing.join(", ")}
              </p>
            )}
            <Button size="sm" variant="outline" className="mt-4" onClick={() => void act("test")}>
              Test with approved contacts
            </Button>
          </section>
        )}
        {step === 4 && (
          <section>
            <h3 className="mb-4 text-lg font-semibold">Obtain approval</h3>
            <span className="status-badge">{record.approval_state}</span>
            <p className="my-5 text-sm">
              {record.approval_state === "Approved"
                ? "Approved — not yet sent."
                : "Content and recipient scope require business review."}
            </p>
            {channel === "WhatsApp" && (
              <p className="mb-5 text-xs text-muted-foreground">
                Awaiting provider approval. Internal approval never replaces Meta template approval.
              </p>
            )}
            <Button size="sm" onClick={() => void act("approval")}>
              <ShieldCheck />
              Request approval
            </Button>
          </section>
        )}
        {step === 5 && (
          <section>
            <h3 className="mb-4 text-lg font-semibold">Send / Schedule</h3>
            <p className="mb-5 text-xs text-muted-foreground">
              Consent, frequency limits, purchase and takeover events are checked again immediately
              before every send.
            </p>
            <p className="mb-4 text-sm">Integration not connected.</p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => void act("send")}
                disabled={!included.length || preview.missing.length > 0}
              >
                <Send />
                Check & send
              </Button>
              <Button size="sm" variant="outline" onClick={() => void act("schedule")}>
                Check & schedule
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  onEdit({
                    purpose,
                    channel,
                    segment,
                    service,
                    pipeline_stage: stage,
                    customer_source: source,
                    content,
                  })
                }
              >
                <Pause />
                Pause / cancel future sends
              </Button>
            </div>
          </section>
        )}
        {step === 6 && (
          <section>
            <h3 className="mb-4 text-lg font-semibold">Monitor</h3>
            <dl className="grid gap-5 sm:grid-cols-3">
              {[
                ["Execution", record.execution_state],
                ["Provider delivery", record.delivery_state],
                ["Progress", text(d["sending_progress"], "Not started")],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-muted-foreground">{k}</dt>
                  <dd className="mt-2 text-sm">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-8 text-xs text-muted-foreground">
              No provider-confirmed sends or linked reply outcomes.
            </p>
            <Button
              className="mt-4"
              size="sm"
              variant="outline"
              onClick={() => setResult("No provider failure reports are available.")}
            >
              <Search />
              Review failures / outcomes
            </Button>
          </section>
        )}
      </div>
      {ai.error && (
        <p role="alert" className="my-3 text-xs text-destructive">
          {ai.error}
        </p>
      )}
      {changed && (
        <p className="my-3 text-xs text-primary">
          Unsaved preview changes — save before approval or sending.
        </p>
      )}
      {result && (
        <p role="status" className="my-4 border-y py-3 text-xs text-primary">
          {result}
        </p>
      )}
      <div className="mt-6 flex justify-between border-t pt-4">
        <Button size="sm" variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>
          <ArrowLeft />
          Back
        </Button>
        <Button size="sm" disabled={step === 6} onClick={() => setStep(step + 1)}>
          Continue
          <ArrowRight />
        </Button>
      </div>
    </div>
  );
}
export function KnowledgeFlow({
  record,
  records,
  test,
  onEdit,
  onRequest,
}: {
  record: CommandRecord;
  records: CommandRecord[];
  test: boolean;
  onEdit: () => void;
  onRequest: () => void;
}) {
  const ai = useEngagementAi(test);
  const processSource = useServerFn(processKnowledgeSource);
  const [processed, setProcessed] = useState<CommandRecord | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [step, setStep] = useState(0);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const d = detailsOf(processed ?? record);
  const sources = records.filter(
    (r) =>
      r.module === "knowledge" &&
      r.status === "Published" &&
      r.approval_state === "Approved" &&
      detailsOf(r)["private_customer_data"] !== true,
  );
  return (
    <div>
      <StepBar steps={knowledgeSteps} step={step} onStep={setStep} />
      <div className="min-h-64">
        <h3 className="mb-5 text-lg font-semibold">{knowledgeSteps[step]}</h3>
        {step === 0 && (
          <>
            <p className="mb-4 text-sm">
              {text(d["file_name"], record.title)}, {text(d["file_type"], "Text")}
            </p>
            <p className="mb-4 text-xs text-muted-foreground">
              Private file access, uploading never approves content.
            </p>
            <Button size="sm" onClick={onEdit}>
              Enter / upload source
            </Button>
          </>
        )}
        {step === 1 && (
          <>
            <span className="status-badge">
              {text(d["processing_status"], "Awaiting processing connection")}
            </span>
            <p className="my-5 whitespace-pre-wrap text-sm">
              {text(d["extracted_content"] || d["content"], "No extracted content available.")}
            </p>
            <Button
              size="sm"
              variant="outline"
              disabled={test || extracting || !["Submitted", "Draft"].includes(record.status)}
              onClick={async () => {
                setExtracting(true);
                try {
                  setProcessed(await processSource({data: {id: record.id}}));
                  toast.success("Source extracted and ready for review.");
                } catch (cause) {
                  toast.error(cause instanceof Error ? cause.message : "Extraction failed.");
                } finally {
                  setExtracting(false);
                }
              }}
            >
              {extracting ? "Extracting source…" : "Process source"}
            </Button>
          </>
        )}
        {step === 2 && (
          <>
            <p className="mb-5 whitespace-pre-wrap text-sm">
              {text(d["content"] ?? d["extracted_content"], "No content to review.")}
            </p>
            <Button size="sm" variant="outline" onClick={onEdit}>
              Correct content / request changes
            </Button>
            {d["private_customer_data"] === true && (
              <p className="mt-4 text-xs text-destructive">
                Private customer information — explicit publication review required.
              </p>
            )}
          </>
        )}
        {step === 3 && (
          <>
            <p className="mb-4 text-sm">Business approval: {record.approval_state}</p>
            <Button size="sm" onClick={onRequest}>
              <ShieldCheck />
              Request approval
            </Button>
          </>
        )}
        {step === 4 && (
          <>
            <p className="mb-5 text-sm">
              Publication:{" "}
              {record.status === "Published" ? "Published, approved source" : "Not published"}
            </p>
            <p className="mb-5 text-xs text-muted-foreground">
              Approval and publication are separate. Private content needs explicit publication
              consent.
            </p>
            <Button size="sm" onClick={onEdit}>
              Publish approved / retire source
            </Button>
          </>
        )}
        {step === 5 && (
          <>
            <label className="block text-xs">
              Sample question
              <input
                className="form-input mt-2"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
            </label>
            <Button
              className="mt-4"
              size="sm"
              onClick={() => {
                void ai.run(record.id, "knowledge", question).then((r) => {
                  if (r) setAnswer(r.text);
                });
              }}
              disabled={!question.trim() || ai.busy}
            >
              <Sparkles />
              Test question
            </Button>
            <p role="status" className="my-4 text-xs">
              {answer}
            </p>
            {ai.error && (
              <p role="alert" className="my-3 text-xs text-destructive">
                {ai.error}
              </p>
            )}
            <h4 className="mb-3 text-xs font-semibold">
              Eligible approved sources, not a claim of answer citations
            </h4>
            {sources.map((s) => (
              <p key={s.id} className="mb-2 text-xs text-primary">
                {s.reference}, {s.title}
              </p>
            ))}
            {test && (
              <p className="mt-4 text-xs text-muted-foreground">Synthetic Test sources only.</p>
            )}
          </>
        )}
      </div>
      <div className="mt-5 flex justify-between border-t pt-4">
        <Button size="sm" variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>
          <ArrowLeft />
          Back
        </Button>
        <Button size="sm" disabled={step === 5} onClick={() => setStep(step + 1)}>
          Continue
          <ArrowRight />
        </Button>
      </div>
    </div>
  );
}
