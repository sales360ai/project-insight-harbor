import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { detailsOf,fields,quoteTotal,validateTransition,shouldStopFollowup,type LineItem } from './sales-model';
import type { Json } from '@/integrations/supabase/types';
const inputSchema=z.object({id:z.string().uuid().optional(),module:z.enum(['leads','customers','pipeline','tasks','appointments','quotations','approvals']),title:z.string().min(1).max(300),company:z.string().max(200),customer_key:z.string().nullable(),related_record_id:z.string().uuid().nullable(),source:z.string().max(80),status:z.string(),next_action:z.string().max(1000),due_at:z.string().nullable(),amount:z.number().min(0),details:z.record(z.unknown()),assigned_to:z.string().uuid().nullable()});
export const saveSalesRecord=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>inputSchema.parse(data)).handler(async({context,data})=>{
 const {supabase,userId}=context;const {data:profile}=await supabase.from('staff_profiles').select('*').eq('id',userId).single();if(!profile?.active)throw new Error('Inactive account.');
 let old=null;if(data.id){const {data:r}=await supabase.from('command_records').select('*').eq('id',data.id).single();old=r;if(!old||old.module!==data.module||old.is_demo)throw new Error('You do not have permission to view this record.');}
 const action=old?'edit':'create';const {data:can}=await supabase.rpc('command_can',{_module:data.module,_action:action});if(!can)throw new Error('You do not have permission to view this record.');
 if(data.assigned_to!==(old?.assigned_to??userId)){const {data:assign}=await supabase.rpc('command_can',{_module:data.module,_action:'assign'});if(!assign)throw new Error('You do not have permission to view this record.');}
 const safe:Record<string,Json>={};const permitted=new Set([...(fields[data.module]??[]).map(f=>f[0]),'line_items','notes','duplicate_review','human_takeover',...(data.module==='quotations'?['document_type']:data.module==='leads'?['record_kind']:[])]);for(const [k,v]of Object.entries(data.details)){if(permitted.has(k))safe[k]=JSON.parse(JSON.stringify(v)) as Json;}
 if(safe['record_kind']!==undefined&&safe['record_kind']!=='Lead')throw new Error('Invalid lead type.');
 if(safe['document_type']!==undefined&&!['Quotation','Proposal'].includes(String(safe['document_type'])))throw new Error('Choose Quotation or Proposal.');
 const previous=old?.details&&typeof old.details==='object'&&!Array.isArray(old.details)?old.details:{};const merged={...previous,...safe};
 const {data:stages}=data.module==='pipeline'?await supabase.rpc('command_pipeline_stages'): {data:undefined};validateTransition(data.module,old?.status??'',data.status,merged,stages??undefined);
 if(!old&&['Approved','Sent','Confirmed','Accepted','Superseded'].includes(data.status))throw new Error('Create a draft or pending record first.');
 if(old&&['Approved','Rejected','Changes Requested'].includes(data.status)&&data.status!==old.status&&['quotations','approvals'].includes(data.module)){const {data:approve}=await supabase.rpc('command_can',{_module:data.module,_action:'approve'});if(!approve)throw new Error('You do not have permission to view this record.');}
 if(data.customer_key){const {data:customer}=await supabase.from('command_records').select('*').eq('module','customers').eq('customer_key',data.customer_key).eq('is_demo',false).maybeSingle();if(!customer)throw new Error('You do not have permission to view this record.');if(data.module==='tasks'&&safe['pre_purchase']){const cd=customer.details&&typeof customer.details==='object'&&!Array.isArray(customer.details)?customer.details:{};const {data:orders}=await supabase.from('command_records').select('details').eq('module','orders').eq('customer_key',data.customer_key);const stopped=shouldStopFollowup({purchased:(orders??[]).some(o=>o.details&&typeof o.details==='object'&&!Array.isArray(o.details)&&o.details['verified_payment_status']==='Paid'),optedOut:cd['contact_permission']==='Opted out',rejected:cd['contact_permission']==='Rejected',humanTakeover:cd['human_takeover']===true});if(stopped)throw new Error('Pre-purchase follow-up stopped: purchase, opt-out, rejection or human takeover.');}}
 if(data.related_record_id){const {data:linked}=await supabase.from('command_records').select('*').eq('id',data.related_record_id).single();if(!linked||linked.customer_key!==data.customer_key||linked.is_demo)throw new Error('Related record must belong to the same customer.');}
 let amount=data.amount;if(data.module==='quotations'){const items=z.array(z.object({product:z.string(),description:z.string(),quantity:z.number().positive(),unit_price:z.number().min(0),discount:z.number().min(0).max(100),tax:z.number().min(0).max(100)})).parse(safe['line_items']??[]);amount=quoteTotal(items as LineItem[]);}
 let owner=profile.full_name;if(data.assigned_to){const {data:staff}=await supabase.from('staff_profiles').select('full_name,team').eq('id',data.assigned_to).single();if(!staff)throw new Error('Assigned staff member is not available.');owner=staff.full_name;}
 const prefix={leads:merged['record_kind']==='Lead'?'LEAD':'ENQ',customers:'CUS',pipeline:'OPP',tasks:'TSK',appointments:'APT',quotations:'QUO',approvals:'APR'}[data.module];
 const patch={title:data.title,company:data.company,customer_key:data.module==='customers'&&!old?`customer-${crypto.randomUUID()}`:data.customer_key,related_record_id:data.related_record_id,source:data.source,status:data.status,next_action:data.next_action||null,due_at:data.due_at,amount,details:merged,assigned_to:data.assigned_to,owner_name:owner};
 let result;if(old){const approval=['quotations','approvals'].includes(data.module)&&['Approved','Rejected','Changes Requested'].includes(data.status)?data.status:data.status==='Awaiting Internal Approval'||data.status==='Awaiting approval'?'Awaiting approval':old.approval_state;result=await supabase.from('command_records').update({...patch,approval_state:approval}).eq('id',old.id).select('*').single();}else{result=await supabase.from('command_records').insert({...patch,module:data.module,reference:`${prefix}-${crypto.randomUUID().slice(0,8).toUpperCase()}`,team:profile.team,is_demo:false,environment:'Test'}).select('*').single();}
 if(result.error||!result.data)throw new Error(result.error?.message??'Record could not be saved.');return result.data;
});
export const addSalesNote=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({id:z.string().uuid(),note:z.string().min(1).max(5000)}).parse(data)).handler(async({context,data})=>{const {data:r}=await context.supabase.from('command_records').select('*').eq('id',data.id).single();if(!r||r.is_demo)throw new Error('You do not have permission to view this record.');const {data:can}=await context.supabase.rpc('command_can',{_module:r.module,_action:'edit'});if(!can)throw new Error('You do not have permission to view this record.');const d=r.details&&typeof r.details==='object'&&!Array.isArray(r.details)?r.details:{};const {error}=await context.supabase.from('command_records').update({details:{...d,notes:String(d['notes']??'')+'\n'+data.note}}).eq('id',r.id);if(error)throw new Error(error.message);return {ok:true};});
export const getSalesStages = createServerFn({method:'POST'})
 .middleware([requireSupabaseAuth])
 .handler(async ({context:{supabase}})=>{
   const {data,error}=await supabase.rpc('command_pipeline_stages');
   if(error)throw new Error('Pipeline stages could not be loaded.');
   return data;
 });
export const moveSalesStage = createServerFn({method:'POST'})
 .middleware([requireSupabaseAuth])
 .inputValidator(z.object({id:z.string().uuid(),previous:z.string().max(100),next:z.string().max(100)}))
 .handler(async ({context:{supabase},data})=>{
   const {data:record,error}=await supabase.from('command_records').select('*').eq('id',data.id).maybeSingle();
   if(error||!record||record.is_demo||!['leads','customers','pipeline','tasks'].includes(record.module))
     throw new Error('This record is unavailable.');
   const {data:allowed}=await supabase.rpc('command_can',{_module:record.module,_action:'edit'});
   if(!allowed)throw new Error('You do not have permission to move this record.');
   if(record.status!==data.previous)throw new Error('This record changed. Refresh the board before moving it.');
   const {data:stages,error:stageError}=record.module==='pipeline'
     ?await supabase.rpc('command_pipeline_stages')
     :{data:null,error:null};
   if(stageError)throw new Error('Pipeline stages could not be verified.');
   try {
     validateTransition(record.module,record.status,data.next,detailsOf(record),stages??undefined);
   } catch (error) {
     if(error instanceof Error&&/reason|explanation/.test(error.message))
       throw new Error('Open the record to enter the reason for this change.');
     throw error;
   }
   const {data:moved,error:updateError}=await supabase.from('command_records')
     .update({status:data.next}).eq('id',record.id).eq('status',data.previous).eq('updated_at',record.updated_at)
     .select('id').maybeSingle();
   if(updateError||!moved)throw new Error('The change could not be saved. Refresh the board and try again.');
   return moved;
 });
export const getAssignableStaff=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{const {data,error}=await context.supabase.rpc('command_assignable_staff');if(error)throw new Error(error.message);return data;});
export const quoteAction=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(data=>z.object({id:z.string().uuid(),action:z.enum(['revision','request_approval'])}).parse(data)).handler(async({context,data})=>{const {data:id,error}=await context.supabase.rpc('command_quote_action',{_id:data.id,_action:data.action});if(error)throw new Error(error.message);return {id};});
