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
