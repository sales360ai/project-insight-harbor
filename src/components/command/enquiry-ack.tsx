import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CommandRecord } from "@/lib/command-model";
import { ENQUIRY_ACK_TEMPLATE_ID, isWebsiteTestEnquiry } from "@/lib/enquiry-ack-model";
import { previewEnquiryAcknowledgement } from "@/lib/enquiry-ack.functions";
import { emailPreviewDocument } from "@/lib/message-templates-model";
import { useWorkspace } from "./workspace";

/** Administrators only: previews the Enquiry Received email for one Test website enquiry. It cannot send. */
export function EnquiryAckCheck({ records }: { records: CommandRecord[] }) {
  const { workspace } = useWorkspace();
  const enquiries = useMemo(() => records.filter(isWebsiteTestEnquiry).slice(0, 50), [records]);
  const [id, setId] = useState("");
  const fn = useServerFn(previewEnquiryAcknowledgement);
  const check = useMutation({ mutationFn: (enquiry_id: string) => fn({ data: { enquiry_id } }) });
  if (!workspace?.roles.some((r) => r.role === "Super Admin")) return null;
  const chosen = id || enquiries[0]?.id || "";
  const r = check.data;
  return (
    <section aria-label="Website enquiry acknowledgement check" className="panel mt-4 p-5">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <ShieldCheck className="size-4 text-primary" />
        Website enquiry acknowledgement · acceptance check
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Previews Brevo template #{ENQUIRY_ACK_TEMPLATE_ID} (Enquiry Received) with the details of
        one Test website enquiry. Administrators with two-step verification only. Nothing is sent.
      </p>
      {enquiries.length ? (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="grid min-w-0 flex-1 gap-1 text-xs">
            Test website enquiry
            <select
              className="h-11 min-w-0 rounded-md border bg-background px-3 text-sm"
              value={chosen}
              onChange={(e) => {
                setId(e.target.value);
                check.reset();
              }}
            >
              {enquiries.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.reference} · {e.title}
                </option>
              ))}
            </select>
          </label>
          <Button
            className="min-h-11"
            disabled={!chosen || check.isPending}
            onClick={() => check.mutate(chosen)}
          >
            {check.isPending ? "Checking…" : "Check preview"}
          </Button>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">No Test website enquiry to check yet.</p>
      )}
      {check.isError && (
        <p
          role="alert"
          className="mt-3 rounded-md border border-destructive/30 p-3 text-sm text-destructive"
        >
          {check.error instanceof Error ? check.error.message : "The check could not run."}
        </p>
      )}
      {r && (
        <div role="status" className="mt-4 space-y-3 border-t pt-4 text-sm">
          <p className="flex flex-wrap items-center gap-2">
            <span className={`status-badge ${r.state === "Preview ready" ? "good" : ""}`}>
              {r.state}
            </span>
            <span className="status-badge">Staff dispatch: not enabled</span>
            <span className="text-xs text-muted-foreground">
              {r.enquiryReference} · {r.delivery}
            </span>
          </p>
          {r.reasons.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-destructive">
              {r.reasons.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          {r.template && (
            <p className="text-xs">
              Template: <span className="font-medium">{r.template.name}</span> · ID {r.template.id}{" "}
              · {r.template.status}
            </p>
          )}
          {r.subject !== null && (
            <p className="text-xs">
              <span className="text-muted-foreground">Subject: </span>
              <span className="font-semibold [overflow-wrap:anywhere]">{r.subject}</span>
            </p>
          )}
          {r.html && (
            <iframe
              title="Acknowledgement preview"
              sandbox=""
              referrerPolicy="no-referrer"
              srcDoc={emailPreviewDocument(r.html)}
              className="h-96 w-full rounded-md border bg-white"
            />
          )}
          {r.notes.map((x) => (
            <p key={x} className="text-xs text-muted-foreground">
              {x}
            </p>
          ))}
          <div className="rounded-md bg-secondary p-3 text-xs">
            <p className="font-medium">
              Before any staff dispatch · staff recipient{" "}
              {r.staffDispatch.recipientConfigured ? "configured" : "not configured"}
            </p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
              {r.staffDispatch.blockers.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
