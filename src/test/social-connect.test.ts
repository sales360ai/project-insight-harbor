import { describe, expect, it } from "vitest";
import { approvedOrigins, connectGate, connectReturnUrl, publicAccounts, resolveProfileId, safeAuthUrl } from "@/lib/social-connect-model";

describe("live social account connection", () => {
  it("lets only an administrator with two-step verification start a connection", () => {
    expect(connectGate(true, true, "aal2")).toBe("ok");
    expect(connectGate(true, true, "aal1")).toBe("mfa");
    expect(connectGate(false, false, "aal2")).toBe("admin");
    expect(connectGate(false, false, "aal1")).toBe("admin");
    expect(connectGate(true, false, undefined)).toBe("admin");
  });
  it("drops accounts of another profile and returns labels and state only", () => {
    const all = { accounts: [
      { _id: "a1", platform: "facebook", profileId: "p1", displayName: "Shop Page", accessToken: "secret" },
      { _id: "a2", platform: "linkedin", profileId: { _id: "p1", name: "Main" }, username: "shop", isActive: true },
      { _id: "a3", platform: "instagram", profileId: "p2", username: "other" },
      { _id: "a4", platform: "tiktok", profileId: "p1", username: "unsupported" },
      { _id: "a5", platform: "youtube", profileId: "p1", username: "yt", isActive: false },
      { _id: "a6", platform: "twitter", username: "no profile" },
    ] };
    const out = publicAccounts(all, { accounts: [{ _id: "a2" }] }, "p1");
    expect(out).toEqual([
      { platform: "facebook", label: "Shop Page", state: "Connected" },
      { platform: "linkedin", label: "shop", state: "Needs reconnect" },
      { platform: "youtube", label: "yt", state: "Needs reconnect" },
    ]);
  });
  it("reports an unreadable list as a failure, not as zero accounts", () => {
    expect(publicAccounts({ error: "nope" }, { accounts: [] }, "p1")).toBeNull();
    expect(publicAccounts({ accounts: [] }, null, "p1")).toBeNull();
    expect(publicAccounts({ accounts: [] }, { accounts: [] }, "")).toBeNull();
    expect(publicAccounts({ accounts: [] }, { accounts: [] }, "p1")).toEqual([]);
  });
  it("accepts only HTTPS sign-in addresses on the platform's own domain", () => {
    expect(safeAuthUrl("linkedin", "https://www.linkedin.com/oauth/v2/authorization?client_id=x")).toContain("linkedin.com");
    expect(safeAuthUrl("googlebusiness", "https://accounts.google.com/o/oauth2/v2/auth?x=1")).not.toBeNull();
    expect(safeAuthUrl("twitter", "https://x.com/i/oauth2/authorize")).not.toBeNull();
    expect(safeAuthUrl("linkedin", "http://www.linkedin.com/oauth")).toBeNull();
    expect(safeAuthUrl("linkedin", "https://linkedin.com.evil.example/oauth")).toBeNull();
    expect(safeAuthUrl("facebook", "https://user:pw@www.facebook.com/dialog")).toBeNull();
    expect(safeAuthUrl("facebook", "https://www.linkedin.com/oauth")).toBeNull();
    expect(safeAuthUrl("youtube", "javascript:alert(1)")).toBeNull();
    expect(safeAuthUrl("youtube", undefined)).toBeNull();
  });
  it("returns staff only to an approved origin on the Channels tab", () => {
    expect(connectReturnUrl(approvedOrigins[2])).toBe(`${approvedOrigins[2]}/social-media?tab=channels`);
    expect(connectReturnUrl("https://evil.example")).toBe(`${approvedOrigins[0]}/social-media?tab=channels`);
    expect(connectReturnUrl(null)).toBe(`${approvedOrigins[0]}/social-media?tab=channels`);
  });
  it("uses one profile and refuses two profile settings that disagree", () => {
    expect(resolveProfileId("p1", undefined)).toEqual({ state: "ok", profileId: "p1" });
    expect(resolveProfileId(undefined, " p1 ")).toEqual({ state: "ok", profileId: "p1" });
    expect(resolveProfileId("p1", "p1")).toEqual({ state: "ok", profileId: "p1" });
    expect(resolveProfileId("p1", "p2")).toEqual({ state: "mismatch" });
    expect(resolveProfileId("", undefined)).toEqual({ state: "missing" });
  });
});
