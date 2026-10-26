import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { getTestRecords } from "@/lib/command.functions";
import { pageHead } from "@/lib/command-model";
import { Dashboard } from "@/components/command/dashboard";
import { useWorkspace } from "@/components/command/workspace";
const options=queryOptions({queryKey:['test-records'],queryFn:()=>getTestRecords()});
export const Route = createFileRoute("/")({
  head:()=>pageHead('Sales Overview'),
  loader:({context})=>context.queryClient.ensureQueryData(options),
  component: Index,
});
function Index() {
  const {data}=useSuspenseQuery(options);
  const {workspace}=useWorkspace();
  return <Dashboard records={workspace?.records??data} test={!workspace}/>;
}
