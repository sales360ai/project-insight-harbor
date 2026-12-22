import { expect, it, vi } from "vitest";
import { approvePilot, approveVoice, voiceTool } from "./staff-voice.server";
const env = {
  STAFF_VOICE_ENABLED: "true",
  STAFF_VOICE_UID: "54294e42-c620-4925-b718-3f7c695c7d33",
  STAFF_VOICE_EMAIL: "pilot@example.com",
  STAFF_VOICE_CALLER: "+910000000001",
  STAFF_VOICE_LINE: "+910000000002",
  STAFF_VOICE_MEERA: "agent_support",
  STAFF_VOICE_HEAD: "agent_internal",
  STAFF_VOICE_GATE_KEY: "g".repeat(48),
  STAFF_VOICE_READ_KEY: "r".repeat(48),
};
const body = {
  caller: env.STAFF_VOICE_CALLER,
  destination: env.STAFF_VOICE_LINE,
  initial: env.STAFF_VOICE_MEERA,
  current: env.STAFF_VOICE_MEERA,
  conversation: "conv_123456",
  op: "start",
};
const brief = {
  reference: "ORD-1",
  status: "Open",
  approval: null,
  due: null,
  updated: "2026-12-22",
};
const call = async (
  run: (arg: object) => Promise<unknown>,
  change = {},
  key = env.STAFF_VOICE_GATE_KEY,
  c: Record<string, unknown> = env,
) =>
  (
    await voiceTool(
      new Request("https://example.org", {
        method: "POST",
        headers: { authorization: "Bearer " + key },
        body: JSON.stringify({ ...body, ...change }),
      }),
      c,
      run,
    )
  ).json();
for (const change of [
  { caller: "" },
  { caller: "+910000000003" },
  { destination: body.caller },
  { current: "agent_other" },
  { initial: "agent_other" },
  { op: "read", current: env.STAFF_VOICE_HEAD },
  { op: "approve" },
  { spoof: true },
])
  it("keeps support " + JSON.stringify(change), async () => {
    const run = vi.fn();
    expect(await call(run, change)).toEqual({ route: "customer_support" });
    expect(run).not.toHaveBeenCalled();
  });
it("requires enabled server settings and credentials", async () => {
  const run = vi.fn();
  await call(run, {}, "bad");
  await call(run, {}, env.STAFF_VOICE_GATE_KEY, {});
  expect(run).not.toHaveBeenCalled();
});
it("requires the exact staff identity and MFA", async () => {
  const run = vi.fn();
  for (const [uid, email, aal] of [
    ["wrong", env.STAFF_VOICE_EMAIL, "aal2"],
    [env.STAFF_VOICE_UID, "wrong", "aal2"],
    [env.STAFF_VOICE_UID, env.STAFF_VOICE_EMAIL, "aal1"],
  ] as const)
    expect(await approveVoice(uid, email, aal, "12345678", brief, env, run)).toBe(false);
  expect(run).not.toHaveBeenCalled();
});
it("only allows handoff with a positive database response and separate tool key", async () => {
  const run = vi
    .fn()
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(brief)
    .mockResolvedValueOnce(null);
  const { pairing } = await call(run);
  expect(pairing).toMatch(/^\d{8}$/);
  expect(await call(run, { op: "transfer" })).toEqual({ route: "customer_support" });
  expect(
    await approveVoice(
      env.STAFF_VOICE_UID,
      env.STAFF_VOICE_EMAIL,
      "aal2",
      pairing,
      brief,
      env,
      run,
    ),
  ).toBe(true);
  expect(await call(run, { op: "transfer" })).toEqual({ route: "sales_head" });
  const read = { op: "read", current: env.STAFF_VOICE_HEAD };
  expect(await call(run, read, env.STAFF_VOICE_READ_KEY)).toEqual({ brief });
  expect(await call(run, read, env.STAFF_VOICE_READ_KEY)).toEqual({ route: "customer_support" });
});
it("pilot approval needs two-step sign-in and an eight-digit pairing, and never sends a summary", async () => {
  const run = vi.fn().mockResolvedValue(true);
  expect(await approvePilot(env.STAFF_VOICE_UID, "aal1", "12345678", run)).toBe(false);
  expect(await approvePilot(env.STAFF_VOICE_UID, "aal2", "1234", run)).toBe(false);
  expect(run).not.toHaveBeenCalled();
  expect(await approvePilot(env.STAFF_VOICE_UID, "aal2", "12345678", run)).toBe(true);
  expect(run).toHaveBeenCalledWith(
    { op: "approve", uid: env.STAFF_VOICE_UID, cid: null, code: "12345678" },
    true,
  );
  run.mockResolvedValue(null);
  expect(await approvePilot(env.STAFF_VOICE_UID, "aal2", "12345678", run)).toBe(false);
});
it("uses the pilot routine for phone steps only when the pilot setting is on", async () => {
  const run = vi.fn().mockResolvedValue({});
  await call(run);
  expect(run.mock.calls[0]?.[1]).toBe(false);
  await call(run, {}, env.STAFF_VOICE_GATE_KEY, { ...env, STAFF_VOICE_PILOT: "true" });
  expect(run.mock.calls[1]?.[1]).toBe(true);
});
