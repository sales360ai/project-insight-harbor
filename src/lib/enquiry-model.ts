// Browser-safe mapping and display rules for the staff enquiry intake pipeline.
export const preservedDetailKeys=['qualification_answers','budget','timeline','requirements','urgency','qualification_reasons','current_stage','last_contact'] as const;
export const analysisStates=['pending','processing','completed','failed','needs_review'] as const;
export type AnalysisState=typeof analysisStates[number];
export type EnquiryInput={name:string;message:string;phone?:string;email?:string;company?:string;product_interest?:string;channel?:string;contact_permission:'Unknown'|'Opted out'};
export type EnquiryForm={title:string;source:string;assigned_to:string|null;next_action:string;due_at:string|null;customer_key:string|null;details:Record<string,unknown>};
export type FormValues={title:string;company:string;source:string;status:string;next_action:string;due_at:string|null;assigned_to:string|null;customer_key:string|null;details:Record<string,unknown>};
const str=(v:unknown)=>typeof v==='string'?v.trim():v==null?'':String(v).trim();
export const normalisePhone=(v:string)=>v.replace(/[\s\-().]/g,'');
export function buildEnquiryPayload(v:FormValues):{ok:true;input:EnquiryInput;form:EnquiryForm}|{ok:false;error:string}{
 if(v.status!=='New')return {ok:false,error:'New enquiries always start as New. Change the status after saving.'};
 const d=v.details;const name=str(d['customer_name']);const message=str(d['original_text']);const phone=normalisePhone(str(d['phone']));const email=str(d['email']).toLowerCase();
 if(!name)return {ok:false,error:'Enter the customer/contact name.'};
 if(!message)return {ok:false,error:'Enter the original enquiry message.'};
 if(!phone&&!email)return {ok:false,error:'Enter an email or a phone number.'};
 if(name.length>160)return {ok:false,error:'Customer/contact name must be 160 characters or fewer.'};
 if(message.length>12000)return {ok:false,error:'Original enquiry must be 12,000 characters or fewer.'};
 if(email.length>254)return {ok:false,error:'Email must be 254 characters or fewer.'};
 if(str(d['channel']).length>80)return {ok:false,error:'Channel must be 80 characters or fewer.'};
 if(str(v.source).length>80)return {ok:false,error:'Source must be 80 characters or fewer.'};
 if(phone&&!/^\+[1-9]\d{6,14}$/.test(phone))return {ok:false,error:'Phone must include the country code, for example +91 98765 43210.'};
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return {ok:false,error:'Enter a valid email address.'};
 const permission=str(d['contact_permission'])||'Unknown';
 if(permission!=='Unknown'&&permission!=='Opted out')return {ok:false,error:'Contact permission can only be Unknown or Opted out for a new enquiry.'};
 const input:EnquiryInput={name,message,contact_permission:permission};
 if(phone)input.phone=phone;if(email)input.email=email;
 for(const [k,val] of [['company',v.company],['product_interest',d['product_interest']],['channel',d['channel']]] as const){const s=str(val);if(s)input[k]=s;}
 const details:Record<string,unknown>={};for(const k of preservedDetailKeys){const val=d[k];if(val!==undefined&&val!==null&&val!=='')details[k]=val;}
 return {ok:true,input,form:{title:str(v.title)||name,source:str(v.source)||'Manual',assigned_to:v.assigned_to||null,next_action:str(v.next_action),due_at:v.due_at||null,customer_key:v.customer_key||null,details}};
}
// Keeps one event ID for retries/double clicks of the same payload; a changed payload gets a new ID.
export function eventIdFor(prev:{signature:string;id:string}|null,signature:string,generate:()=>string){return prev&&prev.signature===signature?prev:{signature,id:generate()};}
export function analysisStateOf(details:Record<string,unknown>):AnalysisState|null{const s=details['analysis_state'];return analysisStates.includes(s as AnalysisState)?s as AnalysisState:null;}
export const isAnalysisActive=(details:Record<string,unknown>)=>{const s=analysisStateOf(details);return s==='pending'||s==='processing';};
export type AiReview={state:AnalysisState|null;label:string;summary:string|null;missing:string[];suggested:string|null;model:string|null;generatedAt:string|null};
const labels:Record<AnalysisState,string>={pending:'AI review pending',processing:'AI review in progress',completed:'AI review completed. Human review required.',failed:'AI review failed. No assessment was saved.',needs_review:'AI review needs human review.'};
export function aiReviewOf(details:Record<string,unknown>):AiReview{
 const state=analysisStateOf(details);const raw=details['ai_enquiry_assessment'];const a=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:{};const usable=state==='completed'||state==='needs_review';
 const s=(k:string)=>usable&&typeof a[k]==='string'&&(a[k] as string).trim()?(a[k] as string).trim():null;
 return {state,label:state?labels[state]:'No AI review recorded.',summary:s('summary'),missing:usable&&Array.isArray(a['missing_information'])?(a['missing_information'] as unknown[]).filter((x):x is string=>typeof x==='string'&&!!x.trim()):[],suggested:s('recommended_next_action'),model:s('model'),generatedAt:s('generated_at')};
}
export function saveMessage(r:{analysis_state?:string|null;identity_state?:string|null;duplicate?:boolean}){
 // duplicate=true only means an idempotent retry of the same event; it is not an identity conflict.
 if(r.identity_state==='needs_review')return 'Saved; human identity review required.';
 switch(r.analysis_state){
  case 'completed':return 'Enquiry saved; AI review completed. Human review required.';
  case 'processing':return 'Enquiry saved; AI review in progress.';
  case 'failed':return 'Enquiry saved; AI review failed. Please review manually.';
  case 'needs_review':return 'Enquiry saved; AI review needs human review.';
  default:return 'Enquiry saved; AI review pending.';
 }
}
const errorCodes:Record<string,string>={DASHBOARD_INTAKE_NOT_PERMITTED:'You do not have permission to create this enquiry.',ENQUIRY_REQUIRES_ADMIN_REVIEW:'This enquiry needs administrator review before it can be saved.',EVENT_PAYLOAD_CONFLICT:'This enquiry changed after it was first submitted. Please submit it again.',DASHBOARD_INTAKE_RATE_LIMIT:'Too many new enquiries in a short time. Please wait and try again.',INVALID_DASHBOARD_FORM:'Some form details are not valid. Check the form and try again.',INVALID_ENQUIRY_INPUT:'Some enquiry details are not valid. Check the name, message and contact details.',INVALID_ENQUIRY_FIELD:'An enquiry field is not allowed or is too long. Check the form and try again.',CUSTOMER_CONTACT_MISMATCH:'The selected customer does not match the phone or email entered. Clear the customer or correct the contact details.'};
export function friendlyIntakeError(raw:string){const m=raw.match(/[A-Z][A-Z_]{3,}/g)??[];for(const c of m)if(c in errorCodes)return errorCodes[c]!;return 'Could not save the enquiry. Please try again.';}
export type ActivationFacts={profileActive:boolean;roleCount:number;pending:{expires_at:string}|null;accepted:{expires_at:string;accepted_at:string}|null;now:number};
export function activationDecision(f:ActivationFacts):'activate_pending'|'already_active'|'denied'{
 if(f.pending&&new Date(f.pending.expires_at).getTime()>=f.now)return 'activate_pending';
 if(f.accepted&&f.profileActive&&f.roleCount>0&&new Date(f.accepted.accepted_at).getTime()<=new Date(f.accepted.expires_at).getTime())return 'already_active';
 return 'denied';
}
