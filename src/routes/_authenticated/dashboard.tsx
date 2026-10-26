import { createFileRoute } from '@tanstack/react-router';
import { queryOptions,useSuspenseQuery,useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { getWorkspace } from '@/lib/command.functions';
import { pageHead } from '@/lib/command-model';
import { Dashboard } from '@/components/command/dashboard';
import { supabase } from '@/integrations/supabase/client';
const options=queryOptions({queryKey:['workspace'],queryFn:()=>getWorkspace()});
export const Route=createFileRoute('/_authenticated/dashboard')({head:()=>pageHead('Staff Dashboard'),loader:({context})=>context.queryClient.ensureQueryData(options),component:StaffDashboard});
function StaffDashboard(){const {data}=useSuspenseQuery(options);const queryClient=useQueryClient();useEffect(()=>{const channel=supabase.channel(`command-${crypto.randomUUID()}`).on('postgres_changes',{event:'*',schema:'public',table:'command_records'},()=>{void queryClient.invalidateQueries({queryKey:['workspace']});}).subscribe();return()=>{void supabase.removeChannel(channel);};},[queryClient]);return <Dashboard records={data.records}/>;}
