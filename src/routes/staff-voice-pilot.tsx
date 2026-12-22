import { createFileRoute } from "@tanstack/react-router";
import { StaffPilot } from "@/components/command/staff-pilot";
export const Route = createFileRoute("/staff-voice-pilot")({
  head: () => ({
    meta: [
      { title: "Staff voice pilot · AI Commerce Command Centre" },
      { name: "description", content: "Test-only enrolment for the staff voice pilot." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StaffPilot,
});
