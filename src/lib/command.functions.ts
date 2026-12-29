import { createServerFn } from '@tanstack/react-start';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { Database } from '@/integrations/supabase/types';
import { activationDecision } from './enquiry-model';

export const getTestRecords=createServerFn({method:'GET'}).handler(async()=>{
 const url=process.env['SUPABASE_URL']; const key=process.env['SUPABASE_PUBLISHABLE_KEY'];
 if(!url||!key) throw new Error('Supabase connection unavailable.');
 const client=createClient<Database>(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>{const headers=new Headers(init?.headers);if(headers.get('Authorization')===`Bearer ${key}`&&key.startsWith('sb_')) headers.delete('Authorization');headers.set('apikey',key);return fetch(input,{...init,headers});}}});
 const {data,error}=await client.from('command_records').select('*').eq('is_demo',true).eq('environment','Test').order('created_at',{ascending:false}).limit(1000);
 if(error) throw new Error(error.message);return data??[];
});
export const getWorkspace=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const [profile,role]=await Promise.all([context.supabase.from('staff_profiles').select('*').eq('id',context.userId).maybeSingle(),context.supabase.from('command_user_roles').select('*').eq('user_id',context.userId)]);
 if(!profile.data?.active||!role.data?.length) throw new Error('Inactive account. Contact your administrator.');
 if(role.data.some(r=>r.role==='Super Admin')&&context.claims['aal']!=='aal2') throw new Error('Two-step verification required.');
 const [permissions,records,settings]=await Promise.all([context.supabase.from('command_permissions').select('*').in('role',role.data.map(r=>r.role)),context.supabase.from('command_records').select('*').eq('is_demo',false).order('created_at',{ascending:false}).limit(1000),context.supabase.from('command_settings').select('*').eq('id',1).single()]);
 if(records.error) throw new Error(records.error.message);
 return {profile:profile.data,roles:role.data,permissions:permissions.data??[],records:records.data??[],settings:settings.data};
});
export const signInStaff=createServerFn({method:'POST'}).inputValidator((data)=>z.object({email:z.string().email(),password:z.string().min(1)}).parse(data)).handler(async({data})=>{
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const key=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data.email.trim().toLowerCase())))).map(b=>b.toString(16).padStart(2,'0')).join('');
 const {data:allowed,error:limitError}=await supabaseAdmin.rpc('command_login_check',{_key:key}); if(limitError)throw new Error('Sign-in is temporarily unavailable.');if(!allowed)throw new Error('Too many failed attempts. Please try again after 15 minutes.');
 const url=process.env['SUPABASE_URL'];const publicKey=process.env['SUPABASE_PUBLISHABLE_KEY'];if(!url||!publicKey)throw new Error('Supabase connection unavailable.');
 const authClient=createClient<Database>(url,publicKey,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:auth,error}=await authClient.auth.signInWithPassword(data);
 await supabaseAdmin.rpc('command_login_result',{_key:key,_success:!error});
 if(error||!auth.user||!auth.session)throw new Error('Incorrect email or password.');
 const {data:profile}=await supabaseAdmin.from('staff_profiles').select('active').eq('id',auth.user.id).maybeSingle();
 if(!profile?.active)throw new Error('Inactive account. Contact your administrator.');
 return {access_token:auth.session.access_token,refresh_token:auth.session.refresh_token};
});
export const getRecordHistory=createServerFn({method:'POST'}).inputValidator((data)=>z.object({id:z.string().uuid(),test:z.boolean()}).parse(data)).handler(async({data})=>{
 if(!data.test) throw new Error('Sign in to view staff activity.');
 const url=process.env['SUPABASE_URL'];const key=process.env['SUPABASE_PUBLISHABLE_KEY'];if(!url||!key)throw new Error('Supabase connection unavailable.');
 const client=createClient<Database>(url,key,{auth:{persistSession:false},global:{fetch:(i,o)=>{const h=new Headers(o?.headers);if(key.startsWith('sb_')&&h.get('Authorization')===`Bearer ${key}`)h.delete('Authorization');h.set('apikey',key);return fetch(i,{...o,headers:h});}}});
 const {data:history,error}=await client.from('command_activity').select('*').eq('record_id',data.id).order('created_at',{ascending:false});if(error)throw new Error(error.message);return history??[];
});
export const getStaffHistory=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((data)=>z.object({id:z.string().uuid()}).parse(data)).handler(async({context,data})=>{const {data:history,error}=await context.supabase.from('command_activity').select('*').eq('record_id',data.id).order('created_at',{ascending:false});if(error)throw new Error('You do not have permission to view this record.');return history??[];});
export const updateRecord=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((data)=>z.object({id:z.string().uuid(),status:z.enum(['Completed','Awaiting approval','Approved','Rejected'])}).parse(data)).handler(async({context,data})=>{
 const {data:row}=await context.supabase.from('command_records').select('*').eq('id',data.id).single();if(!row||row.is_demo)throw new Error('You do not have permission to view this record.');
 const action=['Approved','Rejected'].includes(data.status)?'approve':'edit';const {data:can}=await context.supabase.rpc('command_can',{_module:row.module,_action:action});if(!can)throw new Error('You do not have permission to view this record.');
 const patch=action==='approve'?{approval_state:data.status,status:data.status}:{status:data.status,execution_state:data.status==='Completed'?'Completed':row.execution_state};
 const {error}=await context.supabase.from('command_records').update(patch).eq('id',data.id);if(error)throw new Error(error.message);return {ok:true};
});
export const saveProfile=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({full_name:z.string().min(1),timezone:z.string().min(1),notifications:z.boolean()}).parse(data)).handler(async({context,data})=>{
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {data:existing}=await context.supabase.from('staff_profiles').select('active').eq('id',context.userId).single();if(!existing?.active)throw new Error('Inactive account.');
 const {error}=await supabaseAdmin.from('staff_profiles').update(data).eq('id',context.userId);if(error)throw new Error(error.message);return {ok:true};
});
export const getStaff=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{const {data:can}=await context.supabase.rpc('command_is_admin');if(!can)throw new Error('You do not have permission to view this record.');const [profiles,roles,permissions,invitations]=await Promise.all([context.supabase.from('staff_profiles').select('*'),context.supabase.from('command_user_roles').select('*'),context.supabase.from('command_permissions').select('*'),context.supabase.from('command_invitations').select('*')]);return {profiles:profiles.data??[],roles:roles.data??[],permissions:permissions.data??[],invitations:invitations.data??[]};});
export const inviteStaff=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({email:z.string().email(),full_name:z.string().min(1),role:z.enum(['Super Admin','Sales/Operations User','Knowledge Contributor','Reporting Viewer']),origin:z.string().url()}).parse(data)).handler(async({context,data})=>{
 const {data:can}=await context.supabase.rpc('command_is_admin');if(!can)throw new Error('You do not have permission to view this record.');
 const {getRequest}=await import('@tanstack/react-start/server');if(new URL(getRequest().url).origin!==new URL(data.origin).origin)throw new Error('Invalid invitation destination.');
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {data:settings}=await context.supabase.from('command_settings').select('invitation_days').eq('id',1).single();
 const {data:inv,error}=await supabaseAdmin.from('command_invitations').insert({email:data.email.toLowerCase(),full_name:data.full_name,role:data.role,expires_at:new Date(Date.now()+(settings?.invitation_days??7)*86400000).toISOString()}).select('id').single();if(error)throw new Error(error.message);
 const {error:sendError}=await supabaseAdmin.auth.admin.inviteUserByEmail(data.email,{redirectTo:`${data.origin}/activate`});if(sendError){if(inv)await supabaseAdmin.from('command_invitations').delete().eq('id',inv.id);throw new Error(sendError.message);}return {ok:true};
});
export const deactivateStaff=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({id:z.string().uuid(),active:z.boolean()}).parse(data)).handler(async({context,data})=>{const {data:can}=await context.supabase.rpc('command_is_admin');if(!can||data.id===context.userId)throw new Error('You do not have permission to view this record.');const {error}=await context.supabase.from('staff_profiles').update({active:data.active}).eq('id',data.id);if(error)throw new Error(error.message);return {ok:true};});
export const activateStaff=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const {data:user,error:authError}=await context.supabase.auth.getUser();if(authError||!user.user?.email)throw new Error('Expired invitation. Ask your administrator for a new invitation.');
 const email=user.user.email.toLowerCase();const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const [{data:inv},{data:accepted},{data:profile},{data:roles}]=await Promise.all([supabaseAdmin.from('command_invitations').select('*').eq('email',email).is('accepted_at',null).order('created_at',{ascending:false}).limit(1).maybeSingle(),supabaseAdmin.from('command_invitations').select('*').eq('email',email).not('accepted_at','is',null).order('accepted_at',{ascending:false}).limit(1).maybeSingle(),supabaseAdmin.from('staff_profiles').select('active').eq('id',context.userId).maybeSingle(),supabaseAdmin.from('command_user_roles').select('id').eq('user_id',context.userId)]);
 const decision=activationDecision({profileActive:!!profile?.active,roleCount:roles?.length??0,pending:inv,accepted:accepted?.accepted_at?{expires_at:accepted.expires_at,accepted_at:accepted.accepted_at}:null,now:Date.now()});
 if(decision==='already_active')return {ok:true};
 if(decision!=='activate_pending'||!inv)throw new Error('Expired invitation. Ask your administrator for a new invitation.');
 const {error}=await supabaseAdmin.from('staff_profiles').update({active:true}).eq('id',context.userId);if(error)throw new Error('Could not activate this account.');await supabaseAdmin.from('command_invitations').update({accepted_at:new Date().toISOString()}).eq('id',inv.id);return {ok:true};
});
export const saveSettings=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({invitation_days:z.number().int().min(1).max(30),session_minutes:z.number().int().min(5).max(480),max_login_attempts:z.number().int().min(3).max(10),lockout_minutes:z.number().int().min(5).max(120)}).parse(data)).handler(async({context,data})=>{const {data:can}=await context.supabase.rpc('command_can',{_module:'settings',_action:'configure'});if(!can)throw new Error('You do not have permission to view this record.');const {error}=await context.supabase.from('command_settings').update(data).eq('id',1);if(error)throw new Error(error.message);return {ok:true};});
