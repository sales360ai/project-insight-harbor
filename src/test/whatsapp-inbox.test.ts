import { describe, expect, it } from "vitest";
import type { CommandRecord } from "@/lib/command-model";
import { inboxTakenOver, visibleInboxRecord, whatsappThreads } from "@/lib/whatsapp-inbox-model";

function inbox(overrides: Partial<CommandRecord> = {}): CommandRecord {
  return {
    id: "first-message",
    related_record_id: "first-enquiry",
    module: "inbox",
    title: "WhatsApp contact",
    customer_key: "customer-a",
    source: "AI Command Centre — WhatsApp Test",
    environment: "Test",
    is_demo: false,
    updated_at: "2026-12-26T10:00:00Z",
    details: { channel: "WhatsApp", phone: "+12025550189", whatsapp_provider_state: "Live" },
    ...overrides,
  } as CommandRecord;
}

describe("live WhatsApp inbox", () => {
  it("keeps sample threads out and groups new messages under the same phone number", () => {
    const first = inbox();
    const next = inbox({
      id: "next-message",
      related_record_id: "next-enquiry",
      updated_at: "2026-12-26T10:01:00Z",
    });
    const differentPhone = inbox({
      id: "other-message",
      details: { channel: "WhatsApp", phone: "+12025550190", whatsapp_provider_state: "Live" },
    });
    const sample = inbox({
      id: "sample",
      details: { channel: "WhatsApp", whatsapp_provider_state: "Test" },
    });
    const records = [first, next, differentPhone, sample];
    const visible = records.filter((row) => visibleInboxRecord(row, false));
    expect(visible).toHaveLength(3);
    expect(visibleInboxRecord(sample, true)).toBe(true);
    const threads = whatsappThreads(visible, records);
    expect(threads).toHaveLength(2);
    expect(threads[0]?.members.map((row) => row.id)).toEqual(["next-message", "first-message"]);
  });

  it("respects an explicit resume over a stale takeover flag", () => {
    expect(
      inboxTakenOver(
        inbox({
          details: { channel: "WhatsApp", human_takeover: true, whatsapp_staff_takeover: false },
        }),
      ),
    ).toBe(false);
  });
});
