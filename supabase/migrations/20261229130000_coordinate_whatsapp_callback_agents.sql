alter table command_automation.whatsapp_staff_alert_config
  drop constraint whatsapp_staff_alert_config_agent_id_check;
update command_automation.whatsapp_staff_alert_config
  set enabled = false, agent_id = 'agent_0001mad3z25aeapvmenk9xvkv4em'
  where agent_id = 'agent_0901marfv17ze1zrgt1mvtbxecf2';
alter table command_automation.whatsapp_staff_alert_config
  add constraint whatsapp_staff_alert_config_agent_id_check
  check (agent_id = 'agent_0001mad3z25aeapvmenk9xvkv4em');

alter table command_automation.whatsapp_staff_alert_attempts
  add column decision_token_hash text,
  add column staff_decision text check (staff_decision in ('staff_takes_over','delegate_to_meera')),
  add column customer_call_id text,
  add column customer_call_state text check (customer_call_state in ('claimed','requested','unconfirmed','completed'));

CREATE OR REPLACE FUNCTION public.command_claim_whatsapp_staff_alert_test(_task_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  target command_automation.whatsapp_staff_alert_config%rowtype;
  task_uuid uuid;
  staff_uuid uuid;
  lead_reference text;
  requirement text;
  decision_token text;
begin
  select * into target from command_automation.whatsapp_staff_alert_config where slot and enabled;
  if not found then return jsonb_build_object('state','configuration_required'); end if;
  select a.staff_id into staff_uuid
    from command_automation.whatsapp_handoff_assignment a
    join public.staff_profiles p on p.id = a.staff_id and p.active
    where a.slot and a.phone = target.team_number;
  if staff_uuid is null then return jsonb_build_object('state','assignment_required'); end if;
  select t.id, l.reference, left(t.details->>'requirement', 350)
    into task_uuid, lead_reference, requirement
    from public.command_records t join public.command_records l on l.id = t.related_record_id
    join command_automation.whatsapp_test_messages m on m.enquiry_id = l.id
    where t.reference = _task_reference and t.assigned_to = staff_uuid and t.environment = 'Test' and t.module = 'tasks'
      and t.source = 'AI Command Centre — WhatsApp staff handoff' and t.status = 'Pending'
      and not t.is_demo and t.details->>'handoff_kind' = 'call_now'
      and l.environment = 'Test' and l.details->>'contact_permission' is distinct from 'Opted out'
      and m.phone_number_id = '1435166076339350' and m.received_at > now() - interval '15 minutes'
      and l.details->>'phone' is distinct from target.team_number
      and not exists (
        select 1 from public.command_records customer
        where customer.environment = 'Test' and customer.customer_key = l.customer_key
          and customer.details->>'contact_permission' = 'Opted out'
      );
  if task_uuid is null then return jsonb_build_object('state','not_eligible'); end if;
  decision_token := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
  insert into command_automation.whatsapp_staff_alert_attempts(task_id,decision_token_hash)
  values (task_uuid,encode(sha256(convert_to(decision_token,'UTF8')),'hex')) on conflict do nothing;
  if not found then return jsonb_build_object('state','already_claimed'); end if;
  return jsonb_build_object('state','claimed','agent_id',target.agent_id,'agent_phone_number_id',
    target.outbound_phone_id,'to_number',target.team_number,'lead_reference',lead_reference,'requirement',requirement,'decision_token',decision_token);
end;
$function$;


create function public.command_decide_whatsapp_staff_callback(
  _token text, _conversation text, _decision text, _meera_ready boolean
)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  attempt command_automation.whatsapp_staff_alert_attempts%rowtype;
  task public.command_records%rowtype;
  lead public.command_records%rowtype;
  recipient text;
  customer_allowed boolean;
begin
  if _token is null or _token !~ '^[a-f0-9]{64}$'
    or _conversation is null or _conversation !~ '^conv_[a-zA-Z0-9_-]{5,120}$'
    or _decision is null or _decision not in ('staff_takes_over','delegate_to_meera') then
    return jsonb_build_object('state','denied');
  end if;

  select a.* into attempt from command_automation.whatsapp_staff_alert_attempts a
  where a.decision_token_hash = encode(sha256(convert_to(_token,'UTF8')),'hex')
    and a.conversation_id = _conversation and a.state = 'requested'
    and a.claimed_at > now() - interval '20 minutes'
  for update;
  if not found then return jsonb_build_object('state','denied'); end if;
  if attempt.staff_decision is not null then
    return jsonb_build_object('state','already_recorded','decision',attempt.staff_decision);
  end if;

  select t.* into task from public.command_records t
  join command_automation.whatsapp_handoff_assignment target on target.slot
    and target.staff_id = t.assigned_to
  join public.staff_profiles p on p.id = target.staff_id and p.active
  where t.id = attempt.task_id and t.module = 'tasks' and not t.is_demo
    and t.source = 'AI Command Centre — WhatsApp staff handoff'
    and t.status = 'Pending' and t.details->>'handoff_kind' = 'call_now'
  for update of t;
  if not found then return jsonb_build_object('state','denied'); end if;

  if _decision = 'staff_takes_over' then
    update command_automation.whatsapp_staff_alert_attempts
    set staff_decision = _decision where task_id = task.id;
    update public.command_records
    set details = details || jsonb_build_object('callback_state','staff_takes_over','follow_up_state','wait_for_staff_outcome'),
        next_action = 'Assigned staff accepted the urgent callback. Call the lead and log the outcome.'
    where id = task.id;
    return jsonb_build_object('state','staff_takes_over');
  end if;

  select r.* into lead from public.command_records r where r.id = task.related_record_id
    and r.module = 'leads' and r.environment = task.environment and not r.is_demo;
  recipient := lead.details->>'phone';
  customer_allowed := coalesce(recipient ~ '^[+][1-9][0-9]{7,14}$',false)
    and lead.details->>'contact_permission' is distinct from 'Opted out'
    and not exists (
      select 1 from public.command_records c
      where c.environment = lead.environment and c.customer_key = lead.customer_key
        and c.details->>'contact_permission' = 'Opted out'
    )
    and not exists (select 1 from command_automation.whatsapp_handoff_assignment a where a.slot and a.phone = recipient)
    and not exists (select 1 from public.staff_profiles p where p.id = task.assigned_to and not p.active);

  if _meera_ready is not true or not customer_allowed then
    update public.command_records
    set details = details || jsonb_build_object('callback_state','delegation_blocked','follow_up_state','wait_for_staff_outcome'),
        next_action = 'Meera handoff could not start. Staff should review the urgent callback.'
    where id = task.id;
    return jsonb_build_object('state','delegation_blocked');
  end if;

  update command_automation.whatsapp_staff_alert_attempts
  set staff_decision = _decision, customer_call_state = 'claimed' where task_id = task.id;
  update public.command_records
  set details = details || jsonb_build_object('callback_state','meera_call_pending','follow_up_state','wait_for_call_outcome'),
      next_action = 'Meera is being contacted for the customer callback.'
  where id = task.id;
  return jsonb_build_object('state','meera_claimed','task_reference',task.reference,
    'to_number',recipient,'lead_reference',lead.reference,'requirement',left(task.details->>'requirement',350));
end;
$$;

create function public.command_record_whatsapp_meera_callback(_task_reference text, _conversation text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  task_uuid uuid;
  requested boolean := coalesce(_conversation ~ '^conv_[a-zA-Z0-9_-]{5,120}$',false);
begin
  update command_automation.whatsapp_staff_alert_attempts a
  set customer_call_id = case when requested then _conversation else null end,
      customer_call_state = case when requested then 'requested' else 'unconfirmed' end
  from public.command_records t
  where a.task_id = t.id and t.reference = _task_reference and a.customer_call_state = 'claimed'
  returning a.task_id into task_uuid;
  if task_uuid is null then return false; end if;
  update public.command_records
  set details = details || jsonb_build_object(
    'callback_state',case when requested then 'meera_call_requested' else 'meera_call_unconfirmed' end,
    'follow_up_state',case when requested then 'wait_for_call_outcome' else 'wait_for_staff_outcome' end
  ),
  next_action = case when requested then 'Review Meera’s call outcome before sending a follow-up.'
    else 'Meera’s dispatch is unconfirmed. Check provider history before retrying.' end
  where id = task_uuid;
  return true;
end;
$$;

revoke all on function public.command_decide_whatsapp_staff_callback(text,text,text,boolean),
  public.command_record_whatsapp_meera_callback(text,text) from public, anon, authenticated;
grant execute on function public.command_decide_whatsapp_staff_callback(text,text,text,boolean),
  public.command_record_whatsapp_meera_callback(text,text) to service_role;

create function public.command_complete_whatsapp_meera_callback(_call uuid, _conversation text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  callback record;
begin
  select a.task_id, r.reference, r.details->>'provider_status' as provider_status,
      r.details->>'duration' as call_duration
    into callback
  from command_automation.whatsapp_staff_alert_attempts a
  join public.command_records r on r.id = _call
  where a.customer_call_id = _conversation and a.customer_call_state = 'requested'
    and r.module = 'calls' and r.source = 'ElevenLabs' and not r.is_demo
    and r.details->>'provider_reference' = _conversation
    and r.details->>'voice_agent_role' = 'Customer Support'
    and r.details->>'direction' = 'Outbound'
    and r.details->>'provider_event_type' = 'post_call_transcription'
  for update of a;
  if not found then return false; end if;

  update command_automation.whatsapp_staff_alert_attempts
  set customer_call_state = 'completed' where task_id = callback.task_id;

  update public.command_records
  set details = details || jsonb_build_object(
    'callback_state','meera_call_ended','follow_up_state','review_call_outcome',
    'callback_call_reference',callback.reference,'callback_provider_status',callback.provider_status,
    'callback_duration',callback.call_duration
  ),
  next_action = 'Review the linked Meera call outcome and decide whether a follow-up is needed.'
  where id = callback.task_id;
  return true;
end;
$$;

revoke all on function public.command_complete_whatsapp_meera_callback(uuid,text) from public, anon, authenticated;
grant execute on function public.command_complete_whatsapp_meera_callback(uuid,text) to service_role;
