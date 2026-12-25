import { describe, expect, it } from "vitest";
import { monthGrid, openingMonth } from "@/lib/calendar-model";

describe("appointment calendar", () => {
  it("lays December 2026 out in whole Monday-first weeks", () => {
    const grid = monthGrid(2026, 11);
    expect(grid).toHaveLength(35);
    expect(grid[0]).toMatchObject({ key: "2026-11-30", inMonth: false });
    expect(grid[1]).toMatchObject({ key: "2026-12-01", day: 1, inMonth: true, weekend: false });
    expect(grid[5]).toMatchObject({ key: "2026-12-05", weekend: true });
    expect(grid.filter((c) => c.inMonth)).toHaveLength(31);
  });
  it("opens on the next appointment, else the latest, else today", () => {
    const now = new Date(2026, 11, 25, 12);
    expect(
      openingMonth([new Date(2026, 9, 26).toISOString(), new Date(2027, 0, 4).toISOString()], now),
    ).toEqual({ year: 2027, month: 0 });
    expect(openingMonth([new Date(2026, 9, 26).toISOString(), null], now)).toEqual({
      year: 2026,
      month: 9,
    });
    expect(openingMonth([], now)).toEqual({ year: 2026, month: 11 });
  });
});
