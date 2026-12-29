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
      const gatewayKey = process.env["LOVABLE_API_KEY"];
      const connectionKey = process.env["WHATSAPP_API_KEY"];
      errorCode = "connector_unavailable";
      if (gatewayKey && connectionKey) {
        state = "unconfirmed";
        errorCode = null;
        const parameters = whatsappBodyParameters(template, job.parameters);
        const response = await fetch("https://connector-gateway.lovable.dev/whatsapp/messages", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${gatewayKey}`,
            "X-Connection-Api-Key": connectionKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: job.recipient.slice(1),
            type: "template",
            template: {
              name: job.name,
              language: { code: job.language },
              ...(parameters.length ? { components: [{ type: "body", parameters }] } : {}),
            },
          }),
          redirect: "error",
          signal: AbortSignal.timeout(12000),
        });
        const result = await response.json().catch(() => null);
        const messageId = result?.messages?.[0]?.id;
        if (
          response.ok &&
          typeof messageId === "string" &&
          /^wamid\.[\w.+=/-]{4,490}$/.test(messageId)
        ) {
          state = "accepted";
          providerId = messageId;
        } else if (response.status >= 400 && response.status < 500) {
          state = "rejected";
          if (Number.isInteger(result?.error?.code)) errorCode = String(result.error.code);
        }
      }
    }
  } catch {
    // If the send timed out, the provider may still have received the request. Keep its state unconfirmed.
  }
  const result = await deliveryRpc("command_finish_whatsapp_template_job", {
    _id: id,
    _state: state,
    _provider: providerId,
    _error: errorCode,
  });
  return new Response(null, { status: result.error ? 503 : 204 });
}
