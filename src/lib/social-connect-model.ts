import type { Channel } from "./social-model";

/** Browser-safe rules for live social account connection through Zernio. No keys or provider calls live here. */
export const zernioPlatforms = ["facebook", "instagram", "twitter", "linkedin", "youtube", "googlebusiness"] as const;
export type ZernioPlatform = (typeof zernioPlatforms)[number];
export const channelPlatform: Record<Channel, ZernioPlatform> = {
  Facebook: "facebook", Instagram: "instagram", Twitter: "twitter", LinkedIn: "linkedin", YouTube: "youtube", "Google Business": "googlebusiness",
};

/** The only origins a provider may send staff back to: the published app and its previews. */
export const approvedOrigins = [
  "https://project-insight-harbor.lovable.app",
  "https://preview--project-insight-harbor.lovable.app",
  "https://id-preview--d69e77fd-0bd2-4628-83c9-314d3015d645.lovable.app",
] as const;
/** Return address after hosted authorization. An origin that is not approved falls back to the published app. */
export function connectReturnUrl(origin: string | null | undefined) {
  const base = approvedOrigins.find((o) => o === origin) ?? approvedOrigins[0];
  return `${base}/social-media?tab=channels`;
}

const authDomains: Record<ZernioPlatform, string[]> = {
  facebook: ["facebook.com"],
  instagram: ["instagram.com", "facebook.com"],
  twitter: ["twitter.com", "x.com"],
  linkedin: ["linkedin.com"],
  youtube: ["accounts.google.com"],
  googlebusiness: ["accounts.google.com"],
};
/** Accepts only an HTTPS authorization address on the platform's own sign-in domain. */
export function safeAuthUrl(platform: ZernioPlatform, value: unknown): string | null {
  if (typeof value !== "string" || value.length > 4000) return null;
  let u: URL;
  try { u = new URL(value); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
  const host = u.hostname.toLowerCase();
  return authDomains[platform].some((d) => host === d || host.endsWith(`.${d}`)) ? u.href : null;
}

export type LiveAccount = { platform: ZernioPlatform; label: string; state: "Connected" | "Needs reconnect" };
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const list = (body: unknown): unknown[] | null => (Array.isArray(body) ? body : Array.isArray(obj(body)?.["accounts"]) ? (obj(body)?.["accounts"] as unknown[]) : null);
const idOf = (v: unknown): string | null => (typeof v === "string" ? v : typeof obj(v)?.["_id"] === "string" ? (obj(v)?.["_id"] as string) : typeof obj(v)?.["id"] === "string" ? (obj(v)?.["id"] as string) : null);

/**
 * Reduces the provider's account lists to public labels and a connection state.
 * Accounts of another profile, unknown platforms and every other field (ids, tokens, metadata) are dropped.
 * Returns null when either list cannot be read, so a failed read is never shown as "no accounts".
 */
export function publicAccounts(all: unknown, needingReconnect: unknown, profileId: string): LiveAccount[] | null {
  const rows = list(all); const broken = list(needingReconnect);
  if (!rows || !broken || !profileId) return null;
  const brokenIds = new Set(broken.map((a) => idOf(obj(a)?.["_id"])).filter((x): x is string => !!x));
  const out: LiveAccount[] = [];
  for (const raw of rows) {
    const a = obj(raw);
    if (!a || idOf(a["profileId"]) !== profileId) continue;
    const platform = zernioPlatforms.find((p) => p === a["platform"]);
    if (!platform) continue;
    const name = [a["displayName"], a["username"]].find((x): x is string => typeof x === "string" && !!x.trim());
    const id = idOf(a["_id"]);
    out.push({ platform, label: (name ?? "Account").trim().slice(0, 80), state: a["isActive"] === false || (!!id && brokenIds.has(id)) ? "Needs reconnect" : "Connected" });
  }
  return out;
}

export type ConnectGate = "ok" | "admin" | "mfa";

export function facebookPublishTarget(all: unknown, disconnected: unknown, profileId: string) {
  const accounts = list(all);
  const broken = list(disconnected);
  if (!accounts || !broken || !profileId) return null;
  const facebook = accounts.map(obj).filter((a) =>
    a?.["platform"] === "facebook" && idOf(a["profileId"]) === profileId);
  if (facebook.length !== 1) return null;
  const account = facebook[0]!;
  const id = idOf(account["_id"]) ?? idOf(account["id"]);
  if (!id || account["isActive"] === false ||
      broken.some((a) => (idOf(obj(a)?.["_id"]) ?? idOf(obj(a)?.["id"])) === id)) return null;
  const name = [account["displayName"], account["username"]].find(
    (value): value is string => typeof value === "string" && !!value.trim());
  return name ? { id, label: name.trim().slice(0, 80) } : null;
}

export function publishedFacebookPost(body: unknown) {
  const post = obj(obj(body)?.["post"]);
  const platforms = post?.["platforms"];
  if (!Array.isArray(platforms) || platforms.length !== 1) return null;
  const facebook = obj(platforms[0]);
  if (facebook?.["platform"] !== "facebook" || facebook["status"] !== "published") return null;
  const url = safeAuthUrl("facebook", facebook["platformPostUrl"]);
  const id = idOf(post);
  return url && id ? { url, id } : null;
}
/** Starting authorization needs an administrator signed in with two-step verification. */
export function connectGate(isAdmin: boolean, isSuperAdmin: boolean, aal: unknown): ConnectGate {
  if (aal !== "aal2") return isSuperAdmin ? "mfa" : "admin";
  return isAdmin ? "ok" : "admin";
}
export const gateMessage: Record<Exclude<ConnectGate, "ok">, string> = {
  admin: "Only a Super Admin signed in with two-step verification can connect or reconnect accounts.",
  mfa: "Two-step verification is required on your Super Admin sign-in before you can connect or reconnect accounts.",
};

export type ProfileSetting = { state: "ok"; profileId: string } | { state: "missing" | "mismatch" };
/** ZERNIO_PROFILE_ID is the standard name; ZERNIO_SOCIAL_PROFILE_ID is an accepted alias. When both are set they must agree. */
export function resolveProfileId(primary: string | undefined, alias: string | undefined): ProfileSetting {
  const a = primary?.trim() || ""; const b = alias?.trim() || "";
  if (a && b && a !== b) return { state: "mismatch" };
  return a || b ? { state: "ok", profileId: a || b } : { state: "missing" };
}
