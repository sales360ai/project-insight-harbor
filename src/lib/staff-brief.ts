import type { CommandRecord } from "./command-model";
export const areas = [
  "leads",
  "pipeline",
  "quotations",
  "orders",
  "tasks",
  "appointments",
] as const;
export type Area = (typeof areas)[number];
type Row = Pick<
  CommandRecord,
  | "module"
  | "reference"
  | "environment"
  | "is_demo"
  | "status"
  | "due_at"
  | "updated_at"
  | "approval_state"
>;
export function briefing(rows: Row[], area: Area, reference: string) {
  const match = rows.filter(
    (r) => r.environment === "Test" && !r.is_demo && r.module === area && r.reference === reference,
  );
  if (match.length !== 1 || !match[0]) return null;
  const r = match[0];
  return {
    reference: r.reference,
    status: r.status,
    due: r.due_at,
    updated: r.updated_at,
    approval: area === "quotations" ? r.approval_state : null,
  };
}
