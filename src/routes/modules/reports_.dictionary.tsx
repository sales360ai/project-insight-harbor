import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { getTestRecords } from "@/lib/command.functions";
import { pageHead } from "@/lib/command-model";
import { AdminPage } from "@/components/command/admin-page";
import { useWorkspace } from "@/components/command/workspace";
const options = queryOptions({ queryKey: ["test-records"], queryFn: () => getTestRecords() });
export const Route = createFileRoute("/modules/reports_/dictionary")({
  head: () => pageHead("Metric Dictionary"),
  loader: ({ context }) => context.queryClient.ensureQueryData(options),
  component: Dictionary,
});
function Dictionary() {
  const { data } = useSuspenseQuery(options);
  const { workspace } = useWorkspace();
  return (
    <AdminPage module="reports" records={workspace?.records ?? data} test={!workspace} dictionary />
  );
}
