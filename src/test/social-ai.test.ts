import { describe, expect, it } from "vitest";
import { channels, sampleDraft, initialBrief, demoPosts, sampleAccounts } from "@/lib/social-model";
import { generationSchema, socialStaffAllowed, verifiedTrends } from "@/lib/social-ai-model";

describe("Social Media live content safeguards", () => {
  it("supports distinct versions for all five channels", () => {
    expect(channels).toEqual(["Facebook", "Instagram", "Twitter", "LinkedIn", "YouTube", "Google Business"]);
    const draft = sampleDraft(initialBrief, "five");
    expect(new Set(channels.map(c => draft.captions[c])).size).toBe(6);
    const posts = demoPosts([], draft, ["Twitter", "LinkedIn", "YouTube"], sampleAccounts, [], null);
    expect(posts.map(p => p.channel)).toEqual(["Twitter", "LinkedIn", "YouTube"]);
    expect(demoPosts(posts, draft, ["Twitter", "LinkedIn", "YouTube"], sampleAccounts, [], null)).toHaveLength(3);
  });
  it("bounds the brief and requires a selected channel", () => {
    expect(generationSchema.safeParse({ brief: initialBrief, channels: ["YouTube"] }).success).toBe(true);
    expect(generationSchema.safeParse({ brief: { ...initialBrief, topic: "x".repeat(301) }, channels: ["Twitter"] }).success).toBe(false);
    expect(generationSchema.safeParse({ brief: initialBrief, channels: [] }).success).toBe(false);
    expect(generationSchema.safeParse({ brief: initialBrief, channels: ["Facebook"], actor: "spoof" }).success).toBe(false);
  });
  it("requires active assigned staff", () => {
    expect(socialStaffAllowed(false, ["Sales/Operations User"], "aal1")).toBe(false);
    expect(socialStaffAllowed(true, [], "aal2")).toBe(false);
    expect(socialStaffAllowed(true, ["Sales/Operations User"], "aal1")).toBe(true);
  });
  it("requires AAL2 for Super Admin", () => {
    expect(socialStaffAllowed(true, ["Super Admin"], "aal1")).toBe(false);
    expect(socialStaffAllowed(true, ["Super Admin"], "aal2")).toBe(true);
  });
  it("shows only dated recent topics with actual cited HTTPS sources", () => {
    const topic = { title: "Recent ecommerce coverage", summary: "Published evidence", relevance: "Sales operations", contentAngle: "Follow-ups", sourceTitle: "Source", sourceUrl: "https://example.com/recent", publishedAt: "2026-11-10T00:00:00Z" };
    const now = Date.parse("2026-11-16T00:00:00Z");
    expect(verifiedTrends([topic], [topic.sourceUrl], now)).toHaveLength(1);
    expect(verifiedTrends([topic], [], now)).toHaveLength(0);
    expect(verifiedTrends([{ ...topic, publishedAt: null }], [topic.sourceUrl], now)).toHaveLength(0);
    expect(verifiedTrends([{ ...topic, publishedAt: "2026-09-01" }], [topic.sourceUrl], now)).toHaveLength(0);
    expect(verifiedTrends([{ ...topic, publishedAt: "2026-11-20" }], [topic.sourceUrl], now)).toHaveLength(0);
  });
});