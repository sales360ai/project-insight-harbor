import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Save, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  engagementFields,
  engagementStatuses,
  channels,
  segments,
  knowledgeCategories,
  knowledgeSources,
  knowledgeTargets,
  type EngagementModule,
} from "@/lib/engagement-model";
import { saveEngagement, attachKnowledgeFile, processKnowledgeSource } from "@/lib/engagement.functions";
import { getAssignableStaff } from "@/lib/sales.functions";
import { detailsOf } from "@/lib/sales-model";
import { moduleNames, type CommandRecord } from "@/lib/command-model";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "./workspace";
export type EngagementSeed = {
  module: EngagementModule;
  record?: CommandRecord | undefined;
  customer?: CommandRecord | undefined;
  related?: CommandRecord | undefined;
  status?: string | undefined;
  catalogue?: boolean;
};
export function EngagementForm({
  seed,
  records,
  test,
  onClose,
  onSaved,
}: {
  seed: EngagementSeed;
  records: CommandRecord[];
  test: boolean;
  onClose: () => void;
  onSaved: (r: CommandRecord) => void;
}) {
  const r = seed.record;
  const { user } = useWorkspace();
  const [savedId, setSavedId] = useState(r?.id);
  const [title, setTitle] = useState(r?.title ?? "");
  const [customer, setCustomer] = useState(
    r?.customer_key ?? seed.customer?.customer_key ?? seed.related?.customer_key ?? "",
  );
  const [related, setRelated] = useState(r?.related_record_id ?? seed.related?.id ?? "");
  const [owner, setOwner] = useState(r?.assigned_to ?? user?.id ?? "");
  const [status, setStatus] = useState(
    seed.status ??
      r?.status ??
      (seed.module === "knowledge"
        ? "Submitted"
        : seed.module === "inbox"
          ? "Open"
          : ["calls", "support", "retention"].includes(seed.module)
            ? "New"
            : "Draft"),
  );
  const [d, setD] = useState<Record<string, unknown>>({
    ...(r ? detailsOf(r) : {}),
    ...(!r && seed.module === "knowledge" ? { source_type: "Manual entry" } : {}),
    channel: r ? (detailsOf(r)["channel"] ?? "Email") : "Email",
    timezone: "Asia/Kolkata",
  });
  const [file, setFile] = useState<File | null>(null);
  const knowledge = seed.module === "knowledge";
  const catalogue = seed.catalogue || d["catalogue_kind"] !== undefined;
  const sourceType = d["source_type"] ?? "Manual entry";
  const targetAgents = Array.isArray(d["target_agents"]) ? d["target_agents"] : [];
  const sourceLink = sourceType === "Website" || sourceType === "Landing page";
  const sourceFile = ["Document", "Image", "Catalogue"].includes(String(sourceType));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = useServerFn(saveEngagement);
  const attach = useServerFn(attachKnowledgeFile);
  const processSource = useServerFn(processKnowledgeSource);
  const cache = useQueryClient();
  const { data: staff = [] } = useQuery({
    queryKey: ["assignable-staff"],
    queryFn: () => getAssignableStaff(),
    enabled: !test,
  });
  const put = (k: string, v: unknown) => setD((prev) => ({ ...prev, [k]: v }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (test) {
      setError("Sign in to save. Synthetic Test records are read-only.");
      return;
    }
    if (file && file.size > 20 * 1024 * 1024) {
      setError("The file must be 20 MB or smaller.");
      return;
    }
    if (knowledge && sourceFile && !file && !r && !savedId) {
      setError("Choose a source file.");
      return;
    }
    setBusy(true);
    try {
      let result = await save({
        data: {
          ...(savedId ? { id: savedId } : {}),
          module: seed.module,
          title,
          customer_key: customer || null,
          related_record_id: related || null,
          assigned_to: owner || null,
          status,
          details: catalogue ? { ...d, catalogue_kind: d["catalogue_kind"] ?? "Service" } : d,
        },
      });
      setSavedId(result.id);
      if (file && user) {
        const path = `${user.id}/${result.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        const upload = await supabase.storage
          .from("command-knowledge")
          .upload(path, file, { contentType: file.type || "application/octet-stream" });
        if (upload.error) throw new Error(`Record saved; upload failed: ${upload.error.message}`);
        await attach({
          data: {
            id: result.id,
            path,
            mime: file.type || "application/octet-stream",
            name: file.name,
          },
        });
      }
      if (knowledge && !customer && d["private_customer_data"] !== true && (sourceLink || file) && ["Submitted", "Draft"].includes(result.status)) {
        try {
          result = await processSource({data:{id:result.id}});
        } catch (cause) {
          toast.error(`Source saved. ${cause instanceof Error ? cause.message : "Extraction failed. Retry from the source record."}`);
        }
      }
      await cache.invalidateQueries();
      toast.success(
        seed.module === "knowledge"
          ? "Draft saved — not published."
          : "Record saved — no customer message sent.",
      );
      onSaved(result);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save record.");
    } finally {
      setBusy(false);
    }
  };
  const field = (k: string, label: string, type = "text") => {
    const val = d[k];
    if (type === "checkbox")
      return (
        <label key={k} className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={val === true}
            onChange={(e) => put(k, e.target.checked)}
          />
          {label}
        </label>
      );
    const options =
      type === "channel"
        ? channels
        : type === "segment"
          ? segments
          : type === "category"
            ? knowledgeCategories
            : type === "priority"
              ? ["Low", "Medium", "High", "Urgent"]
              : null;
    const formatted = Array.isArray(val)
      ? val.join(", ")
      : typeof val === "object" && val
        ? JSON.stringify(val, null, 2)
        : String(val ?? "");
    return (
      <label key={k} className={`text-xs ${type === "textarea" ? "sm:col-span-2" : ""}`}>
        {label}
        {options ? (
          <select
            className="form-input mt-2"
            value={formatted}
            onChange={(e) => put(k, e.target.value)}
          >
            {options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        ) : type === "textarea" ? (
          <textarea
            className="form-input mt-2 min-h-24"
            maxLength={20000}
            value={formatted}
            onChange={(e) => put(k, e.target.value)}
          />
        ) : (
          <input
            className="form-input mt-2"
            type={type}
            maxLength={1000}
            min={type === "number" ? 0 : undefined}
            step={type === "number" ? "0.01" : undefined}
            value={type === "datetime-local" ? formatted.slice(0, 16) : formatted}
            onChange={(e) => put(k, type === "number" ? (e.target.value ? e.target.valueAsNumber : undefined) : e.target.value)}
          />
        )}
      </label>
    );
  };
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogTitle>
          {catalogue ? (r ? "Edit product or service" : "Add product or service") : knowledge && !r ? "Submit knowledge" : `${r ? "Edit" : "New"} ${moduleNames[seed.module]}`}
        </DialogTitle>
        <DialogDescription>
          {test
            ? "Synthetic Test records, staff sign-in required to save."
            : "Changes to approved content require re-review."}
        </DialogDescription>
        <form onSubmit={submit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs sm:col-span-2">
              {catalogue ? "Product or service name" : knowledge ? "Knowledge title" : "Title"}
              <input
                className="form-input mt-2"
                required
                maxLength={300}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            {!["campaigns", "templates", "ai"].includes(seed.module) && (
              <label className="text-xs">
                Customer
                <select
                  className="form-input mt-2"
                  value={customer}
                  required={["inbox", "calls", "support", "retention"].includes(seed.module)}
                  onChange={(e) => {
                    setCustomer(e.target.value);
                    setRelated("");
                  }}
                >
                  <option value="">No customer / general knowledge</option>
                  {records
                    .filter((c) => c.module === "customers")
                    .map((c) => (
                      <option key={c.id} value={c.customer_key ?? ""}>
                        {c.title}, {c.reference}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <label className="text-xs">
              Related record
              <select
                className="form-input mt-2"
                value={related}
                onChange={(e) => setRelated(e.target.value)}
              >
                <option value="">None</option>
                {records
                  .filter(
                    (c) =>
                      c.customer_key === customer &&
                      ["leads", "pipeline", "orders", "inbox"].includes(c.module),
                  )
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.reference}, {c.title}
                    </option>
                  ))}
              </select>
            </label>
            <label className="text-xs">
              Assigned person
              <select
                className="form-input mt-2"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
              >
                <option value="">Unassigned</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs">
              Status
              <select
                className="form-input mt-2"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                {Array.from(new Set([status, ...(engagementStatuses[seed.module] ?? [])])).map(
                  (s) => (
                    <option key={s}>{s}</option>
                  ),
                )}
              </select>
            </label>
            {knowledge && <>
              <label className="text-xs">Source type
                <select className="form-input mt-2" value={String(sourceType)} onChange={e=>{setFile(null);put("source_type",e.target.value);}}>
                  {knowledgeSources.map(source=><option key={source}>{source}</option>)}
                </select>
              </label>
              {sourceLink && field("source", "Source URL", "url")}
              {catalogue && <>
                <label className="text-xs">Type
                  <select className="form-input mt-2" value={String(d["catalogue_kind"] ?? "Service")} onChange={e=>put("catalogue_kind",e.target.value)}>
                    <option>Service</option><option>Product</option>
                  </select>
                </label>
                {field("catalogue_price", "Reference price (INR)", "number")}
              </>}
              <fieldset className="rounded-md border p-3 sm:col-span-2">
                <legend className="px-1 text-xs font-semibold">Assign knowledge to agents</legend>
                <div className="flex flex-wrap gap-4">
                  {knowledgeTargets.map(agent=><label key={agent} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={targetAgents.includes(agent)} onChange={e=>put("target_agents",e.target.checked?[...targetAgents,agent]:targetAgents.filter(value=>value!==agent))}/>{agent}
                  </label>)}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Assignments are saved with the source. Agent sync is pending.</p>
              </fieldset>
            </>}
            {(engagementFields[seed.module] ?? []).filter(([key])=>!knowledge||key!=="source"||!d["source_type"]&&!sourceLink).map(([k, l, t]) => field(k, catalogue&&k==="content"?"Description and service details":l, t))}
            {field("notes", "Internal notes — never sent to customers", "textarea")}
            {field(
              "decision_reason",
              "Decision / cancellation / reopening explanation",
              "textarea",
            )}
          </div>
          {knowledge && (sourceFile || !!r && d["source_type"] === undefined) && (
            <label className="block border-y py-4 text-xs">
              <span className="mb-3 flex items-center gap-2">
                <Upload size={15} />
                Private source file, 20 MB maximum
              </span>
              <input
                type="file"
                accept={sourceType==="Image"?".jpg,.jpeg,.png,.webp":".txt,.md,.pdf,.docx,.csv,.xlsx,.jpg,.jpeg,.png,.webp"}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              <p className="mt-2 text-muted-foreground">
                Automatic extraction supports PDF, Word .docx, TXT, Markdown, CSV, XLSX, JPEG, PNG and WebP up to 5 MB.
              </p>
            </label>
          )}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={busy} type="submit">
              <Save />
              {busy ? "Saving…" : "Save draft / record"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
