import { describe, it, expect } from 'vitest';
import { buildEnquiryPayload, eventIdFor, aiReviewOf, saveMessage, friendlyIntakeError, activationDecision, type FormValues } from '@/lib/enquiry-model';

const base=(d:Record<string,unknown>={},o:Partial<FormValues>={}):FormValues=>({title:'',company:'Acme',source:'Manual',status:'New',next_action:'Call back',due_at:null,assigned_to:null,customer_key:null,details:{customer_name:'Asha',original_text:'Need 20 units',email:'A@x.com',...d},...o});

describe('enquiry intake mapping', () => {
  it('maps customer_name to name and original_text to message', () => {
    const r=buildEnquiryPayload(base({phone:'+91 98765-43210',budget:5000,missing_information:'x',analysis_state:'completed'}));
    if(!r.ok)throw new Error(r.error);
    expect(r.input).toMatchObject({name:'Asha',message:'Need 20 units',email:'a@x.com',phone:'+919876543210',company:'Acme',contact_permission:'Unknown'});
    expect(r.form.details).toEqual({budget:5000});
    expect(r.form.title).toBe('Asha');
  });
  it('rejects non-New status', () => { expect(buildEnquiryPayload(base({},{status:'Qualified'})).ok).toBe(false); });
  it('requires message and a contact', () => {
    expect(buildEnquiryPayload(base({original_text:''})).ok).toBe(false);
    expect(buildEnquiryPayload(base({email:''})).ok).toBe(false);
  });
  it('rejects phone without country code', () => { expect(buildEnquiryPayload(base({phone:'9876543210'})).ok).toBe(false); });
  it('never accepts opt-in permission', () => { expect(buildEnquiryPayload(base({contact_permission:'Opted in'})).ok).toBe(false); });
});
describe('field limits', () => {
  it('enforces deployed limits', () => {
    expect(buildEnquiryPayload(base({customer_name:'a'.repeat(160)})).ok).toBe(true);
    expect(buildEnquiryPayload(base({customer_name:'a'.repeat(161)})).ok).toBe(false);
    expect(buildEnquiryPayload(base({original_text:'a'.repeat(12001)})).ok).toBe(false);
    expect(buildEnquiryPayload(base({email:'a'.repeat(250)+'@x.co'})).ok).toBe(false);
    expect(buildEnquiryPayload(base({channel:'a'.repeat(81)})).ok).toBe(false);
    expect(buildEnquiryPayload(base({},{source:'a'.repeat(81)})).ok).toBe(false);
  });
});
describe('retry event stability', () => {
  it('reuses the event id for the same payload and renews it when changed', () => {
    let n=0;const gen=()=>`id${++n}`;const a=eventIdFor(null,'p1',gen);
    expect(eventIdFor(a,'p1',gen).id).toBe('id1');
    expect(eventIdFor(a,'p2',gen).id).toBe('id2');
  });
});
describe('AI review states', () => {
  it('does not show assessment content while pending', () => {
    const r=aiReviewOf({analysis_state:'pending',ai_enquiry_assessment:{summary:'old'}});
    expect(r.summary).toBeNull();expect(r.label).toBe('AI review pending');
  });
  it('handles missing and failed states explicitly', () => {
    expect(aiReviewOf({}).label).toBe('No AI review recorded.');
    expect(aiReviewOf({analysis_state:'failed'}).summary).toBeNull();
  });
  it('reads completed assessments', () => {
    const r=aiReviewOf({analysis_state:'completed',ai_enquiry_assessment:{summary:'S',missing_information:['budget',3],recommended_next_action:'Ask budget'}});
    expect(r.missing).toEqual(['budget']);expect(r.suggested).toBe('Ask budget');
  });
  it('never claims completion before persisted completion', () => {
    expect(saveMessage({analysis_state:'pending'})).toBe('Enquiry saved; AI review pending.');
    expect(saveMessage({analysis_state:'pending',duplicate:true})).toBe('Enquiry saved; AI review pending.');
    expect(saveMessage({analysis_state:'completed',duplicate:true})).toBe('Enquiry saved; AI review completed. Human review required.');
    expect(saveMessage({analysis_state:'failed'})).toBe('Enquiry saved; AI review failed. Please review manually.');
    expect(saveMessage({analysis_state:'processing'})).toBe('Enquiry saved; AI review in progress.');
    expect(saveMessage({analysis_state:'needs_review'})).toBe('Enquiry saved; AI review needs human review.');
    expect(saveMessage({analysis_state:'completed',identity_state:'needs_review'})).toBe('Saved; human identity review required.');
  });
});
describe('error states', () => {
  it('maps contact mismatch and hides raw errors', () => {
    expect(friendlyIntakeError('CUSTOMER_CONTACT_MISMATCH')).toMatch(/does not match/);
    for(const c of ['DASHBOARD_INTAKE_NOT_PERMITTED','ENQUIRY_REQUIRES_ADMIN_REVIEW','EVENT_PAYLOAD_CONFLICT','DASHBOARD_INTAKE_RATE_LIMIT','INVALID_DASHBOARD_FORM','INVALID_ENQUIRY_INPUT','INVALID_ENQUIRY_FIELD'])expect(friendlyIntakeError(`ERROR: ${c}`)).not.toBe('Could not save the enquiry. Please try again.');
    expect(friendlyIntakeError('RATE_LIMIT')).toBe('Could not save the enquiry. Please try again.');
    expect(friendlyIntakeError('relation x violates constraint')).toBe('Could not save the enquiry. Please try again.');
  });
});
describe('activation', () => {
  const now=Date.parse('2026-10-28');
  it('allows already-active staff with accepted invitation', () => {
    expect(activationDecision({profileActive:true,roleCount:1,pending:null,accepted:{expires_at:'2026-11-03',accepted_at:'2026-10-27'},now})).toBe('already_active');
  });
  it('denies accepted invitation without role or inactive profile', () => {
    expect(activationDecision({profileActive:true,roleCount:0,pending:null,accepted:{expires_at:'2026-11-03',accepted_at:'2026-10-27'},now})).toBe('denied');
    expect(activationDecision({profileActive:false,roleCount:1,pending:null,accepted:{expires_at:'2026-11-03',accepted_at:'2026-10-27'},now})).toBe('denied');
  });
  it('denies expired pending invitations', () => {
    expect(activationDecision({profileActive:true,roleCount:1,pending:{expires_at:'2026-10-01'},accepted:null,now})).toBe('denied');
  });
});
