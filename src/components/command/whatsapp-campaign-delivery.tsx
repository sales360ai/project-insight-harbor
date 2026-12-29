import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { renderTemplate } from "@/lib/message-templates-model";
import {
  getWhatsAppTemplateDelivery,
  sendApprovedWhatsAppCampaign,
} from "@/lib/whatsapp-template-delivery.functions";
import { useProviderTemplates } from "./template-message";

export function WhatsAppCampaignDelivery({
  id,
  name,
  language,
  audienceSize,
}: {
  id: string;
  name: string;
  language: string;
  audienceSize: number;
}) {
  const send = useServerFn(sendApprovedWhatsAppCampaign);
  const read = useServerFn(getWhatsAppTemplateDelivery);
  const [review, setReview] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const catalogue = useProviderTemplates("WhatsApp", review);
  const template = catalogue.data?.templates.find(
    (item) =>
      item.name === name &&
      item.language === language &&
      item.category === "MARKETING" &&
      item.sendable &&
      !item.unsupported,
  );
  const preview = template ? renderTemplate(template, values) : null;
  const status = useQuery({
    queryKey: ["whatsapp-campaign-delivery", id],
    queryFn: () => read({ data: { ids: [id] } }),
    refetchInterval: 15000,
    retry: false,
  });
  const counts = new Map<string, number>();
  for (const row of status.data ?? []) counts.set(row.status, (counts.get(row.status) ?? 0) + 1);

  async function queue() {
    setBusy(true);
    setResult("");
    try {
      const response = await send({ data: { id, request: crypto.randomUUID(), values } });
      setResult(
        response.queued
          ? `${response.queued} message(s) queued for live delivery. Follow their Meta status below.`
          : "No new messages were queued. Check the audience’s WhatsApp permission and any previous sends.",
      );
      if (response.queued) setReview(false);
      await status.refetch();
    } catch (error) {
      setResult(error instanceof Error ? error.message : "Could not queue this WhatsApp campaign.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2">
      {audienceSize > 0 && audienceSize <= 200 ? (
        <Button size="sm" variant="outline" onClick={() => setReview(!review)}>
          {review ? "Close send review" : "Review live WhatsApp send"}
        </Button>
      ) : (
        <p className="text-xs text-muted-foreground">
          Use an explicitly selected audience of up to 200 customers for live WhatsApp sending.
        </p>
      )}
      {review && (
        <div className="space-y-2 rounded-md border p-3 text-sm">
          {catalogue.isFetching && <p>Checking the approved Meta template…</p>}
          {!catalogue.isFetching && !template && (
            <p role="alert">
              {catalogue.data?.error ?? "The approved marketing template is unavailable."}
            </p>
          )}
          {template?.variables.map((key) => (
            <label key={key} className="block">
              Template variable {key}
              <input
                className="mt-1 block w-full rounded-md border bg-background p-2"
                maxLength={1024}
                value={values[key] ?? ""}
                onChange={(event) => setValues({ ...values, [key]: event.target.value })}
              />
            </label>
          ))}
          {preview && <p className="whitespace-pre-wrap">{preview.preview}</p>}
          <p>Send to up to {audienceSize} selected customers with current WhatsApp permission.</p>
          <Button
            size="sm"
            disabled={busy || !preview || preview.missing.length > 0}
            onClick={() => void queue()}
          >
            {busy ? "Queuing…" : "Queue live WhatsApp campaign"}
          </Button>
        </div>
      )}
      {result && (
        <p role="status" className="text-sm">
          {result}
        </p>
      )}
      {status.isError && (
        <p className="text-xs text-muted-foreground">
          Live delivery status is temporarily unavailable.
        </p>
      )}
      {[...counts].map(([label, count]) => (
        <p key={label} className="text-xs">
          {count} · {label}
        </p>
      ))}
    </div>
  );
}
