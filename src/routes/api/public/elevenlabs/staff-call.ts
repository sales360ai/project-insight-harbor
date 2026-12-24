import { createFileRoute } from "@tanstack/react-router";

// Signed ElevenLabs post-call receiver for the Internal Sales Head agent only. Nothing is sent or returned beyond an outcome word.
export const Route = createFileRoute("/api/public/elevenlabs/staff-call")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { staffCallEvent } = await import("@/lib/staff-voice.server");
        return staffCallEvent(request);
      },
    },
  },
});
