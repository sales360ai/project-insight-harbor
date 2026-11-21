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
