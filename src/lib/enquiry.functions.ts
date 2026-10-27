import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { Json } from '@/integrations/supabase/types';
import { friendlyIntakeError } from './enquiry-model';

const s=(max:number)=>z.string().trim().min(1).max(max);
const inputSchema=z.object({name:s(200),message:s(5000),phone:z.string().regex(/^\+[1-9]\d{6,14}$/).optional(),email:z.string().email().max(320).optional(),company:s(200).optional(),product_interest:s(300).optional(),channel:s(100).optional(),contact_permission:z.enum(['Unknown','Opted out'])}).strict().refine(v=>!!v.phone||!!v.email,'Email or phone required');
const detailsSchema=z.object({qualification_answers:z.unknown().optional(),budget:z.union([z.number(),z.string()]).optional(),timeline:z.string().max(500).optional(),requirements:z.unknown().optional(),urgency:z.string().max(200).optional(),qualification_reasons:z.unknown().optional(),current_stage:z.string().max(200).optional(),last_contact:z.string().max(40).optional()}).strict();
const formSchema=z.object({title:s(300),source:s(100),assigned_to:z.string().uuid().nullable(),next_action:z.string().max(1000),due_at:z.string().datetime().nullable(),customer_key:z.string().max(200).nullable(),details:detailsSchema}).strict();
const schema=z.object({event_id:z.string().uuid(),input:inputSchema,form:formSchema}).strict();

export const submitDashboardEnquiry=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>schema.parse(data)).handler(async({context,data})=>{
 const denied='You do not have permission to create this enquiry.';
 const [profile,roles]=await Promise.all([context.supabase.from('staff_profiles').select('active').eq('id',context.userId).maybeSingle(),context.supabase.from('command_user_roles').select('role').eq('user_id',context.userId)]);
 if(!profile.data?.active||!roles.data?.length)throw new Error('Inactive account. Contact your administrator.');
 if(roles.data.some(r=>r.role==='Super Admin')&&context.claims['aal']!=='aal2')throw new Error('Two-step verification required.');
 const checks=await Promise.all([['leads','view'],['leads','create'],['customers','view'],['customers','create']].map(([m,a])=>context.supabase.rpc('command_can',{_module:m!,_action:a!})));
 if(checks.some(c=>c.error||c.data!==true))throw new Error(denied);
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {data:result,error}=await supabaseAdmin.rpc('command_submit_dashboard_enquiry',{_actor:context.userId,_event_id:data.event_id,_input:data.input as unknown as Json,_form:data.form as unknown as Json});
 if(error||!result||typeof result!=='object'||Array.isArray(result)){console.error('[enquiry] intake failed',error?.code);throw new Error(friendlyIntakeError(`${error?.message??''} ${error?.details??''} ${error?.hint??''}`));}
 const r=result as Record<string,unknown>;const id=typeof r['enquiry_id']==='string'?r['enquiry_id']:null;
 if(!id)throw new Error('Could not save the enquiry. Please try again.');
 const {data:record}=await context.supabase.from('command_records').select('*').eq('id',id).maybeSingle();
 if(!record)throw new Error('Enquiry saved, but you do not have permission to view it.');
 const details=(record.details&&typeof record.details==='object'&&!Array.isArray(record.details)?record.details:{}) as Record<string,unknown>;
 return {record,analysis_state:typeof details['analysis_state']==='string'?details['analysis_state'] as string:typeof r['analysis_state']==='string'?r['analysis_state'] as string:null,identity_state:typeof r['identity_state']==='string'?r['identity_state'] as string:null,duplicate:r['duplicate']===true};
});
