import { createFileRoute } from "@tanstack/react-router";

// Receiver for the linked WhatsApp Business connector. Every delivery is signature-verified before anything is stored.
export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleWhatsAppWebhook, databaseStore } = await import("@/lib/whatsapp-inbound.server");
        return handleWhatsAppWebhook(request, { secret: process.env["WHATSAPP_API_KEY"], store: await databaseStore() });
      },
    },
  },
});
