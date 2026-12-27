import { describe, expect, it } from "vitest";
import { requestedWhatsAppHandoff } from "@/lib/whatsapp-greeting.server";

describe("explicit WhatsApp handoff", () => {
  it.each([
    ["Can you call me right now?", "call_now"],
    ["I want to speak with someone immediately.", "call_now"],
    ["Can we schedule a consultation next Tuesday?", "consultation"],
    ["Please book an appointment for next week.", "consultation"],
    ["Do not call me now.", null],
    ["No need to schedule a call.", null],
    ["How much is a consultation?", null],
    ["Call me tomorrow. Can you give me a quote now?", null],
  ])("classifies %s from the current message", (message, expected) => {
    expect(requestedWhatsAppHandoff(message)).toBe(expected);
  });
});
