import type { CommandRecord } from "./command-model";
import { detailsOf, text } from "./sales-model";

export type InboxMessage = {
  id: string;
  direction: "Inbound" | "Outbound";
  text: string;
  timestamp: string;
  delivery: string;
  author?: string;
};

const verifiedSource = "AI Command Centre — WhatsApp Test";
export const isWhatsApp = (row: CommandRecord) => detailsOf(row)["channel"] === "WhatsApp";
export const isVerifiedWhatsApp = (row: CommandRecord) =>
  isWhatsApp(row) && !row.is_demo && row.source === verifiedSource && !!row.related_record_id;
export const isLiveWhatsApp = (row: CommandRecord) =>
  isVerifiedWhatsApp(row) && detailsOf(row)["whatsapp_provider_state"] === "Live";
export const visibleInboxRecord = (row: CommandRecord, demo: boolean) =>
  row.module === "inbox" && (demo || !isWhatsApp(row) || isLiveWhatsApp(row));
export const inboxActivity = (row: CommandRecord) =>
  text(detailsOf(row)["last_activity"], row.updated_at);
export const inboxTakenOver = (row: CommandRecord) => {
  const d = detailsOf(row);
  if (isVerifiedWhatsApp(row)) {
    return (
      d["whatsapp_staff_takeover"] === true ||
      (d["whatsapp_staff_takeover"] === undefined &&
        d["human_takeover"] === true &&
        d["reply_decision"] !== "staff_review" &&
        d["reply_decision"] !== "opt_out")
    );
  }
  return d["human_takeover"] === true;
};

export function whatsappThreads(inbox: CommandRecord[], records: CommandRecord[]) {
  const byId = new Map(records.map((row) => [row.id, row]));
  const customers = new Map(
    records.filter((row) => row.module === "customers").map((row) => [row.customer_key, row]),
  );
  const threads = new Map<
    string,
    {
      head: CommandRecord;
      members: CommandRecord[];
      name: string;
      phone: string;
    }
  >();
  for (const row of [...inbox].sort((a, b) => inboxActivity(b).localeCompare(inboxActivity(a)))) {
    const lead = row.related_record_id ? byId.get(row.related_record_id) : undefined;
    const customer = row.customer_key ? customers.get(row.customer_key) : undefined;
    const phone = isWhatsApp(row)
      ? text(detailsOf(row)["phone"], lead ? text(detailsOf(lead)["phone"], "") : "").trim()
      : "";
    const verifiedPhone = /^\+[1-9]\d{6,14}$/.test(phone) ? phone : "";
    const key =
      isVerifiedWhatsApp(row) && row.customer_key
        ? JSON.stringify([row.environment, row.customer_key, verifiedPhone])
        : row.id;
    const current = threads.get(key);
    if (current) {
      current.members.push(row);
    } else {
      threads.set(key, {
        head: row,
        members: [row],
        phone: verifiedPhone || (customer ? text(detailsOf(customer)["phone"], "") : ""),
        name: isWhatsApp(row) ? customer?.title || verifiedPhone || row.title : row.title,
      });
    }
  }
  return [...threads.values()];
}

export function orderedWhatsAppMessages(members: CommandRecord[], outbound: InboxMessage[]) {
  const byId = new Map<string, InboxMessage>();
  for (const row of members) {
    const messages = detailsOf(row)["messages"];
    if (!Array.isArray(messages)) continue;
    messages.forEach((value, index) => {
      if (!value || typeof value !== "object") return;
      const message = value as Record<string, unknown>;
      const id = text(message["id"], `${row.id}:${index}`);
      byId.set(id, {
        id,
        direction: message["direction"] === "Outbound" ? "Outbound" : "Inbound",
        text: text(message["text"], ""),
        timestamp: text(message["timestamp"], row.created_at),
        delivery: text(message["delivery"], ""),
      });
    });
  }
  for (const message of outbound) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}
