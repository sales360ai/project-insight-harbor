import { describe, it, expect } from "vitest";
import { reachable, sampleProspects } from "@/lib/outreach-model";
describe("outreach import", () => {
  it("only reaches opted-in contacts with the channel address", () => {
    expect(reachable(sampleProspects, "All prospects", "Email").map((p) => p.id)).toEqual(["sp1", "sp2"]);
    expect(reachable(sampleProspects, "All prospects", "WhatsApp").map((p) => p.id)).toEqual(["sp1"]);
  });
});
import { draftIdKeeper, readPreview, staffCustomers, staffDrafts } from "@/lib/outreach-model";
describe("staff Test outreach", () => {
  const r = (o: Partial<{ module: string; environment: string; is_demo: boolean; details: unknown }>) => ({ module: "customers", environment: "Test", is_demo: false, details: {}, ...o });
  it("uses only Test non-demo customers and test_preview drafts", () => {
    expect(staffCustomers([r({}), r({ is_demo: true }), r({ environment: "Live" }), r({ module: "leads" })])).toHaveLength(1);
    expect(staffDrafts([r({ module: "campaigns", details: { outreach_mode: "test_preview" } }), r({ module: "campaigns" }), r({ module: "campaigns", is_demo: true, details: { outreach_mode: "test_preview" } })])).toHaveLength(1);
  });
  it("reuses a draft id for identical retries and renews after change or success", () => {
    let n = 0; const k = draftIdKeeper(() => `id${++n}`);
    expect(k.idFor({ a: 1 })).toBe("id1"); expect(k.idFor({ a: 1 })).toBe("id1");
    expect(k.idFor({ a: 2 })).toBe("id2"); k.done(); expect(k.idFor({ a: 2 })).toBe("id3");
  });
  it("reads preview counts and refuses missing counts", () => {
    const p = readPreview({ reviewed: 5, eligible: 2, outcomes: { eligible: 2, no_consent: 3 }, outbound_sent: false });
    expect(p.excluded).toEqual([{ key: "no_consent", label: "No consent", count: 3 }]);
    expect(() => readPreview({ outcomes: {} })).toThrow();
  });
});

import { readUploadMatch, savedAudienceIds, waTemplateError, outcomeLabel } from "@/lib/outreach-model";
describe("outreach staff upload and WhatsApp template", () => {
  it("keeps a zero match as an empty list and refuses a payload without ids or counts", () => {
    const zero = { customer_ids: [], reviewed: 3, matched: 0, unmatched: 2, invalid: 1, duplicate_rows: 0, ambiguous: 0 };
    expect(readUploadMatch(zero).customer_ids).toEqual([]);
    expect(() => readUploadMatch({ ...zero, customer_ids: null })).toThrow();
    expect(() => readUploadMatch({ customer_ids: [] })).toThrow();
    expect(() => readUploadMatch({ ...zero, customer_ids: ["a@x.com"] })).toThrow();
  });
  it("validates the WhatsApp template name and language", () => {
    expect(waTemplateError("order_update_2", "en_US")).toBe("");
    expect(waTemplateError("order_update", "hi")).toBe("");
    expect(waTemplateError("Order Update", "en_US")).not.toBe("");
    expect(waTemplateError("", "en_US")).not.toBe("");
    expect(waTemplateError("order_update", "english")).not.toBe("");
    expect(waTemplateError("order_update", "en-us")).not.toBe("");
  });
  it("reads the exact saved audience, keeping empty distinct from all", () => {
    const id = "2bba8018-49f6-4a34-bcb3-3df33db54842";
    expect(savedAudienceIds({ outreach_customer_ids: [] })).toEqual({ ids: [] });
    expect(savedAudienceIds({ outreach_customer_ids: [id] })).toEqual({ ids: [id] });
    expect(savedAudienceIds({ outreach_customer_ids: null })).toEqual({ ids: null });
    expect(savedAudienceIds({ outreach_customer_ids: "all" })).toBeNull();
  });
  it("labels the deployed exclusion reasons", () => {
    expect(outcomeLabel("opted_out")).toBe("Opted out");
    expect(outcomeLabel("channel_consent_missing")).toBe("Missing permission for this channel");
    expect(outcomeLabel("contact_not_permitted")).toBe("Missing contact permission");
  });
});

import { readFileSync } from "node:fs";
import Papa from "papaparse";
import { mappingProblem, mergeProspects, suggestMapping, toUploadTable, uploadPreview, type ColumnMapping, type UploadTable } from "@/lib/outreach-model";
describe("outreach column mapping import", () => {
  const grid = Papa.parse<string[]>(readFileSync("test/fixtures/outreach-mapping-demo.csv", "utf8"), { header: false, skipEmptyLines: "greedy" }).data;
  const table = toUploadTable(grid) as UploadTable;
  const manual: ColumnMapping = { name: 0, email: 1, phone: 2, company: 3, segment: 4, emailConsent: 5, whatsappConsent: 6 };
  const counts = (m: ColumnMapping, c: "Email" | "WhatsApp") => { const p = uploadPreview(table, m, c); return [p.rows, p.ready, p.duplicates, p.invalid, p.optOuts]; };
  it("gives the handoff counts for Email and WhatsApp", () => {
    expect(counts(manual, "Email")).toEqual([5, 3, 1, 1, 0]);
    expect(counts(manual, "WhatsApp")).toEqual([5, 2, 1, 1, 1]);
  });
  it("sends only validated, unique, not opted-out destinations to the match", () => {
    expect(uploadPreview(table, manual, "WhatsApp").destinations).toEqual(["+12025550101", "+12025550103"]);
  });
  it("recalculates when a mapping changes and ignores permission that says yes", () => {
    expect(counts({ ...manual, whatsappConsent: null }, "WhatsApp")).toEqual([5, 3, 1, 1, 0]);
    expect(counts({ ...manual, email: 2 }, "Email")).toEqual([5, 0, 0, 5, 0]);
  });
  it("excludes a destination when any duplicate row opts out", () => {
    const t: UploadTable = { headers: ["Email", "Ok"], rows: [["a@x.com", "yes"], ["A@x.com", "no"], ["b@x.com", ""]] };
    const p = uploadPreview(t, { ...manual, email: 0, emailConsent: 1 }, "Email");
    expect(p.destinations).toEqual(["b@x.com"]);
    expect([p.ready, p.duplicates, p.optOuts]).toEqual([1, 1, 1]);
  });
  it("suggests only clear headers and keeps duplicate headers apart by position", () => {
    const s = suggestMapping(table.headers);
    expect([s.name, s.email, s.phone, s.segment]).toEqual([null, null, null, null]);
    expect([s.company, s.emailConsent, s.whatsappConsent]).toEqual([3, 5, 6]);
    expect(suggestMapping(["Email", "Email", "Name"]).email).toBe(0);
    const dup: UploadTable = { headers: ["Email", "Email"], rows: [["bad", "a@x.com"]] };
    expect(uploadPreview(dup, { ...manual, email: 1 }, "Email").ready).toBe(1);
  });
  it("requires the channel's field in a campaign and a name plus an address for prospects", () => {
    expect(mappingProblem({ ...manual, phone: null }, "campaign", "WhatsApp")).not.toBe("");
    expect(mappingProblem({ ...manual, phone: null }, "campaign", "Email")).toBe("");
    expect(mappingProblem({ ...manual, name: null }, "prospects", "Email")).not.toBe("");
  });
  it("rejects empty, header-only and oversized files", () => {
    expect(toUploadTable([])).toHaveProperty("error");
    expect(toUploadTable([["Email"]])).toHaveProperty("error");
    expect(toUploadTable([["Email"], ...Array.from({ length: 5001 }, () => ["a@x.com"])])).toHaveProperty("error");
  });
  it("keeps existing prospects and opt-outs on a repeated import", () => {
    const first = mergeProspects(sampleProspects, table, manual, "Fair", (i) => `n${i}`);
    expect([first.added, first.unchanged, first.skipped]).toEqual([3, 1, 1]);
    const bharat = first.prospects.find((p) => p.name === "Rohan Demo");
    expect([bharat?.emailConsent, bharat?.whatsappConsent]).toEqual(["Opted in", "Opted out"]);
    expect(first.prospects.find((p) => p.name === "Meera Demo")?.emailConsent).toBe("Unknown");
    const again = mergeProspects(first.prospects, table, { ...manual, whatsappConsent: 5 }, "Fair", (i) => `m${i}`);
    expect([again.added, again.updated, again.prospects.length]).toEqual([0, 0, first.prospects.length]);
    expect(again.prospects.find((p) => p.name === "Rohan Demo")?.whatsappConsent).toBe("Opted out");
    const optOut: UploadTable = { headers: ["n", "e", "p"], rows: [["Anita", "anita@freshbasket.example", "no"]] };
    const r = mergeProspects(sampleProspects, optOut, { ...manual, name: 0, email: 1, phone: null, emailConsent: 2, whatsappConsent: null }, "", (i) => `x${i}`);
    expect([r.updated, r.prospects.find((p) => p.id === "sp1")?.emailConsent, r.prospects.find((p) => p.id === "sp1")?.name]).toEqual([1, "Opted out", "Anita Rao"]);
  });
});

import { prospectImportRows, readProspectImport, savedProspect, type ColumnMapping as SaveMapping } from "@/lib/outreach-model";
describe("outreach import saved to Test prospects", () => {
  const grid = Papa.parse<string[]>(readFileSync("test/fixtures/outreach-mapping-demo.csv", "utf8").trim(), { skipEmptyLines: true }).data;
  const table = toUploadTable(grid);
  if ("error" in table) throw new Error(table.error);
  const mapping: SaveMapping = { name: 0, email: 1, phone: 2, company: 3, segment: 4, emailConsent: 5, whatsappConsent: 6 };
  const plan = prospectImportRows(table, mapping);
  it("keeps segment and per-channel opt-outs but never carries a positive permission", () => {
    expect(plan.rows.length + plan.skipped).toBe(5);
    expect(plan.rows.every((r) => Object.keys(r).sort().join() === "company,email,email_opt_out,name,phone,segment,whatsapp_opt_out")).toBe(true);
    expect(plan.rows.every((r) => r.segment.length > 0)).toBe(true);
    expect(plan.rows.filter((r) => r.whatsapp_opt_out).map((r) => r.name)).toEqual(["Rohan Demo"]);
    expect(plan.rows.some((r) => r.email_opt_out)).toBe(false);
  });
  it("sends no opt-out when the permission columns are not mapped", () => {
    const none = prospectImportRows(table, { ...mapping, emailConsent: null, whatsappConsent: null });
    expect(none.rows.some((r) => r.email_opt_out || r.whatsapp_opt_out)).toBe(false);
  });
  it("shows a saved prospect as Unknown or Opted out only", () => {
    const p = savedProspect({ id: "a", name: "Asha", email: "a@example.test", phone: "", company: "", segment: "Retail", email_permission: "Opted in", whatsapp_permission: "Opted out" });
    expect([p?.emailConsent, p?.whatsappConsent, p?.consent, p?.segment]).toEqual(["Unknown", "Opted out", "Unknown", "Retail"]);
    expect(savedProspect({ name: "No id" })).toBeNull();
  });
  it("treats an import result without real counts as a failure", () => {
    expect(readProspectImport({ added: 3, opted_out_updated: 1, unchanged: 0, skipped: 1 })).toEqual({ added: 3, optedOut: 1, unchanged: 0, skipped: 1 });
    expect(() => readProspectImport({ added: 3 })).toThrow();
    expect(() => readProspectImport(null)).toThrow();
  });
});
