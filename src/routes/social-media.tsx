import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { pageHead } from "@/lib/command-model";
const SocialMediaPage = lazy(() =>
  import("@/components/command/social-media").then((m) => ({ default: m.SocialMediaPage })),
);
export const Route = createFileRoute("/social-media")({
  head: () => pageHead("Social Media Demo"),
  component: () => (
    <Suspense fallback={<p className="p-6">Loading Social Media…</p>}>
      <SocialMediaPage />
    </Suspense>
  ),
});
