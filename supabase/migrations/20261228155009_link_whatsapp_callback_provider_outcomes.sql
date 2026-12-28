create or replace function public.command_complete_whatsapp_meera_callback(_call uuid, _conversation text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  callback record;
begin
  select a.task_id, a.customer_call_state, r.reference, r.details->>'provider_status' as provider_status,
      r.details->>'duration' as call_duration, t.related_record_id as lead_id, t.customer_key,
      t.assigned_to, t.owner_name, t.team
    into callback
  from command_automation.whatsapp_staff_alert_attempts a
  join public.command_records t on t.id = a.task_id
  join public.command_records r on r.id = _call
  where a.customer_call_id = _conversation and a.customer_call_state in ('requested', 'completed')
    and r.module = 'calls' and r.source = 'ElevenLabs' and not r.is_demo
    and r.details->>'provider_reference' = _conversation
    and r.details->>'voice_agent_role' = 'Customer Support'
    and r.details->>'direction' = 'Outbound'
    and r.details->>'provider_event_type' = 'post_call_transcription'
  for update of a;
  if not found then return false; end if;
  if callback.customer_call_state = 'completed' then return true; end if;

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

  update public.command_records
  set title = 'Meera — WhatsApp callback', related_record_id = callback.lead_id,
      customer_key = callback.customer_key, assigned_to = callback.assigned_to,
      owner_name = callback.owner_name, team = callback.team
  where id = _call and related_record_id is null;
  return true;
end;
$$;

create function public.command_fail_whatsapp_meera_callback(_conversation text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  callback_task uuid;
begin
  update command_automation.whatsapp_staff_alert_attempts
    set customer_call_state = 'unconfirmed'
    where customer_call_id = _conversation and customer_call_state in ('requested','unconfirmed')
    returning task_id into callback_task;
  if not found then
    return exists (
      select 1 from command_automation.whatsapp_staff_alert_attempts
      where customer_call_id = _conversation and customer_call_state = 'completed'
    );
  end if;
  update public.command_records
  set details = details || jsonb_build_object(
      'callback_state','meera_call_failed','follow_up_state','wait_for_staff_outcome'
    ),
    next_action = 'Meera could not connect the callback. Review the request before contacting the lead.'
  where id = callback_task and details->>'callback_state' is distinct from 'meera_call_failed';
  return true;
end;
$$;

revoke all on function public.command_fail_whatsapp_meera_callback(text) from public, anon, authenticated;
grant execute on function public.command_fail_whatsapp_meera_callback(text) to service_role;
