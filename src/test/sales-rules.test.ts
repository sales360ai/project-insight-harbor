import {describe,it,expect} from 'vitest';
import {pipelineStages,quoteTotal,shouldStopFollowup,validateTransition,requiresRereview,duplicateCandidates} from '@/lib/sales-model';
import type {CommandRecord} from '@/lib/command-model';
describe('Phase 2 rules',()=>{
 it('uses the eight requested pipeline stages',()=>expect(pipelineStages).toEqual(['New','Contacted','Qualified','Appointment','Quotation','Negotiation','Won','Lost']));
 it('requires explanation when reopening a won opportunity',()=>{expect(()=>validateTransition('pipeline','Won','Qualified',{})).toThrow('Reopening requires an explanation.');expect(()=>validateTransition('pipeline','Won','Qualified',{reopen_reason:'Customer expanded the scope'})).not.toThrow();});
 it('requires a cancellation reason',()=>expect(()=>validateTransition('tasks','Pending','Cancelled',{})).toThrow('A reason is required.'));
 it('cannot manually confirm a calendar appointment',()=>expect(()=>validateTransition('appointments','Requested','Confirmed',{})).toThrow('Awaiting provider approval.'));
 it('approval is not a provider send',()=>expect(()=>validateTransition('quotations','Approved','Sent',{})).toThrow('Integration not connected.'));
 it('calculates quantity discount and tax separately',()=>expect(quoteTotal([{product:'Boxes',description:'',quantity:10,unit_price:100,discount:10,tax:18}])).toBe(1062));
 for(const reason of ['purchased','optedOut','rejected','humanTakeover'] as const)it(`stops pre-purchase followups on ${reason}`,()=>expect(shouldStopFollowup({purchased:false,optedOut:false,rejected:false,humanTakeover:false,[reason]:true})).toBe(true));
 it('does not stop without a stop condition',()=>expect(shouldStopFollowup({purchased:false,optedOut:false,rejected:false,humanTakeover:false})).toBe(false));
 it('material content changes require rereview',()=>{expect(requiresRereview({payment_terms:'50% advance'},{payment_terms:'Full credit'})).toBe(true);expect(requiresRereview({payment_terms:'50% advance',notes:'a'},{payment_terms:'50% advance',notes:'b'})).toBe(false);});
 it('flags matching email for review without merging records',()=>{const records=[{module:'customers',id:'1',details:{email:'Meera@example.com',phone:'900001'},amount:0,approval_state:'Not required',assigned_to:null,company:null,created_at:'2026-10-26',customer_key:'c1',delivery_state:'Delivery status unavailable.',due_at:null,environment:'Test',execution_state:'Not started',is_ai:false,is_demo:true,next_action:null,owner_name:'Owner',reference:'CUS-1',related_record_id:null,source:'Email',stage_changed_at:'2026-10-26',status:'Active',team:'Sales',title:'Meera',updated_at:'2026-10-26'}] as CommandRecord[];expect(duplicateCandidates(records,'','meera@example.com').map(r=>r.id)).toEqual(['1']);expect(records).toHaveLength(1);});
});
