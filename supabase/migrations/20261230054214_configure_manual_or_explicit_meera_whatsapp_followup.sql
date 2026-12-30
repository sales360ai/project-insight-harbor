create table command_automation.meera_followup_settings (
  slot boolean primary key default true check(slot),
  automatic boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table command_automation.meera_followup_settings enable row level security;
revoke all on command_automation.meera_followup_settings from public,anon,authenticated;
grant select,insert,update on command_automation.meera_followup_settings to service_role;
insert into command_automation.meera_followup_settings default values;

create function public.command_meera_followup_mode(_automatic boolean default null)
returns boolean language plpgsql set search_path='' as $$
begin
  if _automatic is not null then
    update command_automation.meera_followup_settings set automatic=_automatic,updated_at=now() where slot;
  end if;
  return (select automatic from command_automation.meera_followup_settings where slot);
end
$$;
revoke all on function public.command_meera_followup_mode(boolean) from public,anon,authenticated;
grant execute on function public.command_meera_followup_mode(boolean) to service_role;

create or replace function command_automation.queue_requested_meera_followup()
returns trigger language plpgsql set search_path='' as $$
begin
  if auth.uid() is null and exists (
    select 1 from command_automation.whatsapp_staff_alert_attempts a
    join public.command_records c on c.module='calls' and c.source='ElevenLabs'
      and c.reference=new.details->>'callback_call_reference'
      and c.details->>'provider_reference'=a.customer_call_id and not c.is_demo
      and c.details->>'provider_status'='done'
    join command_automation.live_call_transcripts x on x.call_id=c.id
    where a.task_id=new.id and a.customer_call_state='completed'
      and x.transcript ~* E'(^|\\n)(Caller|User):[[:blank:]]*(please[[:blank:]]+)?(send me (a whatsapp follow[- ]?up|((the |some )?(details|information)|a summary|an update) (on|via|over) whatsapp)|((message|text|follow up with) me on whatsapp))([^[:alnum:]]|$)'
      and x.transcript !~* E'(^|\\n)(Caller|User):[^\\n]*(do not|don.t|no need|stop|unsubscribe|opt out)'
  ) then
    update command_automation.meera_whatsapp_followup_test_target allowed
    set reserved_task_id=new.id
    from public.command_records l
    where l.id=new.related_record_id and l.customer_key=new.customer_key and not l.is_demo
      and l.details->>'phone'=allowed.recipient
      and allowed.expires_at>now() and allowed.reserved_task_id is null;
    if found or (select automatic from command_automation.meera_followup_settings where slot) then
      insert into command_automation.meera_whatsapp_followups(task_id) values(new.id)
        on conflict(task_id) do nothing;
    end if;
  end if;
  return new;
end
$$;
create or replace function public.command_claim_meera_whatsapp_followup(_id uuid,_token uuid)
returns jsonb language plpgsql set search_path='' as $$
declare
  phone text;
  contact text;
  lead_ref text;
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
  update command_automation.meera_whatsapp_followups set state='claimed' where task_id=_id;
  return jsonb_build_object('recipient',phone,'reference',lead_ref);
end
$$;
