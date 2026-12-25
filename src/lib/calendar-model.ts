// Browser-safe month calendar rules shared by the Appointments view.
export type CalendarDay = { key: string; day: number; inMonth: boolean; weekend: boolean };
const pad = (n: number) => String(n).padStart(2, "0");
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Whole weeks, Monday first, covering the given month (month is 0-11). */
export function monthGrid(year: number, month: number): CalendarDay[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = Math.ceil((lead + daysInMonth) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => {
    const d = new Date(year, month, i - lead + 1);
    return {
      key: dayKey(d),
      day: d.getDate(),
      inMonth: d.getMonth() === month,
      weekend: d.getDay() === 0 || d.getDay() === 6,
    };
  });
}
/** The month to open on: the next scheduled date, else the most recent one, else today. */
export function openingMonth(dates: (string | null | undefined)[], now: Date) {
  const times = dates
    .map((d) => (d ? new Date(d).getTime() : NaN))
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b);
  const pick = times.find((t) => t >= now.getTime()) ?? times[times.length - 1] ?? now.getTime();
  const d = new Date(pick);
  return { year: d.getFullYear(), month: d.getMonth() };
}
