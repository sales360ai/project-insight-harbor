import { describe, expect, it } from "vitest";
import {
  initialBrief,
  sampleDraft,
  sampleAccounts,
  sampleMedia,
  demoPosts,
  updateDemoPost,
  scheduleInstant,
  filteredPerformance,
  safeProfileUrl,
} from "@/lib/social-model";
describe("Social Media demo rules", () => {
  const draft = sampleDraft(initialBrief, "one");
  it("keeps independent Facebook and Instagram captions", () => {
    expect(draft.captions.Facebook).not.toBe(draft.captions.Instagram);
    expect(draft.title).toBe("Ecommerce Sales Cloud");
  });
  it("creates one entry per channel despite repeated confirmation", () => {
    const first = demoPosts(
      [],
      draft,
      ["Facebook", "Instagram"],
      sampleAccounts,
      sampleMedia,
      null,
    );
    const retry = demoPosts(
      first,
      draft,
      ["Facebook", "Instagram"],
      sampleAccounts,
      sampleMedia,
      null,
    );
    expect(retry).toHaveLength(2);
    expect(
      retry.every((p) => p.status === "Published in demo" && p.metrics === "Awaiting metrics"),
    ).toBe(true);
  });
  it("schedules one version and publishes the other independently", () => {
    const scheduled = demoPosts(
      [],
      draft,
      ["Facebook"],
      sampleAccounts,
      sampleMedia,
      "2026-11-20T10:00:00Z",
    );
    const all = demoPosts(scheduled, draft, ["Instagram"], sampleAccounts, sampleMedia, null);
    expect(all.find((p) => p.channel === "Facebook")?.status).toBe("Scheduled in demo");
    expect(all.find((p) => p.channel === "Instagram")?.status).toBe("Published in demo");
    const run = updateDemoPost(all, "one:1:Facebook", "run");
    expect(run.find((p) => p.channel === "Facebook")?.status).toBe("Published in demo");
    expect(run).toHaveLength(2);
  });
  it("requires an account without changing the draft", () => {
    expect(() => demoPosts([], draft, ["Facebook"], {}, [], null)).toThrow("Connect a Facebook");
    expect(draft.revision).toBe(1);
  });
  it("uses Asia/Kolkata and rejects past times", () => {
    expect(scheduleInstant("2026-11-20T15:30", 0)).toBe("2026-11-20T10:00:00.000Z");
    expect(() => scheduleInstant("2026-11-20T15:30", Date.parse("2026-11-21"))).toThrow("future");
  });
  it("reschedules and cancels only scheduled posts", () => {
    const posts = demoPosts([], draft, ["Facebook"], sampleAccounts, [], "2026-11-20T10:00:00Z");
    const changed = updateDemoPost(posts, "one:1:Facebook", "reschedule", "2026-11-21T10:00:00Z");
    expect(changed[0]?.scheduledAt).toBe("2026-11-21T10:00:00Z");
    expect(updateDemoPost(changed, "one:1:Facebook", "cancel")[0]?.status).toBe(
      "Cancelled in demo",
    );
  });
  it("snapshots captions and attachments independently of later edits", () => {
    const local = sampleDraft(initialBrief, "two");
    const media = sampleMedia.map((m) => ({ ...m }));
    const posts = demoPosts([], local, ["Facebook"], sampleAccounts, media, null);
    local.captions.Facebook = "Edited";
    if (media[0]) media[0].name = "Replaced";
    expect(posts[0]?.caption).not.toContain("Edited");
    expect(posts[0]?.media[0]?.name).toBe("Ecommerce Sales Cloud poster");
  });
  it("filters sample evidence without adding new simulated metrics", () => {
    const rows = filteredPerformance("Instagram", "2026-11-14", "2026-11-16");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.reach).toBe(6350);
  });
  it("allows only safe reference profile links", () => {
    expect(safeProfileUrl("javascript:alert(1)")).toBeNull();
    expect(safeProfileUrl("https://www.instagram.com/")).toBe("https://www.instagram.com/");
  });
});
