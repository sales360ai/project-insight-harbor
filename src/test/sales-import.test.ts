import { describe, expect, it } from "vitest";
import {
  EMPTY_FILE,
  MAX_IMPORT_BYTES,
  OVERSIZED_FILE,
  UNSUPPORTED_FILE,
  checkImportFile,
  contentMatches,
  importPath,
  validImportPath,
} from "@/lib/sales-import-model";

const digest = "ab".repeat(32);
describe("quotation and proposal document import", () => {
  it("accepts PDF, Word, Excel, CSV and common image files", () => {
    for (const name of [
      "q.pdf",
      "q.doc",
      "q.DOCX",
      "q.xls",
      "q.xlsx",
      "q.csv",
      "q.png",
      "q.jpg",
      "q.jpeg",
      "q.webp",
    ])
      expect(checkImportFile({ name, size: 1000 }).ok).toBe(true);
  });
  it("rejects unsupported types with a clear message", () => {
    for (const name of ["q.exe", "q.zip", "q.html", "q.svg", "noextension", "q.pdf.js"])
      expect(checkImportFile({ name, size: 1000 })).toEqual({ ok: false, error: UNSUPPORTED_FILE });
  });
  it("rejects files over 10 MB and empty files", () => {
    expect(checkImportFile({ name: "q.pdf", size: MAX_IMPORT_BYTES }).ok).toBe(true);
    expect(checkImportFile({ name: "q.pdf", size: MAX_IMPORT_BYTES + 1 })).toEqual({
      ok: false,
      error: OVERSIZED_FILE,
    });
    expect(checkImportFile({ name: "q.pdf", size: 0 })).toEqual({ ok: false, error: EMPTY_FILE });
  });
  it("stores under a safe name that keeps the real extension", () => {
    const c = checkImportFile({ name: "../Quote №7 (final).PDF", size: 10 });
    expect(c).toMatchObject({ ok: true, ext: "pdf", mime: "application/pdf" });
    if (c.ok) expect(c.safeName).toMatch(/^[A-Za-z0-9_-]+\.pdf$/);
  });
  it("rejects content that does not match the file type", () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
    expect(contentMatches("pdf", pdf)).toBe(true);
    expect(contentMatches("png", pdf)).toBe(false);
    expect(contentMatches("docx", new Uint8Array([0x4d, 0x5a]))).toBe(false);
    expect(contentMatches("csv", new TextEncoder().encode("a,b\n1,2"))).toBe(true);
    expect(contentMatches("csv", new Uint8Array([0x61, 0x00, 0x62]))).toBe(false);
  });
  it("gives a retry of the same file the same stored path", () => {
    expect(importPath("u1", digest, "q.pdf")).toBe(importPath("u1", digest, "q.pdf"));
    expect(importPath("u1", digest, "q.pdf")).toBe(`u1/${digest.slice(0, 32)}/q.pdf`);
    expect(importPath("u2", digest, "q.pdf")).not.toBe(importPath("u1", digest, "q.pdf"));
  });
  it("only serves a stored path that belongs to the record's own import", () => {
    const path = importPath("u1", digest, "q.pdf");
    expect(validImportPath(path, digest)).toBe(true);
    expect(validImportPath(path, "cd".repeat(32))).toBe(false);
    expect(validImportPath(`u1/${digest.slice(0, 32)}/../x.pdf`, digest)).toBe(false);
    expect(validImportPath(`u1/${digest.slice(0, 32)}/q.exe`, digest)).toBe(false);
    expect(validImportPath("q.pdf", digest)).toBe(false);
  });
});
