// Browser-safe rules for importing an existing quotation or proposal document as an attachment.
// The file is stored as-is: nothing is read out of it, so amounts and line items are never guessed.
export const SALES_DOCUMENT_BUCKET = "command-sales-documents";
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
export const documentKinds = ["Quotation", "Proposal"] as const;
export type DocumentKind = (typeof documentKinds)[number];

export const IMPORT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};
export const IMPORT_ACCEPT = Object.keys(IMPORT_TYPES)
  .map((e) => `.${e}`)
  .join(",");
export const UNSUPPORTED_FILE =
  "Unsupported file type. Upload a PDF, DOC, DOCX, XLS, XLSX, CSV, PNG, JPG or WEBP file.";
export const OVERSIZED_FILE = "This file is larger than 10 MB. Upload a smaller file.";
export const EMPTY_FILE = "This file is empty.";
export const MISMATCHED_FILE =
  "The file content does not match its file type. Check the file and try again.";

export type ImportFileCheck =
  { ok: true; ext: string; mime: string; safeName: string } | { ok: false; error: string };

export function checkImportFile(file: { name: string; size: number }): ImportFileCheck {
  const dot = file.name.lastIndexOf(".");
  const ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : "";
  const mime = IMPORT_TYPES[ext];
  if (!mime) return { ok: false, error: UNSUPPORTED_FILE };
  if (!Number.isFinite(file.size) || file.size <= 0) return { ok: false, error: EMPTY_FILE };
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: OVERSIZED_FILE };
  const stem =
    file.name
      .slice(0, dot)
      .normalize("NFKD")
      .replace(/[^A-Za-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "document";
  return { ok: true, ext, mime, safeName: `${stem}.${ext}` };
}

const starts = (head: Uint8Array, bytes: number[]) => bytes.every((b, i) => head[i] === b);
/** True when the first bytes of the file fit the type its name claims. */
export function contentMatches(ext: string, head: Uint8Array): boolean {
  switch (ext) {
    case "pdf":
      return starts(head, [0x25, 0x50, 0x44, 0x46]);
    case "docx":
    case "xlsx":
      return starts(head, [0x50, 0x4b, 0x03, 0x04]);
    case "doc":
    case "xls":
      return starts(head, [0xd0, 0xcf, 0x11, 0xe0]);
    case "png":
      return starts(head, [0x89, 0x50, 0x4e, 0x47]);
    case "jpg":
    case "jpeg":
      return starts(head, [0xff, 0xd8, 0xff]);
    case "webp":
      return (
        starts(head, [0x52, 0x49, 0x46, 0x46]) &&
        [0x57, 0x45, 0x42, 0x50].every((b, i) => head[8 + i] === b)
      );
    case "csv":
      return head.length > 0 && !head.includes(0);
    default:
      return false;
  }
}

/** One stored copy per uploader and file content, so a retry never creates a second copy. */
export function importPath(userId: string, digest: string, safeName: string) {
  return `${userId}/${digest.slice(0, 32)}/${safeName}`;
}
/** A stored path is only served when it still belongs to the import the record was created from. */
export function validImportPath(path: string, digest: string) {
  const parts = path.split("/");
  return (
    parts.length === 3 &&
    !path.includes("..") &&
    /^[a-f0-9]{64}$/.test(digest) &&
    parts[1] === digest.slice(0, 32) &&
    checkImportFile({ name: parts[2] ?? "", size: 1 }).ok
  );
}
export function formatBytes(size: number) {
  return size >= 1024 * 1024
    ? `${(size / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1024))} KB`;
}
