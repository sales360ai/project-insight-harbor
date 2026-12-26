import { createFileRoute } from "@tanstack/react-router";

// Receiver for the linked WhatsApp Business connector. Every delivery is signature-verified before anything is stored.
export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { receiveWhatsAppWebhook, requestWaitUntil } = await import("@/lib/whatsapp-inbound.server");
        return receiveWhatsAppWebhook(request, requestWaitUntil(request));
      },
    },
  },
});
