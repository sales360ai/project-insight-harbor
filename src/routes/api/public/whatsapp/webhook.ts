import { createFileRoute } from "@tanstack/react-router";

// Receiver for the linked WhatsApp Business connector. Every delivery is signature-verified before anything is stored.
export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
      GET: async ({ request }) => (await import("@/lib/whatsapp-inbound.server")).verifyMetaChallenge(request),
      POST: async ({ request }) => {
        const { receiveMetaWhatsAppMedia, receiveWhatsAppWebhook, requestWaitUntil } = await import("@/lib/whatsapp-inbound.server");
        const waitUntil = requestWaitUntil(request);
        return request.headers.has("x-hub-signature-256")
          ? receiveMetaWhatsAppMedia(request, waitUntil)
          : receiveWhatsAppWebhook(request, waitUntil);
      },
    },
  },
});
