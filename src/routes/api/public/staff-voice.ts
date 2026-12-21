import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/staff-voice")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { voiceTool } = await import("@/lib/staff-voice.server");
        return voiceTool(request);
      },
    },
  },
});
