import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/agent-knowledge")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { agentKnowledgeTool } = await import("@/lib/agent-knowledge.server");
        return agentKnowledgeTool(request);
      },
    },
  },
});
