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
  type EngagementModule,
} from "@/lib/engagement-model";
import { saveEngagement, attachKnowledgeFile } from "@/lib/engagement.functions";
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
    channel: r ? (detailsOf(r)["channel"] ?? "Email") : "Email",
    timezone: "Asia/Kolkata",
  });
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = useServerFn(saveEngagement);
  const attach = useServerFn(attachKnowledgeFile);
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
    setBusy(true);
    try {
      const result = await save({
        data: {
          ...(savedId ? { id: savedId } : {}),
          module: seed.module,
          title,
          customer_key: customer || null,
          related_record_id: related || null,
          assigned_to: owner || null,
          status,
          details: d,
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
            value={type === "datetime-local" ? formatted.slice(0, 16) : formatted}
            onChange={(e) => put(k, e.target.value)}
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
          {r ? "Edit" : "New"} {moduleNames[seed.module]}
        </DialogTitle>
        <DialogDescription>
          {test
            ? "Synthetic Test records · staff sign-in required to save."
            : "Changes to approved content require re-review."}
        </DialogDescription>
        <form onSubmit={submit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs sm:col-span-2">
              Title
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
                        {c.title} · {c.reference}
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
                      {c.reference} · {c.title}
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
            {(engagementFields[seed.module] ?? []).map(([k, l, t]) => field(k, l, t))}
            {field("notes", "Internal notes — never sent to customers", "textarea")}
            {field(
              "decision_reason",
              "Decision / cancellation / reopening explanation",
              "textarea",
            )}
          </div>
          {seed.module === "knowledge" && (
            <label className="block border-y py-4 text-xs">
              <span className="mb-3 flex items-center gap-2">
                <Upload size={15} />
                Private source file · 20 MB maximum
              </span>
              <input
                type="file"
                accept=".txt,.md,.pdf,.doc,.docx,image/*,audio/*,video/*"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              <p className="mt-2 text-muted-foreground">
                PDF, Word, images, audio and video await a processing connection; upload does not
                approve or publish.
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
