create function public.command_record_whatsapp_callback_outcome(
  _call uuid, _conversation text, _transcript text, _follow_up_signal text
)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  callback_task uuid;
begin
  if not public.command_complete_whatsapp_meera_callback(_call, _conversation) then
    return false;
  end if;

  select a.task_id into strict callback_task
  from command_automation.whatsapp_staff_alert_attempts a
  where a.customer_call_id = _conversation and a.customer_call_state = 'completed';

  if length(_transcript) between 1 and 120000 then
    insert into command_automation.live_call_transcripts(call_id, transcript)
    values (_call, _transcript) on conflict (call_id) do nothing;
  end if;

  update public.command_records
  set details = details || jsonb_build_object(
        'callback_follow_up_signal', case
          when _follow_up_signal in ('do_not_contact', 'whatsapp_requested') then _follow_up_signal
          else 'review'
        end,
        'follow_up_state', case
          when _follow_up_signal = 'do_not_contact' then 'hold_for_contact_preference'
          else 'review_call_outcome'
        end
      ),
      next_action = case _follow_up_signal
        when 'do_not_contact' then 'The caller declined contact or follow-up. Hold outreach and review their contact preference.'
        when 'whatsapp_requested' then 'The caller requested a WhatsApp follow-up. Review the linked transcript and the recipient’s messaging permissions.'
        else 'Review the linked Meera call outcome and decide whether a follow-up is needed.'
      end
  where id = callback_task
    and details->>'follow_up_state' = 'review_call_outcome'
    and not (details ? 'callback_follow_up_signal');
  return true;
end;
$$;

revoke all on function public.command_record_whatsapp_callback_outcome(uuid,text,text,text)
from public, anon, authenticated;
grant execute on function public.command_record_whatsapp_callback_outcome(uuid,text,text,text)
to service_role;
