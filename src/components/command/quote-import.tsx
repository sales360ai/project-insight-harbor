import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileUp, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import type { CommandRecord } from "@/lib/command-model";
import {
  IMPORT_ACCEPT,
  MISMATCHED_FILE,
  SALES_DOCUMENT_BUCKET,
  checkImportFile,
  contentMatches,
  documentKinds,
  formatBytes,
  importPath,
  type DocumentKind,
} from "@/lib/sales-import-model";
import { importSalesDocument } from "@/lib/sales-import.functions";
import { useWorkspace } from "./workspace";

type Picked = { file: File; digest: string; mime: string; safeName: string };

/** Import an existing quotation or proposal file: choose, describe, review, then save as a Draft with the file attached. */
export function QuoteImport({
  records,
  test,
  initialKind,
  onClose,
  onSaved,
}: {
  records: CommandRecord[];
  test: boolean;
  initialKind: DocumentKind;
  onClose: () => void;
  onSaved: (r: CommandRecord) => void;
}) {
  const { user } = useWorkspace();
  const queryClient = useQueryClient();
  const save = useServerFn(importSalesDocument);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [kind, setKind] = useState<DocumentKind>(initialKind);
  const [title, setTitle] = useState("");
  const [reference, setReference] = useState("");
  const [customerKey, setCustomerKey] = useState("");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const customers = records.filter((r) => r.module === "customers" && r.customer_key);
  const customer = customers.find((c) => c.customer_key === customerKey);

  const choose = async (file: File | undefined) => {
    setError("");
    setPicked(null);
    if (!file) return;
    const check = checkImportFile({ name: file.name, size: file.size });
    if (!check.ok) return setError(check.error);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!contentMatches(check.ext, bytes.subarray(0, 16))) return setError(MISMATCHED_FILE);
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    setPicked({ file, digest, mime: check.mime, safeName: check.safeName });
  };

  const toReview = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!picked) return setError("Choose a file to import.");
    if (!customer) return setError("Choose an existing customer.");
    setReview(true);
  };

  const confirm = async () => {
    if (!picked || !customer || inFlight.current) return;
    setError("");
    if (test || !user) return setError("Sign in to import documents. Test samples are read-only.");
    inFlight.current = true;
    setBusy(true);
    try {
      const path = importPath(user.id, picked.digest, picked.safeName);
      const upload = await supabase.storage
        .from(SALES_DOCUMENT_BUCKET)
        .upload(path, picked.file, { contentType: picked.mime, upsert: false });
      // A retry finds the first upload already stored, which is the outcome we want.
      if (upload.error && !/exist|duplicate/i.test(upload.error.message))
        throw new Error(
          /size|large/i.test(upload.error.message)
            ? "This file is larger than 10 MB. Upload a smaller file."
            : /mime|type/i.test(upload.error.message)
              ? "This file type is not accepted. Nothing was saved."
              : "The file could not be uploaded. Nothing was saved; try again.",
        );
      const result = await save({
        data: {
          digest: picked.digest,
          file_name: picked.file.name,
          file_size: picked.file.size,
          kind,
          title: title.trim(),
          external_reference: reference.trim(),
          customer_key: customerKey,
        },
      });
      await queryClient.invalidateQueries();
      toast.success(
        result.repeated
          ? `Already imported as ${result.record.reference}. No duplicate was created.`
          : `${kind} imported as ${result.record.reference}.`,
      );
      onSaved(result.record as CommandRecord);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The document could not be imported. Try again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const facts: [string, string][] = [
    ["Document type", kind],
    ["Title", title.trim()],
    ["Your reference", reference.trim() || "Not provided"],
    [
      "Customer",
      customer ? `${customer.title}${customer.company ? `, ${customer.company}` : ""}` : "",
    ],
    ["File", picked ? `${picked.file.name} (${formatBytes(picked.file.size)})` : ""],
    ["Saved as", "Draft, not approved and not sent"],
  ];

  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogTitle>Import quotation or proposal</DialogTitle>
        <DialogDescription>
          {test
            ? "Test samples are read-only. Staff sign-in is required to import."
            : "Upload an existing document and attach it to a customer. The file is kept privately; its contents are not read."}
        </DialogDescription>
        {!review ? (
          <form onSubmit={toReview} className="space-y-4">
            <label className="block text-xs">
              Document file
              <input
                type="file"
                accept={IMPORT_ACCEPT}
                className="form-input mt-2 h-auto py-2"
                onChange={(e) => void choose(e.target.files?.[0])}
              />
              <span className="mt-1 block text-muted-foreground">
                {picked
                  ? `Selected: ${picked.file.name} (${formatBytes(picked.file.size)})`
                  : "PDF, DOC, DOCX, XLS, XLSX, CSV, PNG, JPG or WEBP, up to 10 MB."}
              </span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs">
                Document type
                <select
                  className="form-input mt-2"
                  value={kind}
                  onChange={(e) =>
                    setKind(e.target.value === "Proposal" ? "Proposal" : "Quotation")
                  }
                >
                  {documentKinds.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs">
                Customer
                <select
                  className="form-input mt-2"
                  value={customerKey}
                  required
                  onChange={(e) => setCustomerKey(e.target.value)}
                >
                  <option value="">Select customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.customer_key ?? ""}>
                      {c.title}
                      {c.company ? `, ${c.company}` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs">
                Title
                <input
                  className="form-input mt-2"
                  value={title}
                  maxLength={300}
                  required
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label className="block text-xs">
                Your reference (optional)
                <input
                  className="form-input mt-2"
                  value={reference}
                  maxLength={120}
                  placeholder="Number printed on the document"
                  onChange={(e) => setReference(e.target.value)}
                />
              </label>
            </div>
            {error && (
              <p
                role="alert"
                className="rounded border border-destructive/25 p-3 text-xs text-destructive"
              >
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit">
                <FileUp />
                Review import
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <dl className="grid gap-4 rounded-md border p-4 sm:grid-cols-2">
              {facts.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="mb-1 text-xs text-muted-foreground">{label}</dt>
                  <dd className="text-sm [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs leading-5 text-muted-foreground">
              The file is saved as an attachment only. Amounts, line items, validity and payment
              terms are not taken from it and stay empty until you enter them on the record.
            </p>
            {error && (
              <p
                role="alert"
                className="rounded border border-destructive/25 p-3 text-xs text-destructive"
              >
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setReview(false)}
              >
                Back
              </Button>
              <Button type="button" disabled={busy} onClick={() => void confirm()}>
                <Save />
                {busy ? "Saving…" : "Save import"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
