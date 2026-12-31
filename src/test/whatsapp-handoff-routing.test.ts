import { describe, expect, it, vi } from "vitest";
import { replyToStaffGreeting, requestedWhatsAppHandoff } from "@/lib/whatsapp-greeting.server";
import { WHATSAPP_PHONE_NUMBER_ID, type InboundEvent } from "@/lib/whatsapp-inbound";
import {
  ADVISOR_CALLBACK_BRANCH,
  ADVISOR_OUTBOUND_LINE,
  INTERNAL_ADVISOR,
  requestUrgentStaffCall,
} from "@/lib/whatsapp-staff-alert.server";

describe("explicit WhatsApp handoff", () => {
  it("uploads Ogg Opus and explicitly sends a WhatsApp voice message", async () => {
    const now = Date.now();
    const event: InboundEvent = {
      type: "text", phone_number_id: WHATSAPP_PHONE_NUMBER_ID, message_id: "wamid.voicefixture",
      from: "+919000000000", name: "Fixture", text: "[WhatsApp voice note]\nCan we schedule a consultation?",
      timestamp: String(Math.floor(now / 1000)),
    };
    const send = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (String(url).endsWith("/audio/speech"))
        return new Response("OggS" + "\0".repeat(24) + "OpusHead");
      if (String(url).endsWith("/media")) return Response.json({ id: "123456" });
      return Response.json({ messages: [{ id: "wamid.voiceout" }] });
    });
    const result = await replyToStaffGreeting(event, {
      LOVABLE_API_KEY: "fixture", WHATSAPP_API_KEY: "fixture", OPENAI_API_KEY: "fixture",
      WHATSAPP_GRAPH_ACCESS_TOKEN: "fixture",
      N8N_RIYA_PILOT_URL: "https://n8n-mw1q.srv1084415.hstgr.cloud/webhook/sales360-riya-whatsapp-pilot",
      N8N_RIYA_PILOT_KEY: "fixture",
    }, async () => false, send, now, async () => "ENQ-FIXTURE",
    async () => ({ enquiry_reference: "ENQ-FIXTURE", history: [] }), async () => true, async () => true);
    expect(result).toMatchObject({ state: "accepted", format: "voice" });
    expect(JSON.parse(String(send.mock.calls[1]?.[1]?.body))).toMatchObject({ response_format: "opus" });
    const form = send.mock.calls[2]?.[1]?.body as FormData;
    expect(form.get("file")).toMatchObject({ name: "riya-reply.ogg", type: "audio/ogg" });
    expect(JSON.parse(String(send.mock.calls[3]?.[1]?.body))).toMatchObject({
      type: "audio", audio: { id: "123456", voice: true },
    });
  });

  it.each([
    ["Can you call me right now?", "call_now"],
    ["I want to speak with someone immediately.", "call_now"],
    ["I'd like to speak with someone now. Please call me", "call_now"],
    ["I’d like to speak to someone now. Please call me.", "call_now"],
    ["Could I speak with the team right away?", "call_now"],
    ["I’d like to discuss this right away.", "call_now"],
    ["Can we book a consultation call right now?", "call_now"],
    ["Can we book a consultation right now for next week?", "consultation"],
    ["Please book a consultation now for 10 tomorrow.", "consultation"],
    ["Can we schedule a consultation next Tuesday?", "consultation"],
    ["Could you arrange a short consultation next week to review our current enquiry flow? Tuesday afternoon would work for me.", "consultation"],
    ["Can we arrange a quick consultation call right now?", "call_now"],
    ["Do you offer a free initial consultation?", null],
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
      reply: "I’ve passed your callback request to our team as a priority.",
    });
    expect(send.mock.calls.map(([url]) => url)).toEqual([
      "https://connector-gateway.lovable.dev/whatsapp/messages",
      "https://connector-gateway.lovable.dev/whatsapp/messages",
    ]);
  });
});

describe("urgent staff call caller ID", () => {
  it.each([
    [ADVISOR_OUTBOUND_LINE, "requested"],
    ["phnum_2701m9w9mcjxfmavvbgaxk0787vn", "unconfirmed"],
  ])("dispatches only through the Advisor’s own line", async (phoneId, expected) => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({
        data: {
          state: "claimed", agent_id: INTERNAL_ADVISOR, agent_phone_number_id: phoneId,
          to_number: "+919000000000", lead_reference: "ENQ-FIXTURE", decision_token: "0".repeat(64),
        },
        error: null,
      })
      .mockResolvedValueOnce({ data: true, error: null });
    const send = vi.fn<typeof fetch>().mockImplementation(async () =>
      Response.json({ success: true, conversation_id: "conv_fixture" }),
    );
    expect(await requestUrgentStaffCall("TSK-FIXTURE", "fixture", rpc, send)).toBe(expected);
    if (expected === "unconfirmed") {
      expect(send).not.toHaveBeenCalled();
      return;
    }
    expect(send).toHaveBeenCalledOnce();
    expect(JSON.parse(String(send.mock.calls[0]?.[1]?.body))).toMatchObject({
      agent_id: INTERNAL_ADVISOR,
      agent_phone_number_id: ADVISOR_OUTBOUND_LINE,
      conversation_initiation_client_data: { branch_id: ADVISOR_CALLBACK_BRANCH },
    });
  });
});
