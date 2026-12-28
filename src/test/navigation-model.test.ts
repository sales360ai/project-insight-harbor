import { describe, it, expect } from "vitest";
import { navigationSchema, movePage, orderedPages } from "@/lib/navigation-model";
describe("Personal navigation", () => {
  it("moves pages up and down without removing them", () => {
    expect(movePage(["leads", "tasks", "customers"], "tasks", -1)).toEqual([
      "tasks",
      "leads",
      "customers",
    ]);
    expect(movePage(["leads", "tasks", "customers"], "tasks", 1)).toEqual([
      "leads",
      "customers",
      "tasks",
    ]);
  });
  it("keeps boundary moves unchanged", () => {
    expect(movePage(["leads", "tasks"], "leads", -1)).toEqual(["leads", "tasks"]);
  });
  it("preserves new pages and does not invent permissions", () => {
    expect(
      orderedPages(
        [
          ["leads", "Leads", "Contact"],
          ["tasks", "Tasks", "ListTodo"],
        ],
        ["tasks"],
      ).map((v) => v[0]),
    ).toEqual(["tasks", "leads"]);
  });
  it("accepts names but rejects unknown pages and duplicate order", () => {
    expect(
      navigationSchema.safeParse({ order: ["leads"], labels: { leads: "My enquiries" }, logo: "" })
        .success,
    ).toBe(true);
    expect(
      navigationSchema.safeParse({ order: ["leads", "leads"], labels: {}, logo: "" }).success,
    ).toBe(false);
    expect(
      navigationSchema.safeParse({ order: [], labels: { unknown: "Page" }, logo: "" }).success,
    ).toBe(false);
  });
  it("rejects script or remote logo content", () => {
    expect(
      navigationSchema.safeParse({
        order: [],
        labels: {},
        logo: "data:image/svg+xml;base64,PHN2Zw==",
      }).success,
    ).toBe(false);
    expect(
      navigationSchema.safeParse({ order: [], labels: {}, logo: "https://example.com/logo.png" })
        .success,
    ).toBe(false);
  });
});
