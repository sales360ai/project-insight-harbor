insert into public.command_records(reference,module,title,owner_name,source,status,approval_state,environment,is_ai,is_demo,details)
select ref,'ai',name,'Command Centre administration','System','Active','Approved','Test',true,false,
  jsonb_build_object('purpose',purpose,'instructions',purpose,'current_version',1,
    'data_access','Read-only access to permitted records in this role’s scope',
    'autonomous_actions','Staff can run an on-demand review',
    'approval_actions','All external communication and commercial actions require staff',
    'test_results','On-demand live review uses the staff workspace OpenAI connection.')
from (values
  ('AI-LIVE-LEADS','Lead Intelligence','Review enquiry and lead status, overdue next actions and unassigned work. Cite specific records.'),
  ('AI-LIVE-CUSTOMERS','Customer Intelligence','Review Customer360 and linked activity for actionable priorities, including due follow-ups and open opportunities.'),
  ('AI-LIVE-SUPPORT','Sales Execution & Customer Support','Prioritise open support, inbox and follow-up records. Give staff practical next steps.'),
  ('AI-LIVE-REVENUE','Revenue Intelligence','Review open pipeline, quotations and orders for revenue at risk and pending decisions. Count provider-confirmed payments separately from potential or booked revenue.')
) as roles(ref,name,purpose)
where not exists (select 1 from public.command_records c where c.module='ai' and c.reference=roles.ref and not c.is_demo);
