import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  renderTemplate,
  whatsappBodyParameters,
  type ProviderTemplate,
} from "./message-templates-model";
import { whatsappCatalogue } from "./message-templates.server";

export async function deliveryRpc<T>(name: string, args: object) {
  const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (
    name: string,
    args: object,
  ) => PromiseLike<{ data: T | null; error: { message: string } | null }>;
  return await rpc(name, args);
}

export async function approvedWhatsAppTemplate(name: string, language: string) {
  const { templates, error } = await whatsappCatalogue(process.env);
  const template = templates.find((entry) => entry.name === name && entry.language === language);
  if (!template?.sendable || template.unsupported || !template.category)
    throw new Error(error ?? "This WhatsApp template is unavailable.");
  return template;
}

export function templateBody(template: ProviderTemplate, values: Record<string, string>) {
  const rendered = renderTemplate(template, values);
  if (
    rendered.missing.length ||
    template.variables.some((key) => !/^\d+$/.test(key) || /[\r\n\t]| {4,}/.test(values[key] ?? ""))
  )
    throw new Error("Fill in every numbered WhatsApp template variable.");
  return rendered.preview;
}

type Job = {
  recipient: string;
  name: string;
  language: string;
  category: string;
  body: string;
  parameters: Record<string, string>;
};

export async function dispatchMeeraWhatsAppFollowup(id: string, token: string) {
  const claim = await deliveryRpc<{ recipient: string; topic: string | null }>(
    "command_claim_meera_whatsapp_followup",
    { _id: id, _token: token },
  );
  if (claim.error) return new Response(null, { status: 503 });
  if (!claim.data) return new Response(null, { status: 204 });

  const gatewayKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["WHATSAPP_API_KEY"];
  const body =
    claim.data.topic === "retail_automation"
      ? [
          "Hi, thanks for speaking with Meera from Sales360. Here’s the retail automation overview you asked for.",
          "• Product questions: answer common questions about products on WhatsApp and route more complex questions to your team.",
          "• Checkout recovery: remind shoppers who leave items at checkout, where your store integration and messaging permissions support it.",
          "• Order updates: send updates when an order is confirmed, shipped or delivered.",
          "• Repeat purchases: send relevant reorder reminders to customers who have opted in.",
          "Which part would you like to automate first?",
        ].join("\n\n")
      : null;
  let state = "blocked";
  let providerId: string | null = null;
  if (gatewayKey && connectionKey && body) {
    state = "unconfirmed";
    try {
      const response = await fetch("https://connector-gateway.lovable.dev/whatsapp/messages", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${gatewayKey}`,
          "X-Connection-Api-Key": connectionKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: claim.data.recipient.slice(1),
          type: "text",
          text: { body },
        }),
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      const payload = await response.json().catch(() => null);
      const messageId = payload?.messages?.[0]?.id;
      if (
        response.ok &&
        typeof messageId === "string" &&
        /^wamid\.[\w.+=/-]{4,490}$/.test(messageId)
      ) {
        state = "accepted";
        providerId = messageId;
      } else if (response.status >= 400 && response.status < 500) {
        state = "rejected";
      }
    } catch {
      // An uncertain send is recorded once. Dispatching again could duplicate it.
    }
  }
  const saved = await deliveryRpc("command_finish_meera_whatsapp_followup", {
    _id: id,
    _state: state,
    _provider: providerId,
  });
  return new Response(null, { status: saved.error ? 503 : 204 });
}

export async function sendApprovedWhatsAppTemplate(
  recipient: string,
  template: ProviderTemplate,
  values: Record<string, string>,
) {
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["WHATSAPP_API_KEY"];
  if (!gatewayKey || !connectionKey)
    return { state: "blocked", providerId: null, errorCode: "connector_unavailable" };

  const parameters = whatsappBodyParameters(template, values);
  try {
    const response = await fetch("https://connector-gateway.lovable.dev/whatsapp/messages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${gatewayKey}`,
        "X-Connection-Api-Key": connectionKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: recipient.slice(1),
        type: "template",
        template: {
          name: template.name,
          language: { code: template.language },
          ...(parameters.length ? { components: [{ type: "body", parameters }] } : {}),
        },
      }),
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    const result = await response.json().catch(() => null);
    const messageId = result?.messages?.[0]?.id;
    if (response.ok && typeof messageId === "string" && /^wamid\.[\w.+=/-]{4,490}$/.test(messageId))
      return { state: "accepted", providerId: messageId, errorCode: null };
    if (response.status >= 400 && response.status < 500)
      return {
        state: "rejected",
        providerId: null,
        errorCode: Number.isInteger(result?.error?.code) ? String(result.error.code) : null,
      };
  } catch {
    // A timed-out send may have reached Meta. Keep it unconfirmed.
  }
  return { state: "unconfirmed", providerId: null, errorCode: null };
}

export async function dispatchWhatsAppTemplate(id: string, token: string) {
  const claim = await deliveryRpc<Job>("command_claim_whatsapp_template_job", {
    _id: id,
    _token: token,
  });
  if (claim.error) return new Response(null, { status: 503 });
  const job = claim.data;
  if (!job) return new Response(null, { status: 204 });

  let state = "blocked";
  let providerId: string | null = null;
  let errorCode: string | null = "approved_template_changed";
  try {
    const template = await approvedWhatsAppTemplate(job.name, job.language);
    if (template.category === job.category && templateBody(template, job.parameters) === job.body) {
      ({ state, providerId, errorCode } = await sendApprovedWhatsAppTemplate(
        job.recipient,
        template,
        job.parameters,
      ));
    }
  } catch {
    // Validation and catalogue failures leave the job blocked.
  }
  const result = await deliveryRpc("command_finish_whatsapp_template_job", {
    _id: id,
    _state: state,
    _provider: providerId,
    _error: errorCode,
  });
  return new Response(null, { status: result.error ? 503 : 204 });
}
