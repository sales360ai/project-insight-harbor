import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw, Send, Eye, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { CommandRecord } from "@/lib/command-model";
import {
  emailPreviewDocument,
  evaluateTemplateTest,
  TEST_NOT_SENT,
  type ProviderTemplate,
  type TemplateChannel,
} from "@/lib/message-templates-model";
import {
  listProviderTemplates,
  recordTemplateTest,
  type TemplateTestResult,
} from "@/lib/message-templates.functions";
import { useWorkspace } from "./workspace";
import { EnquiryAckCheck } from "./enquiry-ack";

const channels: TemplateChannel[] = ["WhatsApp", "Email"];
const followupModules = [
  "tasks",
  "retention",
  "leads",
  "pipeline",
  "support",
  "quotations",
  "appointments",
];

export function useProviderTemplates(channel: TemplateChannel, enabled: boolean) {
  const fn = useServerFn(listProviderTemplates);
  return useQuery({
    queryKey: ["provider-templates", channel],
    queryFn: () => fn({ data: { channel } }),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}
export function useCanSendTemplates() {
  const { workspace } = useWorkspace();
  return !!workspace?.permissions.some((p) => p.module === "inbox" && p.actions.includes("send"));
}

function TemplateBody({ t }: { t: ProviderTemplate }) {
  return (
    <div className="space-y-3 text-xs">
      {t.subject !== null && (
        <p>
          <span className="text-muted-foreground">Subject: </span>
          <span className="font-semibold [overflow-wrap:anywhere]">{t.subject}</span>
        </p>
      )}
      {t.html ? (
        <iframe
          title={`Preview of ${t.name}`}
          sandbox=""
          referrerPolicy="no-referrer"
          srcDoc={emailPreviewDocument(t.html)}
          className="h-96 w-full rounded-md border bg-white"
        />
      ) : (
        <p className="whitespace-pre-wrap rounded-md bg-secondary p-3 leading-5 [overflow-wrap:anywhere]">
          {t.body || "This template has no body text."}
        </p>
      )}
      {t.footer && <p className="text-muted-foreground">Footer: {t.footer}</p>}
      {t.buttons.length > 0 && (
        <p className="flex flex-wrap gap-1">
          {t.buttons.map((b) => (
            <span key={b} className="status-badge">
              {b}
            </span>
          ))}
        </p>
      )}
      {t.unsupported && <p className="text-destructive">{t.unsupported}</p>}
    </div>
  );
}

/** Message Templates page: live provider catalogue for staff, an explicit sample notice for the public demo. */
export function ProviderTemplates({ test, records }: { test: boolean; records: CommandRecord[] }) {
  const [channel, setChannel] = useState<TemplateChannel>("WhatsApp");
  const [open, setOpen] = useState<string | null>(null);
  const [use, setUse] = useState<ProviderTemplate | null>(null);
  const canSend = useCanSendTemplates();
  const q = useProviderTemplates(channel, !test);
  const list = q.data?.templates ?? [];
  const error = q.isError
    ? q.error instanceof Error
      ? q.error.message
      : "Templates could not be loaded."
    : (q.data?.error ?? null);
  return (
    <section aria-label="Provider templates" className="mb-6">
      <div
        role="tablist"
        aria-label="Template channels"
        className="mb-4 flex flex-wrap gap-1 border-b"
      >
        {channels.map((c) => (
          <Button
            key={c}
            size="sm"
            variant="ghost"
            role="tab"
            aria-selected={channel === c}
            className={channel === c ? "bg-accent text-primary" : ""}
            onClick={() => {
              setChannel(c);
              setOpen(null);
            }}
          >
            {c}
          </Button>
        ))}
      </div>
      {test ? (
        <p role="status" className="panel p-5 text-sm text-muted-foreground">
          Sample view.{" "}
          {channel === "WhatsApp"
            ? "WhatsApp templates approved by Meta"
            : "Email templates saved in Brevo"}{" "}
          are loaded only for signed-in staff, so none are shown here. The sample drafts below are
          not provider templates.
        </p>
      ) : (
        <div className="panel p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-sm">
              {q.isFetching
                ? "Loading templates from the provider…"
                : error
                  ? "Templates unavailable"
                  : channel === "WhatsApp"
                    ? `${list.length} approved ${list.length === 1 ? "template" : "templates"} from Meta · ${q.data?.total ?? 0} on the account`
                    : `${list.length} saved email ${list.length === 1 ? "template" : "templates"} from Brevo`}
              {q.data?.fetchedAt && !q.isFetching && (
                <span className="ml-2 text-xs text-muted-foreground">
                  Read {new Date(q.data.fetchedAt).toLocaleTimeString("en-IN")}
                </span>
              )}
            </p>
            <Button
              size="sm"
              variant="outline"
              disabled={q.isFetching}
              onClick={() => void q.refetch()}
            >
              <RefreshCw />
              Refresh
            </Button>
          </div>
          {error && !q.isFetching && (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 p-3 text-sm text-destructive"
            >
              {error}
            </p>
          )}
          {!error && !q.isFetching && !list.length && (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {channel === "WhatsApp"
                ? "No template on this WhatsApp Business account is approved by Meta yet."
                : "No email templates are saved in Brevo."}
            </p>
          )}
          {list.length > 0 && (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Template</th>
                    <th>Provider ID</th>
                    <th>Provider status</th>
                    <th>{channel === "WhatsApp" ? "Language" : "Updated"}</th>
                    <th>Variables</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {list.map((t) => (
                    <tr key={t.id}>
                      <td data-label="Template" className="min-w-52">
                        <p className="font-medium [overflow-wrap:anywhere]">{t.name}</p>
                        {t.category && (
                          <p className="mt-1 text-xs text-muted-foreground">{t.category}</p>
                        )}
                        {t.subject && (
                          <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                            Subject: {t.subject}
                          </p>
                        )}
                      </td>
                      <td data-label="Provider ID" className="[overflow-wrap:anywhere]">
                        {t.id}
                      </td>
                      <td data-label="Provider status">
                        <span className={`status-badge ${t.sendable ? "good" : ""}`}>
                          {t.status}
                        </span>
                      </td>
                      <td data-label={channel === "WhatsApp" ? "Language" : "Updated"}>
                        {channel === "WhatsApp"
                          ? (t.language ?? "Not reported")
                          : t.updatedAt
                            ? new Date(t.updatedAt).toLocaleDateString("en-IN")
                            : "Not reported"}
                      </td>
                      <td data-label="Variables">
                        {t.variables.length ? t.variables.join(", ") : "None"}
                      </td>
                      <td>
                        <span className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            aria-expanded={open === t.id}
                            onClick={() => setOpen(open === t.id ? null : t.id)}
                          >
                            <Eye />
                            {open === t.id ? "Hide preview" : "Preview"}
                          </Button>
                          {canSend && (
                            <Button size="sm" onClick={() => setUse(t)}>
                              <Send />
                              Use for a customer
                            </Button>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {open && list.some((t) => t.id === open) && (
            <div className="mt-4 border-t pt-4">
              <TemplateBody t={list.find((t) => t.id === open)!} />
            </div>
          )}
          <p className="mt-4 text-xs text-muted-foreground">
            Read-only provider list. Statuses come from {channel === "WhatsApp" ? "Meta" : "Brevo"};
            internal approval never replaces them. {TEST_NOT_SENT}
          </p>
        </div>
      )}
      {!test && channel === "Email" && <EnquiryAckCheck records={records} />}
      {use && (
        <TemplateMessageDialog records={records} template={use} onClose={() => setUse(null)} />
      )}
    </section>
  );
}

/** One provider template for one existing customer: variables, checks, confirmation, then a recorded Test result. Nothing is sent. */
export function TemplateMessageDialog({
  records,
  template,
  customer,
  followup,
  onClose,
}: {
  records: CommandRecord[];
  template?: ProviderTemplate;
  customer?: CommandRecord;
  followup?: CommandRecord;
  onClose: () => void;
}) {
  const [channel, setChannel] = useState<TemplateChannel>(template?.channel ?? "WhatsApp");
  const q = useProviderTemplates(channel, !template);
  const options = template ? [template] : (q.data?.templates ?? []);
  const [templateId, setTemplateId] = useState(template?.id ?? "");
  const chosen = options.find((t) => t.id === templateId);
  const customers = useMemo(
    () => records.filter((r) => r.module === "customers" && !r.is_demo),
    [records],
  );
  const [customerId, setCustomerId] = useState(customer?.id ?? "");
  const person = customer ?? customers.find((c) => c.id === customerId);
  const followups = useMemo(
    () =>
      person
        ? records.filter(
            (r) =>
              !r.is_demo &&
              r.customer_key === person.customer_key &&
              followupModules.includes(r.module),
          )
        : [],
    [records, person],
  );
  const [followupId, setFollowupId] = useState(followup?.id ?? "");
  const [values, setValues] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [result, setResult] = useState<TemplateTestResult | null>(null);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const save = useServerFn(recordTemplateTest);
  const cache = useQueryClient();
  const check =
    chosen && person
      ? evaluateTemplateTest({ template: chosen, customer: person, records, values })
      : null;
  const changed = () => {
    setConfirm(false);
    setResult(null);
    setFailure("");
    setRequestKey(crypto.randomUUID());
  };
  const submit = async () => {
    if (!chosen || !person || !confirm) return;
    setBusy(true);
    setFailure("");
    try {
      setResult(
        await save({
          data: {
            channel: chosen.channel,
            template_id: chosen.id,
            customer_id: person.id,
            followup_id: followupId || null,
            variables: values,
            confirm: true,
            request_key: requestKey,
          },
        }),
      );
      await cache.invalidateQueries({ queryKey: ["sales-history"] });
    } catch (e) {
      setFailure(
        e instanceof Error ? e.message : "Could not record the Test result. Nothing was sent.",
      );
    }
    setBusy(false);
  };
  const catalogueError =
    !template &&
    (q.isError
      ? q.error instanceof Error
        ? q.error.message
        : "Templates could not be loaded."
      : q.data?.error);
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="command-dialog max-w-2xl">
        <DialogTitle>Template follow-up</DialogTitle>
        <DialogDescription>
          One provider template for one existing customer. {TEST_NOT_SENT}
        </DialogDescription>
        <div className="space-y-4 text-sm">
          {!template && (
            <>
              <div role="radiogroup" aria-label="Channel" className="flex gap-2">
                {channels.map((c) => (
                  <Button
                    key={c}
                    size="sm"
                    role="radio"
                    aria-checked={channel === c}
                    variant={channel === c ? "default" : "outline"}
                    onClick={() => {
                      setChannel(c);
                      setTemplateId("");
                      setValues({});
                      changed();
                    }}
                  >
                    {c}
                  </Button>
                ))}
              </div>
              {catalogueError ? (
                <p role="alert" className="text-destructive">
                  {catalogueError}
                </p>
              ) : (
                <label className="block text-xs">
                  {channel === "WhatsApp"
                    ? "Template approved by Meta"
                    : "Email template saved in Brevo"}
                  <select
                    className="form-input mt-2"
                    value={templateId}
                    disabled={q.isFetching}
                    onChange={(e) => {
                      setTemplateId(e.target.value);
                      setValues({});
                      changed();
                    }}
                  >
                    <option value="">
                      {q.isFetching
                        ? "Loading templates…"
                        : options.length
                          ? "Select template"
                          : "No templates available"}
                    </option>
                    {options.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                        {t.language ? `, ${t.language}` : ""} ({t.status})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          {chosen && (
            <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {chosen.provider} template {chosen.name}, ID {chosen.id}, status {chosen.status}
              {chosen.language ? `, language ${chosen.language}` : ""}
            </p>
          )}
          {customer ? (
            <p className="text-xs">
              Customer: <span className="font-semibold">{customer.title}</span>,{" "}
              {customer.reference}
            </p>
          ) : (
            <label className="block text-xs">
              Existing customer
              <select
                className="form-input mt-2"
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  setFollowupId("");
                  changed();
                }}
              >
                <option value="">
                  {customers.length ? "Select customer" : "No permitted Test customers"}
                </option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}, {c.reference}
                  </option>
                ))}
              </select>
            </label>
          )}
          {person && (
            <label className="block text-xs">
              Follow-up this belongs to (optional)
              <select
                className="form-input mt-2"
                value={followupId}
                onChange={(e) => {
                  setFollowupId(e.target.value);
                  changed();
                }}
              >
                <option value="">No follow-up</option>
                {followups.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.reference}, {f.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {chosen && chosen.variables.length > 0 && (
            <fieldset className="grid gap-3 sm:grid-cols-2">
              <legend className="mb-2 text-xs font-semibold">Template variables</legend>
              {chosen.variables.map((v) => (
                <label key={v} className="block text-xs">
                  Variable {v}
                  <input
                    className="form-input mt-2"
                    maxLength={1024}
                    value={values[v] ?? ""}
                    placeholder={chosen.examples[v] ? `Example: ${chosen.examples[v]}` : ""}
                    onChange={(e) => {
                      setValues({ ...values, [v]: e.target.value });
                      changed();
                    }}
                  />
                </label>
              ))}
            </fieldset>
          )}
          {check && chosen && (
            <section aria-label="Preview and checks" className="space-y-3 border-t pt-4">
              {check.subject !== null && (
                <p className="text-xs">
                  Subject:{" "}
                  <span className="font-semibold [overflow-wrap:anywhere]">{check.subject}</span>
                </p>
              )}
              <p className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md bg-secondary p-3 text-xs leading-5 [overflow-wrap:anywhere]">
                {check.preview}
              </p>
              {check.reasons.length ? (
                <ul
                  aria-label="Blocking checks"
                  className="list-disc space-y-1 pl-5 text-xs text-destructive"
                >
                  {check.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              ) : (
                <p className="flex items-center gap-2 text-xs text-primary">
                  <ShieldCheck size={14} />
                  Destination, variables, consent and template status pass.
                </p>
              )}
              <label className="flex items-start gap-2 text-xs">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4"
                  checked={confirm}
                  onChange={(e) => setConfirm(e.target.checked)}
                />
                <span>
                  I confirm this template, customer and these values. This records a Test result
                  only; no message is sent.
                </span>
              </label>
            </section>
          )}
          {failure && (
            <p role="alert" className="text-xs text-destructive">
              {failure}
            </p>
          )}
          {result && (
            <div role="status" className="rounded-md border bg-accent p-3 text-xs">
              <p className="font-semibold">
                {result.outcome === "Test validated" ? "Test validated" : "Blocked"},{" "}
                {result.reference}
                {result.repeated ? " (already recorded)" : ""}
              </p>
              {result.reasons.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {result.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-muted-foreground">
                {result.delivery_state} The result is on the activity history of the customer
                {followupId ? " and the follow-up" : ""}.
              </p>
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            <Button disabled={!check || !confirm || busy || !!result} onClick={() => void submit()}>
              <Send />
              {busy ? "Recording…" : "Validate and record Test result"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
