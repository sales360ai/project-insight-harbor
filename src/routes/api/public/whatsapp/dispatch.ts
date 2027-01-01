import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const job = z.object({
  id: z.string().uuid(),
  token: z.string().uuid(),
  kind: z.enum(["website-ack", "website-ack-status", "meera-followup", "razorpay-test-receipt"]).optional(),
});

export const Route = createFileRoute("/api/public/whatsapp/dispatch")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!request.headers.get("content-type")?.startsWith("application/json"))
          return new Response(null, { status: 415 });
        const raw = await request.text();
        if (raw.length > 256) return new Response(null, { status: 413 });
        try {
          const parsed = job.safeParse(JSON.parse(raw));
          if (!parsed.success) return new Response(null, { status: 400 });
          if (parsed.data.kind === "razorpay-test-receipt") {
            const { dispatchRazorpayTestReceipt } = await import("@/lib/razorpay-test-receipt.server");
            return await dispatchRazorpayTestReceipt(parsed.data.id, parsed.data.token);
          }
          if (parsed.data.kind === "meera-followup") {
            const { dispatchMeeraWhatsAppFollowup } =
              await import("@/lib/whatsapp-template-delivery.server");
            return await dispatchMeeraWhatsAppFollowup(parsed.data.id, parsed.data.token);
          }
          if (parsed.data.kind) {
            const { dispatchWebsiteAcknowledgement, reconcileWebsiteEmailAcknowledgement } =
              await import("@/lib/website-ack-delivery.server");
            const handle =
              parsed.data.kind === "website-ack"
                ? dispatchWebsiteAcknowledgement
                : reconcileWebsiteEmailAcknowledgement;
            return await handle(parsed.data.id, parsed.data.token);
          }
          const { dispatchWhatsAppTemplate } =
            await import("@/lib/whatsapp-template-delivery.server");
          return await dispatchWhatsAppTemplate(parsed.data.id, parsed.data.token);
        } catch {
          return new Response(null, { status: 503 });
        }
      },
    },
  },
});
