import { createMiddleware } from '@tanstack/react-start';
import { supabase } from '@/integrations/supabase/client';
export const attachStaffAuth=createMiddleware({type:'function'}).client(async({next})=>{const {data:{session}}=await supabase.auth.getSession();return next({headers:session?{Authorization:`Bearer ${session.access_token}`}:{}});});
