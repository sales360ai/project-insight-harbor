import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { getTestRecords } from "@/lib/command.functions";
import { moduleNames, pageHead, type CommandRecord } from "@/lib/command-model";
import { engagementModules } from "@/lib/engagement-model";
import { salesModules } from "@/lib/sales-model";
import { adminModules } from "@/lib/admin-model";
import { useWorkspace } from "@/components/command/workspace";

const loadSales = () =>
  import("@/components/command/sales-page").then((m) => ({ default: m.SalesPage }));
const loadEngagement = () =>
  import("@/components/command/engagement-page").then((m) => ({ default: m.EngagementPage }));
const loadAdmin = () =>
  import("@/components/command/admin-page").then((m) => ({ default: m.AdminPage }));
const loadUsers = () =>
  import("@/components/command/users").then((m) => ({ default: m.UsersPage }));
const loadGeneric = () =>
  import("@/components/command/records").then((m) => ({ default: m.ModulePage }));
const loadSalesAgent = () =>
  import("@/components/command/ai-sales-agent/page").then((m) => ({ default: m.AiSalesAgentPage }));
const SalesPage = lazy(loadSales);
const EngagementPage = lazy(loadEngagement);
const AdminPage = lazy(loadAdmin);
const UsersPage = lazy(loadUsers);
const ModulePage = lazy(loadGeneric);
const AiSalesAgentPage = lazy(loadSalesAgent);

const demoOptions = queryOptions({
  queryKey: ["test-records"],
  queryFn: () => getTestRecords(),
  staleTime: 5 * 60 * 1000,
});

function loadModule(module: string) {
  if (module === "ai-sales-agent") return loadSalesAgent();
  if (module === "users") return loadUsers();
  if (adminModules.some((key) => key === module)) return loadAdmin();
  if (engagementModules.some((key) => key === module)) return loadEngagement();
  if (salesModules.some((key) => key === module)) return loadSales();
  return loadGeneric();
}

export const Route = createFileRoute("/modules/$module")({
  validateSearch: (search: Record<string, unknown>): { q?: string } =>
    typeof search["q"] === "string" ? { q: search["q"] } : {},
  head: ({ params }) => pageHead(moduleNames[params.module] ?? "Workspace"),
  loader: async ({ params }) => {
    await loadModule(params.module);
  },
  component: ModuleRoute,
});

function ModuleRoute() {
  const { module } = Route.useParams();
  const { q = "" } = Route.useSearch();
  const { workspace } = useWorkspace();
  return (
    <Suspense fallback={<p role="status">Loading workspace…</p>}>
      {module === "ai-sales-agent" ? (
        <AiSalesAgentPage />
      ) : module === "users" ? (
        <UsersPage />
      ) : workspace ? (
        <ModuleScreen module={module} q={q} records={workspace.records} test={false} />
      ) : (
        <DemoModule module={module} q={q} />
      )}
    </Suspense>
  );
}

function DemoModule({ module, q }: { module: string; q: string }) {
  const { data } = useSuspenseQuery(demoOptions);
  return <ModuleScreen module={module} q={q} records={data} test />;
}

function ModuleScreen({
  module,
  q,
  records,
  test,
}: {
  module: string;
  q: string;
  records: CommandRecord[];
  test: boolean;
}) {
  if (adminModules.some((key) => key === module))
    return <AdminPage key={module} module={module} records={records} test={test} />;
  const engagement = engagementModules.find((key) => key === module);
  if (engagement)
    return (
      <EngagementPage
        key={`${module}-${q}`}
        module={engagement}
        q={q}
        records={records}
        test={test}
      />
    );
  if (salesModules.some((key) => key === module))
    return <SalesPage key={`${module}-${q}`} module={module} q={q} records={records} test={test} />;
  return <ModulePage key={`${module}-${q}`} module={module} q={q} records={records} test={test} />;
}
