import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const job = z.object({ id: z.string().uuid(), token: z.string().uuid() });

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
