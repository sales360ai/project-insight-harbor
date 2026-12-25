import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { connectGate, connectReturnUrl, facebookPublishTarget, publicAccounts, safeAuthUrl, zernioPlatforms, type ConnectGate, type LiveAccount } from "./social-connect-model";

type Ctx = { supabase: unknown; userId: string; claims: Record<string, unknown> };
type Rpc = { rpc: (n: string, a?: object) => PromiseLike<{ data: unknown; error: { code?: string } | null }> };
async function gateFor(context: Ctx): Promise<ConnectGate> {
  const db = context.supabase as Rpc & { from: (t: string) => { select: (c: string) => { eq: (c: string, v: string) => PromiseLike<{ data: { role: string }[] | null }> } } };
  const [admin, roles] = await Promise.all([db.rpc("command_is_admin"), db.from("command_user_roles").select("role").eq("user_id", context.userId)]);
  return connectGate(admin.data === true, (roles.data ?? []).some((r) => r.role === "Super Admin"), context.claims["aal"]);
}
const config = () => {
  const key = process.env["ZERNIO_API_KEY"];
  const profileId = process.env["ZERNIO_SOCIAL_PROFILE_ID"] || process.env["ZERNIO_PROFILE_ID"];
  if (process.env["ZERNIO_SOCIAL_PROFILE_ID"] && process.env["ZERNIO_PROFILE_ID"] &&
      process.env["ZERNIO_SOCIAL_PROFILE_ID"] !== process.env["ZERNIO_PROFILE_ID"]) {
    return null;
  }
  return key && profileId ? { key, profileId } : null;
};

export type LiveChannels = { state: "ready" | "setup_required" | "failed" | "denied"; accounts: LiveAccount[]; gate: ConnectGate; facebookPage?: string };

/** Live connection status for the configured Zernio profile. Returns public labels and state only. */
export const listSocialAccounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<LiveChannels> => {
    const can = await (context.supabase as unknown as Rpc).rpc("command_can", { _module: "campaigns", _action: "view" });
    if (can.data !== true) return { state: "denied", accounts: [], gate: "admin" };
    const gate = await gateFor(context);
    const cfg = config();
    if (!cfg) return { state: "setup_required", accounts: [], gate };
    const { zernioGet } = await import("./social-connect.server");
    const [all, broken] = await Promise.all([
      zernioGet("/accounts", { profileId: cfg.profileId }, cfg.key),
      zernioGet("/accounts", { profileId: cfg.profileId, status: "disconnected" }, cfg.key),
    ]);
    const accounts = all.ok && broken.ok ? publicAccounts(all.body, broken.body, cfg.profileId) : null;
    const page = gate === "ok" && all.ok && broken.ok ? facebookPublishTarget(all.body, broken.body, cfg.profileId) : null;
    return accounts
      ? { state: "ready", accounts, gate, ...(page ? { facebookPage: page.label } : {}) }
      : { state: "failed", accounts: [], gate };
  });

export const publishFacebookFromCommandCentre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value) => z.object({
    content: z.string().trim().min(1).max(5000),
    page: z.string().min(1).max(80),
  }).strict().parse(value))
  .handler(async ({ context, data }) => {
    if (await gateFor(context) !== "ok") return { state: "denied" } as const;
    const cfg = config();
    if (!cfg) return { state: "unavailable" } as const;
    const { zernioGet, publishFacebookText } = await import("./social-connect.server");
    const [all, broken] = await Promise.all([
      zernioGet("/accounts", { profileId: cfg.profileId }, cfg.key),
      zernioGet("/accounts", { profileId: cfg.profileId, status: "disconnected" }, cfg.key),
    ]);
    const page = all.ok && broken.ok ? facebookPublishTarget(all.body, broken.body, cfg.profileId) : null;
    if (!page || page.label !== data.page) return { state: "unavailable" } as const;
    return publishFacebookText(cfg.key, page.id, data.content);
  });

export type ConnectStart = { ok: true; url: string } | { ok: false; reason: "admin" | "mfa" | "setup" | "failed" };

/** Starts hosted authorization for one platform. Administrators with two-step verification only; the return address is built here, never taken from the browser. */
export const startSocialConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ platform: z.enum(zernioPlatforms) }).parse(v))
  .handler(async ({ context, data }): Promise<ConnectStart> => {
    const gate = await gateFor(context);
    if (gate !== "ok") return { ok: false, reason: gate };
    const cfg = config();
    if (!cfg) return { ok: false, reason: "setup" };
    const { zernioGet } = await import("./social-connect.server");
    const r = await zernioGet(`/connect/${data.platform}`, { profileId: cfg.profileId, redirect_url: connectReturnUrl(getRequest().headers.get("origin")) }, cfg.key);
    const url = r.ok && r.body && typeof r.body === "object" ? safeAuthUrl(data.platform, (r.body as Record<string, unknown>)["authUrl"]) : null;
    if (!url) { if (r.ok) console.error("zernio connect returned an unexpected authorization address", data.platform); return { ok: false, reason: "failed" }; }
    return { ok: true, url };
  });
