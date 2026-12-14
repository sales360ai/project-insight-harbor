import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { pageHead } from "@/lib/command-model";
function SocialPage() {
  const { tab } = Route.useSearch();
  return tab ? <SocialMediaPage initialTab={tab} /> : <SocialMediaPage />;
}
const SocialMediaPage = lazy(() =>
  import("@/components/command/social-media").then((m) => ({ default: m.SocialMediaPage })),
);
export const Route = createFileRoute("/social-media")({
  validateSearch: (s: Record<string, unknown>): { tab?: string } => (s["tab"] === "channels" ? { tab: "channels" } : {}),
  head: () => pageHead("Social Media Demo"),
  component: () => (
    <Suspense fallback={<p className="p-6">Loading Social Media…</p>}>
      <SocialPage />
    </Suspense>
  ),
});
