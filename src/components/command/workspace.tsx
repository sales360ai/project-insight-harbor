import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
import type { User } from '@supabase/supabase-js';
import { getWorkspace } from '@/lib/command.functions';

type Workspace = Awaited<ReturnType<typeof getWorkspace>>;
const WorkspaceContext=createContext<{user:User|null;workspace:Workspace|null;dark:boolean;toggleTheme:()=>void;logout:()=>Promise<void>;refreshRecords:()=>Promise<void>}>({user:null,workspace:null,dark:false,toggleTheme:()=>{},logout:async()=>{},refreshRecords:async()=>{}});
export const useWorkspace=()=>useContext(WorkspaceContext);
export function WorkspaceProvider({children}:{children:ReactNode}) {
 const [user,setUser]=useState<User|null>(null); const [workspace,setWorkspace]=useState<Workspace|null>(null); const [dark,setDark]=useState(false);
 const queryClient=useQueryClient(); const router=useRouter(); const userIdRef=useRef<string|null>(null);
 const refreshRecords=async()=>{const id=userIdRef.current;if(!id)return;try{const w=await getWorkspace();if(userIdRef.current===id)setWorkspace(w);}catch{/* keep current view; errors surface on next sign-in check */}};
 const logout=async()=>{await queryClient.cancelQueries();queryClient.clear();userIdRef.current=null;setWorkspace(null);setUser(null);await supabase.auth.signOut();await router.navigate({to:'/auth',replace:true});};
 useEffect(()=>{setDark(localStorage.getItem('command-blue-theme')==='dark');let mounted=true;
 const refresh=async()=>{const {data}=await supabase.auth.getUser();if(!mounted)return;if(userIdRef.current!==(data.user?.id??null))setWorkspace(null);userIdRef.current=data.user?.id??null;setUser(data.user);if(data.user){try{const id=data.user.id;const w=await getWorkspace();if(mounted&&userIdRef.current===id)setWorkspace(w);}catch{if(mounted)setWorkspace(null);}}else setWorkspace(null);};
 void refresh();const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{if(!['SIGNED_IN','SIGNED_OUT','USER_UPDATED','MFA_CHALLENGE_VERIFIED'].includes(event))return;setTimeout(()=>{void refresh();void router.invalidate();if(event!=='SIGNED_OUT')void queryClient.invalidateQueries();},0);});
 return()=>{mounted=false;subscription.unsubscribe();};
 },[queryClient,router]);
 useEffect(()=>{document.documentElement.classList.toggle('dark',dark);},[dark]);
 useEffect(()=>{if(!user)return;const minutes=workspace?.settings?.session_minutes??30;let timer:ReturnType<typeof setTimeout>;const reset=()=>{clearTimeout(timer);timer=setTimeout(()=>{void logout();},minutes*60000);};reset();window.addEventListener('pointerdown',reset);window.addEventListener('keydown',reset);return()=>{clearTimeout(timer);window.removeEventListener('pointerdown',reset);window.removeEventListener('keydown',reset);};},[user,workspace?.settings?.session_minutes]);
 return <WorkspaceContext.Provider value={{user,workspace,dark,toggleTheme:()=>setDark(d=>{localStorage.setItem('command-blue-theme',d?'light':'dark');return !d;}),logout,refreshRecords}}>{children}</WorkspaceContext.Provider>;
}
