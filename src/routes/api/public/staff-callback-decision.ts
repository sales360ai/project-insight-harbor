import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/staff-callback-decision")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { staffCallbackDecision } = await import("@/lib/whatsapp-staff-alert.server");
        const server = supabaseAdmin as unknown as {
          rpc(name: string, args: object): PromiseLike<{ data: unknown; error: unknown }>;
        };
        return staffCallbackDecision(
          request, server.rpc.bind(server), process.env["ELEVENLABS_STAFF_ALERT_API_KEY"],
          process.env["ELEVENLABS_MEERA_OUTBOUND_NUMBER_ID"],
        );
      },
    },
  },
});
