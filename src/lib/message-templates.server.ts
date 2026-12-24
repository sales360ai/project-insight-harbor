// Server-only: reads provider templates through the connector gateway. Read-only; nothing here sends a message.
import {
  parseBrevoTemplate,
  parseWhatsAppTemplate,
  type ProviderTemplate,
  type TemplateCatalogue,
  type TemplateChannel,
} from "./message-templates-model";

const GATEWAY = "https://connector-gateway.lovable.dev";
const BREVO_API = "https://api.brevo.com/v3";
const MAX_PAGES = 20;
type Fetcher = typeof fetch;
type Env = Record<string, string | undefined>;
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

async function read(
  fetcher: Fetcher,
  env: Env,
  connector: "whatsapp" | "brevo",
  keyName: string,
  path: string,
) {
  const gatewayKey = env["LOVABLE_API_KEY"],
    key = env[keyName];
  if (!key || (!gatewayKey && !(connector === "brevo" && !key.startsWith("lovc_"))))
    return { ok: false as const, status: 0, connected: false };
  let res: Response;
  try {
    // A Brevo key saved directly in project secrets is Brevo's own key: read Brevo itself. A connector key (lovc_) goes through the gateway.
    const direct = connector === "brevo" && !key.startsWith("lovc_");
    res = await fetcher(direct ? `${BREVO_API}${path}` : `${GATEWAY}/${connector}${path}`, {
      headers: direct
        ? { "api-key": key, Accept: "application/json" }
        : { Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": key },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { ok: false as const, status: 0, connected: true };
  }
  if (!res.ok) {
    console.error(`template catalogue ${connector} status ${res.status}`);
    const blockedIp = /unrecognised IP/i.test(await res.text().catch(() => ""));
    return { ok: false as const, status: res.status, connected: true, blockedIp };
  }
  try {
    return { ok: true as const, body: obj(await res.json()) };
  } catch {
    return { ok: false as const, status: res.status, connected: true };
  }
}
const failed = (
  provider: string,
  r: { status: number; connected: boolean; blockedIp?: boolean },
  missing: string,
): TemplateCatalogue => ({
  connected: r.connected,
  templates: [],
  total: 0,
  error: !r.connected
    ? missing
    : r.blockedIp
      ? `${provider} blocked this app's server address (HTTP ${r.status}). In Brevo, open Security → Authorised IPs and turn off the IP restriction for API keys, then refresh.`
      : r.status === 401 || r.status === 403
        ? `${provider} refused the template list (HTTP ${r.status}). The connection needs permission to read templates.`
        : r.status
          ? `${provider} could not return templates right now (HTTP ${r.status}). Try again.`
          : `${provider} did not answer in time. Try again.`,
});

/** Every page of Meta templates; only provider-approved ones are returned, `total` counts all of them. */
export async function whatsappCatalogue(
  env: Env,
  fetcher: Fetcher = fetch,
): Promise<TemplateCatalogue> {
  const all: ProviderTemplate[] = [];
  let after = "";
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const r = await read(
      fetcher,
      env,
      "whatsapp",
      "WHATSAPP_API_KEY",
      `/message_templates?fields=id,name,status,language,category,components&limit=100${after ? `&after=${encodeURIComponent(after)}` : ""}`,
    );
    if (!r.ok)
      return failed(
        "WhatsApp",
        r,
        "WhatsApp Business is not connected to this app. Connect it under Connectors → WhatsApp Business.",
      );
    const rows = Array.isArray(r.body["data"]) ? r.body["data"] : [];
    for (const row of rows) {
      const t = parseWhatsAppTemplate(row);
      if (t) all.push(t);
    }
    const paging = obj(r.body["paging"]);
    const next = obj(paging["cursors"])["after"];
    if (!rows.length || !paging["next"] || typeof next !== "string" || next === after) break;
    after = next;
  }
  return {
    connected: true,
    templates: all.filter((t) => t.status === "APPROVED"),
    total: all.length,
    error: null,
  };
}

/** Every page of saved Brevo email templates, with sanitised HTML. */
export async function brevoCatalogue(
  env: Env,
  fetcher: Fetcher = fetch,
): Promise<TemplateCatalogue> {
  const all: ProviderTemplate[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const r = await read(
      fetcher,
      env,
      "brevo",
      "BREVO_API_KEY",
      `/smtp/templates?limit=50&offset=${page * 50}&sort=desc`,
    );
    if (!r.ok)
      return failed(
        "Brevo",
        r,
        "Brevo is not connected to this app, so saved email templates cannot be read. Save a Brevo key as BREVO_API_KEY or link Brevo under Connectors.",
      );
    const rows = Array.isArray(r.body["templates"]) ? r.body["templates"] : [];
    for (const row of rows) {
      const t = parseBrevoTemplate(row);
      if (t) all.push(t);
    }
    const count = Number(r.body["count"] ?? 0);
    if (!rows.length || all.length >= count) break;
  }
  return { connected: true, templates: all, total: all.length, error: null };
}

export const providerCatalogue = (channel: TemplateChannel, env: Env, fetcher: Fetcher = fetch) =>
  channel === "WhatsApp" ? whatsappCatalogue(env, fetcher) : brevoCatalogue(env, fetcher);
