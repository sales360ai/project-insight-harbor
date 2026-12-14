const base = "https://zernio.com/api/v1";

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
