import { describe, expect, it, vi } from "vitest";
import { replyToStaffGreeting, requestedWhatsAppHandoff } from "@/lib/whatsapp-greeting.server";
import { WHATSAPP_PHONE_NUMBER_ID, type InboundEvent } from "@/lib/whatsapp-inbound";

describe("explicit WhatsApp handoff", () => {
  it.each([
    ["Can you call me right now?", "call_now"],
    ["I want to speak with someone immediately.", "call_now"],
    ["I'd like to speak with someone now. Please call me", "call_now"],
    ["I’d like to speak to someone now. Please call me.", "call_now"],
    ["Could I speak with the team right away?", "call_now"],
    ["Can we schedule a consultation next Tuesday?", "consultation"],
    ["Please book an appointment for next week.", "consultation"],
    ["I’d like to schedule a consultation next week.", "consultation"],
    ["Do not call me now.", null],
    ["No need to schedule a call.", null],
    ["How much is a consultation?", null],
    ["Call me tomorrow. Can you give me a quote now?", null],
    ["I'd like to speak with someone next week.", null],
  ])("classifies %s from the current message", (message, expected) => {
    expect(requestedWhatsAppHandoff(message)).toBe(expected);
  });

  it("queues the staff call before acknowledging the customer's request", async () => {
    const now = Date.now();
    const event: InboundEvent = {
      type: "text",
      phone_number_id: WHATSAPP_PHONE_NUMBER_ID,
      message_id: "wamid.fixture",
      from: "+919000000000",
      name: "Fixture",
      text: "I d like to speak with someone now. Please call me",
      timestamp: String(Math.floor(now / 1000)),
    };
    const queue = vi.fn().mockResolvedValue(true);
    const findEnquiry = vi.fn().mockResolvedValue("ENQ-FIXTURE");
    const send = vi.fn<typeof fetch>().mockImplementation(async () =>
      Response.json({ messages: [{ id: "wamid.replyfixture" }] }),
    );
    const result = await replyToStaffGreeting(
      event,
      {
        LOVABLE_API_KEY: "fixture", WHATSAPP_API_KEY: "fixture",
        N8N_RIYA_PILOT_URL: "https://n8n-mw1q.srv1084415.hstgr.cloud/webhook/sales360-riya-whatsapp-pilot",
        N8N_RIYA_PILOT_KEY: "fixture",
      },
      vi.fn().mockResolvedValue(false),
      send,
      now,
      findEnquiry,
      async () => ({ enquiry_reference: "ENQ-FIXTURE", history: [] }),
      async () => true,
      queue,
    );
    expect(queue).toHaveBeenCalledOnce();
    expect(queue).toHaveBeenCalledWith(event, "call_now", event.text);
    expect(result).toMatchObject({
      state: "accepted",
      reply: expect.stringContaining("passed your request to the team for an urgent callback"),
    });
    expect(send.mock.calls.map(([url]) => url)).toEqual([
      "https://connector-gateway.lovable.dev/whatsapp/messages",
      "https://connector-gateway.lovable.dev/whatsapp/messages",
    ]);
  });
});
