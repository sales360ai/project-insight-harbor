import { expect, it, vi } from "vitest";
import { approveDirect, approvePilot, approveVoice, voiceTool } from "./staff-voice.server";
import { briefing } from "./staff-brief";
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
import { createHmac } from "node:crypto";
import { staffCallEvent } from "./staff-voice.server";
import { callCategory, INTERNAL_SALES_HEAD_AGENT, STAFF_CALL_TAB } from "./engagement-model";
const direct = {
  ...env,
  STAFF_VOICE_DIRECT_LINE: "+910000000011",
  STAFF_VOICE_DIRECT_CALLER: "+910000000012",
};
const dial = {
  caller: direct.STAFF_VOICE_DIRECT_CALLER,
  destination: direct.STAFF_VOICE_DIRECT_LINE,
  initial: env.STAFF_VOICE_HEAD,
  current: env.STAFF_VOICE_HEAD,
};
it("dedicated number: one approved lead status per call, released once", async () => {
  const run = vi
    .fn()
    .mockResolvedValueOnce({}) // start
    .mockResolvedValueOnce(null) // read before approval: not handed
    .mockResolvedValueOnce(true) // approve
    .mockResolvedValueOnce(true) // handed
    .mockResolvedValueOnce(brief) // read
    .mockResolvedValueOnce(null); // replay: not handed again
  const { pairing } = await call(run, dial, env.STAFF_VOICE_GATE_KEY, direct);
  expect(pairing).toMatch(/^\d{8}$/);
  const read = { ...dial, op: "read" };
  expect(await call(run, read, env.STAFF_VOICE_READ_KEY, direct)).toEqual({ authorized: false });
  const approve = (area: string) =>
    approveVoice(
      env.STAFF_VOICE_UID,
      env.STAFF_VOICE_EMAIL,
      "aal2",
      pairing,
      brief,
      direct,
      run,
      area,
    );
  expect(await approve("orders")).toBe(false);
  expect(await approve("leads")).toBe(true);
  expect(await call(run, read, env.STAFF_VOICE_READ_KEY, direct)).toEqual({
    authorized: true,
    brief,
  });
  expect(await call(run, read, env.STAFF_VOICE_READ_KEY, direct)).toEqual({ authorized: false });
  expect(run).toHaveBeenCalledTimes(6);
});
for (const [name, change, key] of [
  ["unknown caller", { caller: "+910000000099" }, env.STAFF_VOICE_GATE_KEY],
  ["Meera's number", { destination: env.STAFF_VOICE_LINE }, env.STAFF_VOICE_GATE_KEY],
  ["another current agent", { current: env.STAFF_VOICE_MEERA }, env.STAFF_VOICE_GATE_KEY],
  ["a handoff request", { op: "transfer" }, env.STAFF_VOICE_GATE_KEY],
  ["the start key used to read", { op: "read" }, env.STAFF_VOICE_GATE_KEY],
  ["the read key used to start", {}, env.STAFF_VOICE_READ_KEY],
] as const)
  it("dedicated number refuses " + name, async () => {
    const run = vi.fn();
    expect(await call(run, { ...dial, ...change }, key, direct)).toEqual({ authorized: false });
    expect(run).not.toHaveBeenCalled();
  });
it("dedicated number stays off until its own settings exist", async () => {
  const run = vi.fn();
  expect(await call(run, dial)).toEqual({ route: "customer_support" });
  expect(run).not.toHaveBeenCalled();
});

const hookEnv = {
  STAFF_VOICE_ENABLED: "true",
  STAFF_VOICE_HEAD: INTERNAL_SALES_HEAD_AGENT,
  STAFF_VOICE_DIRECT_LINE: direct.STAFF_VOICE_DIRECT_LINE,
  STAFF_VOICE_DIRECT_CALLER: direct.STAFF_VOICE_DIRECT_CALLER,
  STAFF_VOICE_WEBHOOK_SECRET: "synthetic-fixture-secret-0001",
};
const now = 1798000000000;
const event = (change: object = {}, phone: object = {}) => ({
  type: "post_call_transcription",
  data: {
    agent_id: INTERNAL_SALES_HEAD_AGENT,
    conversation_id: "conv_fixture_0001",
    status: "done",
    transcript: [{ role: "user", message: "private words" }],
    metadata: {
      start_time_unix_secs: 1797999900,
      call_duration_secs: 35,
      termination_reason: "Client disconnected: 1000",
      phone_call: {
        direction: "inbound",
        agent_number: direct.STAFF_VOICE_DIRECT_LINE,
        external_number: direct.STAFF_VOICE_DIRECT_CALLER,
        ...phone,
      },
    },
    analysis: { transcript_summary: "Identity clarified." },
    ...change,
  },
});
const post = async (
  payload: object,
  save = vi.fn().mockResolvedValue(true),
  secret = hookEnv.STAFF_VOICE_WEBHOOK_SECRET,
  e: Record<string, unknown> = hookEnv,
  at = now,
) => {
  const raw = JSON.stringify(payload);
  const t = Math.floor(at / 1000);
  const v0 = createHmac("sha256", secret)
    .update(t + "." + raw)
    .digest("hex");
  const res = await staffCallEvent(
    new Request("https://example.org", {
      method: "POST",
      headers: { "elevenlabs-signature": `t=${t},v0=${v0}` },
      body: raw,
    }),
    e,
    save,
    now,
  );
  return { status: res.status, ...(await res.json()), save };
};
it("saves a signed Internal Sales Head call with audit fields only", async () => {
  const r = await post(event());
  expect(r).toMatchObject({ status: 200, outcome: "recorded" });
  const saved = r.save.mock.calls[0]?.[0];
  expect(saved).toEqual({
    agent_id: INTERNAL_SALES_HEAD_AGENT,
    conversation_id: "conv_fixture_0001",
    event_type: "post_call_transcription",
    provider_status: "done",
    summary: "Identity clarified.",
    start_time: "2026-12-23T04:25:00.000Z",
    end_time: "2026-12-23T04:25:35.000Z",
    duration: 35,
    end_reason: "Client disconnected: 1000",
  });
  expect(JSON.stringify(saved)).not.toContain("+91");
  expect(JSON.stringify(saved)).not.toContain("private words");
});
it("refuses unsigned, wrongly signed and stale staff call events", async () => {
  expect(await post(event(), vi.fn(), "another-secret-000000000000")).toMatchObject({
    status: 401,
  });
  expect(await post(event(), vi.fn(), undefined, hookEnv, now - 3600_000)).toMatchObject({
    status: 401,
  });
  const bare = await staffCallEvent(
    new Request("https://example.org", { method: "POST", body: "{}" }),
    hookEnv,
    vi.fn(),
    now,
  );
  expect(bare.status).toBe(401);
  const { STAFF_VOICE_WEBHOOK_SECRET: _, ...missing } = hookEnv;
  const r = await post(event(), vi.fn(), undefined, missing);
  expect(r).toMatchObject({ status: 503, outcome: "not_configured" });
  expect(r.save).not.toHaveBeenCalled();
});
for (const [name, payload] of [
  ["another agent", event({ agent_id: "agent_support" })],
  ["another number", event({}, { agent_number: "+910000000001" })],
  ["another caller", event({}, { external_number: "+910000000099" })],
  ["an outbound call", event({}, { direction: "outbound" })],
  ["another event kind", { ...event(), type: "post_call_audio" }],
] as const)
  it("acknowledges without saving " + name, async () => {
    const r = await post(payload, vi.fn());
    expect(r).toMatchObject({ status: 200, outcome: "ignored" });
    expect(r.save).not.toHaveBeenCalled();
  });
it("asks the provider to retry when the call could not be saved", async () =>
  expect(await post(event(), vi.fn().mockResolvedValue(false))).toMatchObject({
    status: 503,
    outcome: "retry",
  }));
it("files only the exact Internal Sales Head agent under the staff tab", () => {
  const el = (details: object) => ({
    source: "ElevenLabs",
    details: { provider: "ElevenLabs", ...details },
  });
  expect(
    callCategory(
      el({ voice_agent_id: INTERNAL_SALES_HEAD_AGENT, voice_agent_role: "Internal Staff" }),
    ),
  ).toBe(STAFF_CALL_TAB);
  expect(
    callCategory(el({ voice_agent_id: "agent_other", voice_agent_role: "Internal Staff" })),
  ).toBe("Other calls");
  expect(
    callCategory(el({ voice_agent: "Internal Sales Head", voice_agent_role: "Internal Staff" })),
  ).toBe("Other calls");
  // A staff call mislabelled by another ingest never lands in a customer tab.
  expect(
    callCategory(
      el({
        voice_agent_id: INTERNAL_SALES_HEAD_AGENT,
        voice_agent_role: "Customer Support",
        voice_agent: "Meera Customer Support Agent",
      }),
    ),
  ).toBe("Other calls");
});
const directEnv = { STAFF_VOICE_ENABLED: "true", STAFF_VOICE_DIRECT_LINE: "+918000000001" };
const directUid = "5f3320a4-c1cf-4348-8e70-7289f2ca0d32";
const lead = {
  module: "leads",
  reference: "ENQ-TEST",
  environment: "Test",
  is_demo: false,
  status: "New",
  due_at: null,
  updated_at: "2026-12-25",
  approval_state: "Not required",
} as Parameters<typeof briefing>[0][number];
it("dedicated approval: the exact staff account with two-step sign-in approves one Test lead", async () => {
  const run = vi.fn().mockResolvedValue(true);
  const b = briefing([lead], "leads", "ENQ-TEST");
  // Independent of the Meera and pilot settings: none of them are present here.
  expect(await approveDirect(directUid, "aal2", "12345678", b, directEnv, run)).toBe(true);
  expect(run).toHaveBeenCalledExactlyOnceWith({
    op: "approve",
    uid: directUid,
    cid: null,
    code: "12345678",
    summary_json: { reference: "ENQ-TEST", status: "New", approval: null, updated: "2026-12-25" },
  });
  // A code the database does not accept (wrong, expired or already used) grants nothing.
  expect(
    await approveDirect(
      directUid,
      "aal2",
      "87654321",
      b,
      directEnv,
      vi.fn().mockResolvedValue(null),
    ),
  ).toBe(false);
});
it("dedicated approval refuses a wrong account, no two-step sign-in, a bad code and an incomplete setup", async () => {
  const run = vi.fn();
  const b = briefing([lead], "leads", "ENQ-TEST");
  for (const [uid, aal, code, e] of [
    [env.STAFF_VOICE_UID, "aal2", "12345678", directEnv],
    [directUid, "aal1", "12345678", directEnv],
    [directUid, "aal2", "", directEnv],
    [directUid, "aal2", "1234567", directEnv],
    [directUid, "aal2", "1234567a", directEnv],
    [directUid, "aal2", "12345678", { ...directEnv, STAFF_VOICE_ENABLED: "false" }],
    [directUid, "aal2", "12345678", { STAFF_VOICE_ENABLED: "true" }],
    [directUid, "aal2", "12345678", { ...directEnv, STAFF_VOICE_DIRECT_UID: "not-an-id" }],
    [directUid, "aal2", "12345678", { ...directEnv, STAFF_VOICE_DIRECT_UID: env.STAFF_VOICE_UID }],
  ] as const)
    expect(await approveDirect(uid, aal, code, b, e, run)).toBe(false);
  expect(run).not.toHaveBeenCalled();
});
it("dedicated approval refuses a Live, sample, ambiguous or non-lead record", async () => {
  const run = vi.fn();
  for (const rows of [
    [{ ...lead, environment: "Live" }],
    [{ ...lead, is_demo: true }],
    [{ ...lead, module: "orders" }],
    [lead, lead],
    [],
  ]) {
    const b = briefing(rows as Parameters<typeof briefing>[0], "leads", "ENQ-TEST");
    expect(b).toBeNull();
    expect(await approveDirect(directUid, "aal2", "12345678", b, directEnv, run)).toBe(false);
  }
  expect(run).not.toHaveBeenCalled();
});
