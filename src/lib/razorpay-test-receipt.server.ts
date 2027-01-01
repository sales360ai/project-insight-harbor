import { whatsappCatalogue } from "./message-templates.server";
import {
  deliveryRpc,
  sendApprovedWhatsAppTemplate,
  templateBody,
} from "./whatsapp-template-delivery.server";

type Receipt = { recipient: string; name: string; order: string; payment: string };

export function receiptTemplateValues(body: string, receipt: Receipt) {
  let offset = 0;
  const values: Record<string, string> = {};
  for (const match of body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) {
    const variable = match[1];
    if (!variable || values[variable]) continue;
    const before = body.slice(offset, match.index).trimEnd();
    offset = (match.index ?? 0) + match[0].length;
    if (/\b(?:hi|hello|dear)[:,\s]*$/i.test(before)) values[variable] = receipt.name;
    else if (/\b(?:order)(?:\s+(?:id|ref(?:erence)?|number))?[:#\s]*$/i.test(before))
      values[variable] = receipt.order;
    else if (/\b(?:payment|transaction)(?:\s+(?:id|ref(?:erence)?|number))[:#\s]*$/i.test(before))
      values[variable] = receipt.payment;
    else if (/\b(?:amount|of|paid|received)(?:\s+(?:is|of|INR|Rs\.?))*[:₹\s]*$/i.test(before))
      values[variable] = /(?:₹|INR|Rs\.?)\s*$/i.test(before) ? "2.00" : "₹2.00";
  }
  return values;
}

export async function dispatchRazorpayTestReceipt(id: string, token: string) {
  const claim = await deliveryRpc<Receipt>("command_claim_razorpay_test_receipt", {
    _id: id, _token: token,
  });
  if (claim.error) return new Response(null, { status: 503 });
  if (!claim.data) return new Response(null, { status: 204 });
  const receipt = claim.data;
  let result: { state: string; providerId: string | null; errorCode: string | null } = {
    state: "blocked", providerId: null, errorCode: "payment_template_unavailable",
  };
  try {
    const catalogue = await whatsappCatalogue(process.env);
    const matches = catalogue.templates.filter((entry) =>
      entry.name === "sales360_test_payment_confirmed" && entry.sendable &&
      !entry.unsupported && entry.category === "UTILITY");
    if (matches.length === 1) {
      const template = matches[0]!;
      result.errorCode = "payment_template_variables_unmapped";
      const values = receiptTemplateValues(template.body, receipt);
      templateBody(template, values);
      result = await sendApprovedWhatsAppTemplate(receipt.recipient, template, values);
    }
  } catch {
    // Record a blocked template check rather than claiming that WhatsApp received it.
  }
  const saved = await deliveryRpc("command_finish_razorpay_test_receipt", {
    _id: id, _state: result.state, _provider: result.providerId, _error: result.errorCode,
  });
  return new Response(null, { status: saved.error ? 503 : 204 });
}
