import { publishedFacebookPost } from "./social-connect-model";

const base = "https://zernio.com/api/v1";

export async function publishFacebookText(key: string, accountId: string, content: string) {
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([accountId, content])));
    const hex = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join("");
    const requestId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
    const response = await fetch(`${base}/posts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`, Accept: "application/json",
        "Content-Type": "application/json", "X-Request-Id": requestId,
      },
      body: JSON.stringify({ content, platforms: [{ platform: "facebook", accountId }], publishNow: true }),
      signal: AbortSignal.timeout(25000),
      redirect: "error",
    });
    if (!response.ok) return { state: response.status === 409 ? "duplicate" : response.status >= 500 ? "unconfirmed" : "rejected" } as const;
    const post = publishedFacebookPost(await response.json());
    return post ? { state: "published" as const, ...post } : { state: "unconfirmed" as const };
  } catch {
    return { state: "unconfirmed" as const };
  }
}

/** Server-only read from Zernio. The key, the address and the response body are never logged; only the status code is. */
export async function zernioGet(path: string, query: Record<string, string>, key: string): Promise<{ ok: true; body: unknown } | { ok: false; status: number }> {
  try {
    const r = await fetch(`${base}${path}?${new URLSearchParams(query).toString()}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: AbortSignal.timeout(12000), redirect: "error",
    });
    if (!r.ok) { console.error("zernio request failed", path.split("/")[1], r.status); return { ok: false, status: r.status }; }
    return { ok: true, body: await r.json() };
  } catch {
    console.error("zernio request failed", path.split("/")[1], "network");
    return { ok: false, status: 0 };
  }
}
