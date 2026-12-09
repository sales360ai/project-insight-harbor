import { describe, it, expect } from "vitest";
import { mapProspects, reachable, sampleProspects } from "@/lib/outreach-model";
describe("outreach import", () => {
  it("skips invalid and duplicate rows and keeps consent unknown unless yes", () => {
    const { added, skipped } = mapProspects([
      { Name: "A", Email: "a@x.com" },
      { Name: "B", Phone: "98000" },
      { Name: "", Email: "c@x.com" },
      { Name: "D", Email: "anita@freshbasket.example" },
      { Name: "E", Phone: "+91 98000 11111", Consent: "yes" },
    ], "Fair", sampleProspects);
    expect(added.map((p) => p.name)).toEqual(["A", "E"]);
    expect(added[0]?.consent).toBe("Unknown");
    expect(added[1]?.consent).toBe("Opted in");
    expect(skipped.map((s) => s.reason)).toEqual(["Phone needs +country code", "Missing name", "Duplicate contact"]);
  });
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

import { readUploadMatch, savedAudienceIds, uploadDestinations, waTemplateError, outcomeLabel } from "@/lib/outreach-model";
describe("outreach staff upload and WhatsApp template", () => {
  it("reads only the channel's address column and ignores consent columns", () => {
    const rows = [{ "\ufeffEmail Address": " a@x.com ", Mobile: "+919800000001", Consent: "yes" }, { "\ufeffEmail Address": "", Mobile: "98000", Consent: "yes" }];
    expect(uploadDestinations(rows, "Email")).toEqual({ destinations: ["a@x.com"], blank: 1 });
    expect(uploadDestinations(rows, "WhatsApp")).toEqual({ destinations: ["+919800000001", "98000"], blank: 0 });
  });
  it("rejects a missing column, an empty file and more than 5,000 rows", () => {
    expect(uploadDestinations([{ Name: "A" }], "Email")).toHaveProperty("error");
    expect(uploadDestinations([{ Email: "a@x.com" }], "WhatsApp")).toHaveProperty("error");
    expect(uploadDestinations([], "Email")).toHaveProperty("error");
    expect(uploadDestinations(Array.from({ length: 5001 }, () => ({ Email: "a@x.com" })), "Email")).toHaveProperty("error");
  });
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
