import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { pageHead } from "@/lib/command-model";
const OutreachPage = lazy(() => import("@/components/command/outreach").then((m) => ({ default: m.OutreachPage })));
export const Route = createFileRoute("/outreach")({
  head: () => pageHead("Outreach"),
  component: () => (
    <Suspense fallback={<p className="p-6">Loading Outreach…</p>}>
      <OutreachPage />
    </Suspense>
  ),
});
