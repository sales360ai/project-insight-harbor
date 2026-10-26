import { createFileRoute } from '@tanstack/react-router';
import { queryOptions,useSuspenseQuery } from '@tanstack/react-query';
import { getTestRecords } from '@/lib/command.functions';
import { moduleNames,pageHead } from '@/lib/command-model';
const SalesPage=lazy(()=>import('@/components/command/sales-page').then(m=>({default:m.SalesPage}))); 
const EngagementPage=lazy(()=>import('@/components/command/engagement-page').then(m=>({default:m.EngagementPage}))); 
import { engagementModules } from '@/lib/engagement-model';
import { salesModules } from '@/lib/sales-model';
import { ModulePage } from '@/components/command/records';
import { lazy,Suspense } from 'react';
import { adminModules } from '@/lib/admin-model';
const AdminPage=lazy(()=>import('@/components/command/admin-page').then(m=>({default:m.AdminPage}))); 
import { UsersPage } from '@/components/command/users';
import { useWorkspace } from '@/components/command/workspace';
const options=queryOptions({queryKey:['test-records'],queryFn:()=>getTestRecords()});
export const Route=createFileRoute('/modules/$module')({validateSearch:(s:Record<string,unknown>):{q?:string}=>(typeof s['q']==='string'?{q:s['q']}:{}),head:({params})=>pageHead(moduleNames[params.module]??'Workspace'),loader:({context})=>context.queryClient.ensureQueryData(options),component:Module});
function Module(){const {module}=Route.useParams();const {q}=Route.useSearch();const {data}=useSuspenseQuery(options);const {workspace}=useWorkspace();if(module==='users')return <UsersPage/>;if(adminModules.some(m=>m===module))return <Suspense fallback={<p>Loading workspace…</p>}><AdminPage key={module} module={module} records={workspace?.records??data} test={!workspace}/></Suspense>;const engagement=engagementModules.find(m=>m===module);if(engagement)return <Suspense fallback={<p>Loading workspace…</p>}><EngagementPage key={`${module}-${q??''}`} module={engagement} q={q??''} records={workspace?.records??data} test={!workspace}/></Suspense>;if(salesModules.some(m=>m===module))return <Suspense fallback={<p>Loading workspace…</p>}><SalesPage key={`${module}-${q??''}`} module={module} q={q??''} records={workspace?.records??data} test={!workspace}/></Suspense>;return <ModulePage key={`${module}-${q??''}`} module={module} q={q??''} records={workspace?.records??data} test={!workspace}/>;}
