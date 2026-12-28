import { describe, expect, it, vi } from "vitest";
import { advisorData } from "@/lib/sales-advisor-data.server";
import { advisorQuestion, advisorSearchText, workspaceDay } from "@/lib/sales-advisor-model";

const input = {
  module: "tasks" as const,
  search: null,
  owner: null,
  mine: true,
  status: null,
  document: null,
  due: "today" as const,
  created: { from: null, to: null },
};

function fixture({ allowed = true, aggregateOnly = false } = {}) {
  const record = {
    module: "tasks",
    reference: "TSK-123",
    title: "Check the quotation",
    status: "Pending",
    details: {
      task_type: "Follow-up",
      provider_token: "internal-credential",
      private_notes: "private",
    },
  };
  const table = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    ilike: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(),
    lt: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    abortSignal: vi.fn().mockResolvedValue({ data: [record], count: 1, error: null }),
  };
  const rpc = vi.fn(() => ({ abortSignal: async () => ({ data: allowed, error: null }) }));
  const db = { from: vi.fn(() => table), rpc };
  const data = advisorData({
    db: db as unknown as Parameters<typeof advisorData>[0]["db"],
    userId: "staff-a",
    admin: false,
    aggregateOnly,
    signal: new AbortController().signal,
  });
  const find = data.tools.find_records.execute;
  if (!find) throw new Error("The record lookup tool is missing.");
  return { db, table, data, find: () => find(input, { toolCallId: "fixture", messages: [] }) };
}

describe("Sales Advisor data access", () => {
  it.each([{ allowed: false }, { aggregateOnly: true }])(
    "does not query individual records when permission is denied or the role is aggregate-only",
    async (options) => {
      const { db, data, find } = fixture(options);
      expect(await find()).toEqual({ state: "access_required" });
      expect(db.from).not.toHaveBeenCalled();
      expect(data.sources()).toEqual([]);
    },
  );

  it("uses the caller's ID, excludes sample rows, and returns only whitelisted details", async () => {
    const { db, table, data, find } = fixture();
    const result = await find();
    expect(db.rpc).toHaveBeenCalledWith("command_can", { _module: "tasks", _action: "view" });
    expect(table.eq).toHaveBeenCalledWith("is_demo", false);
    expect(table.eq).toHaveBeenCalledWith("assigned_to", "staff-a");
    expect(table.gte).toHaveBeenCalledWith("due_at", data.day.start);
    expect(table.lt).toHaveBeenCalledWith("due_at", data.day.end);
    expect(result).toMatchObject({
      total: 1,
      records: [{ reference: "TSK-123", details: { task_type: "Follow-up" } }],
    });
    expect(JSON.stringify(result)).not.toMatch(/internal-credential|private_notes/);
  });

  it("uses IST day boundaries and rejects filter syntax in free-text search", () => {
    expect(workspaceDay(new Date("2026-12-28T20:00:00Z"))).toEqual({
      date: "2026-12-29",
      start: "2026-12-28T18:30:00.000Z",
      end: "2026-12-29T18:30:00.000Z",
    });
    expect(advisorSearchText("A,B (X)%*")).toBe("A B X");
    expect(
      advisorQuestion.safeParse({ question: "hello", previousQuestions: [], userId: "staff-b" })
        .success,
    ).toBe(false);
  });
});
