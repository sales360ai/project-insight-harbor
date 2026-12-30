CREATE OR REPLACE FUNCTION public.command_claim_meera_whatsapp_followup(_id uuid, _token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  phone text;
  contact text;
  lead_ref text;
  requested_topic text;
  job command_automation.meera_whatsapp_followups%rowtype;
begin
  select * into job from command_automation.meera_whatsapp_followups
    where task_id=_id and token=_token and state='queued' for update;
  if not found then return null; end if;
  select l.details->>'phone',l.customer_key,l.reference into phone,contact,lead_ref
    from public.command_records t
    join public.command_records l on l.id=t.related_record_id and l.module='leads'
      and l.environment=t.environment and l.customer_key=t.customer_key and not l.is_demo
    join command_automation.whatsapp_test_messages w on w.enquiry_id=l.id
    where t.id=_id and t.details->>'callback_follow_up_signal' ='whatsapp_requested'
      and w.received_at>now()-interval '23 hours 55 minutes';
  if not found or job.queued_at<now()-interval '30 minutes'
    or not coalesce(phone ~ '^[+][1-9][0-9]{7,14}$',false)
    or (
      not (select automatic from command_automation.meera_followup_settings where slot)
      and not exists (
        select 1 from command_automation.meera_whatsapp_followup_test_target
        where recipient=phone and reserved_task_id=_id and expires_at>now()
      )
    )
    or not command_automation.whatsapp_template_contact_allowed(contact,phone)
    or exists(select 1 from command_automation.whatsapp_inbox_control where customer_key=contact and paused)
  then
    update command_automation.meera_whatsapp_followups set state='blocked' where task_id=_id;
    return null;
  end if;
  select 'retail_automation' into requested_topic
    from command_automation.whatsapp_staff_alert_attempts a
    join public.command_records c on c.module='calls' and not c.is_demo
      and c.details->>'provider_reference'=a.customer_call_id
    join command_automation.live_call_transcripts x on x.call_id=c.id
    where a.task_id=_id and a.customer_call_state='completed'
      and x.transcript ~* E'(^|\\n)(Caller|User):[^\\n]*\\m(retail|e[ -]?commerce|online store) (sales )?automation\\M'
    limit 1;
  update command_automation.meera_whatsapp_followups set state='claimed' where task_id=_id;
  return jsonb_build_object('recipient',phone,'reference',lead_ref,'topic',requested_topic);
end
$function$;
