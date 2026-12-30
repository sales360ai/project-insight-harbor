import { ENQUIRY_ACK_TEMPLATE_ID } from "./enquiry-ack-model";
import { brevoCatalogue } from "./message-templates.server";
import {
  approvedWhatsAppTemplate,
  deliveryRpc,
  sendApprovedWhatsAppTemplate,
  templateBody,
} from "./whatsapp-template-delivery.server";

type Acknowledgement = {
  channel: "whatsapp" | "email";
  recipient: string;
  name: string | null;
  reference: string;
  service: string | null;
};

type DeliveryResult = { state: string; providerId: string | null; errorCode: string | null };

const blocked = (errorCode: string): DeliveryResult => ({
  state: "blocked",
  providerId: null,
  errorCode,
});

const recipientName = (job: Acknowledgement) =>
  (job.name ?? "").trim().replace(/\s+/g, " ").slice(0, 100) || "there";
const serviceName = (job: Acknowledgement) =>
  (job.service ?? "").trim().replace(/\s+/g, " ").slice(0, 150) || "your enquiry";

async function sendWhatsAppAcknowledgement(job: Acknowledgement): Promise<DeliveryResult> {
  const template = await approvedWhatsAppTemplate("sales360_enquiry_received", "en");
  if (template.category !== "UTILITY") return blocked("whatsapp_template_not_utility");

  const body = template.body;
  const values: Record<string, string> = {};
  let previous = 0;
  for (const match of body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) {
    const key = match[1];
    if (!key) continue;
    const prefix = body.slice(previous, match.index).trimEnd();
    previous = match.index + match[0].length;
    if (/\b(?:hi|hello|dear)[:,\s]*$/i.test(prefix)) {
      values[key] = recipientName(job);
    } else if (
      /\b(?:reference|enquiry id|inquiry id|ref)(?:\s+(?:is|number|no\.?))*[:#\s]*$/i.test(prefix)
    ) {
      values[key] = job.reference;
    } else if (/\b(?:regarding|about|for|service)[:\s]*$/i.test(prefix)) {
      values[key] = serviceName(job);
    }
  }
  if (template.variables.some((key) => !values[key]))
    return blocked("whatsapp_template_variables_unmapped");
  templateBody(template, values);
  return sendApprovedWhatsAppTemplate(job.recipient, template, values);
}

function brevoTransport() {
  const key = process.env["BREVO_API_KEY"];
  if (!key) return null;
  if (!key.startsWith("lovc_"))
    return { base: "https://api.brevo.com/v3", headers: new Headers({ "api-key": key }) };
  const gatewayKey = process.env["LOVABLE_API_KEY"];
  if (!gatewayKey) return null;
  return {
    base: "https://connector-gateway.lovable.dev/brevo",
    headers: new Headers({ Authorization: `Bearer ${gatewayKey}`, "X-Connection-Api-Key": key }),
  };
}

async function sendEmailAcknowledgement(job: Acknowledgement, id: string): Promise<DeliveryResult> {
  const transport = brevoTransport();
  if (!transport) return blocked("brevo_not_configured");

  const catalogue = await brevoCatalogue(process.env);
  if (catalogue.error)
    return blocked(/server address/.test(catalogue.error) ? "brevo_source_ip" : "brevo_catalogue");
  const template = catalogue.templates.find((entry) => entry.id === ENQUIRY_ACK_TEMPLATE_ID);
  if (!template?.sendable) return blocked("brevo_template_inactive_or_missing");

  const allowedParams = {
    enquiry_id: job.reference,
    service: serviceName(job),
  };
  if (template.variables.some((key) => !Object.hasOwn(allowedParams, key)))
    return blocked("brevo_template_variables_unmapped");

  transport.headers.set("Content-Type", "application/json");
  try {
    const response = await fetch(`${transport.base}/smtp/email`, {
      method: "POST",
      headers: transport.headers,
      body: JSON.stringify({
        templateId: Number(ENQUIRY_ACK_TEMPLATE_ID),
        to: [{ email: job.recipient, name: recipientName(job) }],
        params: allowedParams,
        headers: { IdempotencyKey: id },
        tags: ["website-enquiry-acknowledgement"],
      }),
      signal: AbortSignal.timeout(12000),
      redirect: "error",
    });
    const result = await response.json().catch(() => null);
    const providerId = result?.messageId;
    if (
      response.ok &&
      typeof providerId === "string" &&
      providerId.length &&
      providerId.length <= 320
    )
      return { state: "accepted", providerId, errorCode: null };
    if (response.status >= 400 && response.status < 500)
      return { state: "rejected", providerId: null, errorCode: `brevo_http_${response.status}` };
  } catch {
    // The provider may have accepted a timed-out send. Do not dispatch it again.
  }
  return { state: "unconfirmed", providerId: null, errorCode: null };
}

export async function dispatchWebsiteAcknowledgement(id: string, token: string) {
  const claim = await deliveryRpc<Acknowledgement>("command_claim_website_ack_job", {
    _id: id,
    _token: token,
  });
  if (claim.error) return new Response(null, { status: 503 });
  if (!claim.data) return new Response(null, { status: 204 });

  let result = blocked("acknowledgement_template_check");
  try {
    result =
      claim.data.channel === "whatsapp"
        ? await sendWhatsAppAcknowledgement(claim.data)
        : await sendEmailAcknowledgement(claim.data, id);
  } catch {
    // Template, catalogue and validation failures cannot move a job into a sent state.
  }
  const saved = await deliveryRpc("command_finish_website_ack_job", {
    _id: id,
    _state: result.state,
    _provider: result.providerId,
    _error: result.errorCode,
  });
  return new Response(null, { status: saved.error ? 503 : 204 });
}

export async function reconcileWebsiteEmailAcknowledgement(id: string, token: string) {
  const claim = await deliveryRpc<string>("command_claim_website_email_status", {
    _id: id,
    _token: token,
  });
  if (claim.error) return new Response(null, { status: 503 });
  const providerId = claim.data;
  const transport = brevoTransport();
  if (!providerId || !transport) return new Response(null, { status: 204 });

  const query = new URLSearchParams({ messageId: providerId, days: "2", limit: "25" });
  const response = await fetch(`${transport.base}/smtp/statistics/events?${query}`, {
    headers: transport.headers,
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  if (!response.ok) return new Response(null, { status: 204 });
  const payload = await response.json();
  const statuses = Array.isArray(payload?.events)
    ? payload.events
        .filter((event: { messageId?: string }) => event.messageId === providerId)
        .map((event: { event?: string }) => event.event)
    : [];
  const status = statuses.includes("delivered")
    ? "delivered"
    : statuses.some((event: string) =>
          ["hardBounce", "blocked", "invalid", "error"].includes(event),
        )
      ? "failed"
      : null;
  const saved =
    status &&
    (await deliveryRpc("command_finish_website_email_status", {
      _id: id,
      _provider: providerId,
      _status: status,
    }));
  return new Response(null, { status: saved && saved.error ? 503 : 204 });
}
