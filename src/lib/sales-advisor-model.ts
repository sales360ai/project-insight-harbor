import { z } from "zod";

export const advisorModules = [
  "leads",
  "customers",
  "pipeline",
  "tasks",
  "appointments",
  "quotations",
  "orders",
  "products",
  "approvals",
  "inbox",
  "campaigns",
  "templates",
  "calls",
  "support",
  "retention",
  "knowledge",
] as const;
export type AdvisorModule = (typeof advisorModules)[number];

export const advisorQuestion = z
  .object({
    question: z.string().trim().min(1).max(1500),
    previousQuestions: z.array(z.string().trim().min(1).max(1500)).max(5),
  })
  .strict();

export type AdvisorSource = { module: string; label: string; reference?: string };
export type AdvisorAnswer =
  { ok: true; answer: string; sources: AdvisorSource[] } | { ok: false; error: string };

export const advisorQuestions = [
  "Which follow-ups assigned to me are due today?",
  "Which quotations or proposals need approval?",
  "What appointments are coming up?",
  "Summarize our sales pipeline and open enquiries.",
];

export const advisorNumber = "+918064278700";

export function advisorSearchText(value: string) {
  // The value is used within PostgREST's OR filter syntax.
  return value
    .replace(/[^\p{L}\p{M}\p{N}@+._ \-]/gu, " ")
    .replace(/[\s_]+/g, " ")
    .trim();
}

export function workspaceDay(now: Date) {
  const offset = 330 * 60_000;
  const inIndia = new Date(now.getTime() + offset);
  const start =
    Date.UTC(inIndia.getUTCFullYear(), inIndia.getUTCMonth(), inIndia.getUTCDate()) - offset;
  return {
    date: inIndia.toISOString().slice(0, 10),
    start: new Date(start).toISOString(),
    end: new Date(start + 86400_000).toISOString(),
  };
}
