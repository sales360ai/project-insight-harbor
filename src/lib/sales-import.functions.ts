import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import {
  MAX_IMPORT_BYTES,
  SALES_DOCUMENT_BUCKET,
  checkImportFile,
  documentKinds,
  importPath,
  validImportPath,
} from "./sales-import-model";

const DENIED = "You do not have permission to view this record.";
const STORAGE_UNAVAILABLE =
  "Document storage is not available right now. Nothing was saved; try again.";
const importSchema = z.object({
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  file_name: z.string().min(1).max(250),
  file_size: z.number().int().positive().max(MAX_IMPORT_BYTES),
  kind: z.enum(documentKinds),
  title: z.string().trim().min(1).max(300),
  external_reference: z.string().trim().max(120),
  customer_key: z.string().min(1).max(200),
});
const hex = async (value: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

/** Saves an uploaded quotation or proposal file as a Draft record with the file attached. Repeating the same import returns the first record. */
export const importSalesDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => importSchema.parse(v))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: profile } = await supabase
      .from("staff_profiles")
      .select("*")
      .eq("id", userId)
      .single();
    if (!profile?.active) throw new Error("Inactive account.");
    const { data: can } = await supabase.rpc("command_can", {
      _module: "quotations",
      _action: "create",
    });
    if (!can) throw new Error(DENIED);
    const file = checkImportFile({ name: data.file_name, size: data.file_size });
    if (!file.ok) throw new Error(file.error);
    const { data: customer } = await supabase
      .from("command_records")
      .select("company,customer_key")
      .eq("module", "customers")
      .eq("customer_key", data.customer_key)
      .eq("is_demo", false)
      .maybeSingle();
    if (!customer) throw new Error("Choose an existing customer.");

    const reference = `QUO-IMP-${(
      await hex(`${userId}:${data.digest}:${data.customer_key}:${data.kind}`)
    )
      .slice(0, 16)
      .toUpperCase()}`;
    const existing = async () =>
      (
        await supabase
          .from("command_records")
          .select("*")
          .eq("reference", reference)
          .eq("module", "quotations")
          .maybeSingle()
      ).data;
    const already = await existing();
    if (already) return { record: already, repeated: true };

    const path = importPath(userId, data.digest, file.safeName);
    const folder = path.slice(0, path.lastIndexOf("/"));
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const listed = await supabaseAdmin.storage.from(SALES_DOCUMENT_BUCKET).list(folder);
    if (listed.error) throw new Error(STORAGE_UNAVAILABLE);
    const stored = listed.data.find((f) => f.name === file.safeName);
    const storedSize = Number((stored?.metadata as { size?: unknown } | null)?.size);
    if (!stored || storedSize !== data.file_size || storedSize > MAX_IMPORT_BYTES)
      throw new Error(
        "The upload could not be verified. Nothing was saved; upload the file again.",
      );

    const details = {
      document_type: data.kind,
      imported: true,
      import_digest: data.digest,
      storage_path: path,
      file_name: data.file_name.slice(0, 250),
      file_type: file.mime,
      file_size: data.file_size,
      external_reference: data.external_reference,
      version: 1,
      prepared_by: profile.full_name,
      line_items: [],
    } as unknown as NonNullable<Json>;
    const inserted = await supabase
      .from("command_records")
      .insert({
        reference,
        module: "quotations",
        title: data.title,
        company: customer.company,
        customer_key: data.customer_key,
        source: "Imported document",
        status: "Draft",
        amount: 0,
        details,
        assigned_to: userId,
        owner_name: profile.full_name,
        team: profile.team,
        is_demo: false,
        environment: "Test",
      })
      .select("*")
      .single();
    if (inserted.error || !inserted.data) {
      if (inserted.error?.code === "23505") {
        const again = await existing();
        if (again) return { record: again, repeated: true };
      }
      console.error(`sales document import failed: ${inserted.error?.code ?? "unknown"}`);
      throw new Error("The imported document could not be saved. Nothing was saved; try again.");
    }
    return { record: inserted.data, repeated: false };
  });

/** Short-lived private link to the original imported file, for staff who may view the record. */
export const salesDocumentLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ context, data }) => {
    const { data: can } = await context.supabase.rpc("command_can", {
      _module: "quotations",
      _action: "view",
    });
    if (!can) throw new Error(DENIED);
    const r = await context.supabase
      .from("command_records")
      .select("*")
      .eq("id", data.id)
      .eq("module", "quotations")
      .maybeSingle();
    if (r.error || !r.data || r.data.is_demo) throw new Error(DENIED);
    const d =
      r.data.details && typeof r.data.details === "object" && !Array.isArray(r.data.details)
        ? r.data.details
        : {};
    const path = typeof d["storage_path"] === "string" ? d["storage_path"] : "";
    const digest = typeof d["import_digest"] === "string" ? d["import_digest"] : "";
    if (!path || !validImportPath(path, digest))
      throw new Error("No imported file is attached to this record.");
    const name = typeof d["file_name"] === "string" ? d["file_name"] : true;
    const result = await context.supabase.storage
      .from(SALES_DOCUMENT_BUCKET)
      .createSignedUrl(path, 60, { download: name });
    if (result.error || !result.data?.signedUrl)
      throw new Error("The file is not available right now. Try again.");
    return { url: result.data.signedUrl };
  });
