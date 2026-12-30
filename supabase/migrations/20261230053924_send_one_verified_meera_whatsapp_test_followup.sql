create table command_automation.meera_whatsapp_followup_test_target (
  recipient text primary key,
  expires_at timestamptz not null,
  reserved_task_id uuid
);
alter table command_automation.meera_whatsapp_followup_test_target enable row level security;
revoke all on command_automation.meera_whatsapp_followup_test_target from public,anon,authenticated;
grant select,update on command_automation.meera_whatsapp_followup_test_target to service_role;

create table command_automation.meera_whatsapp_followups (
  task_id uuid primary key references public.command_records(id),
  token uuid not null default gen_random_uuid(),
  queued_at timestamptz not null default now(),
  state text not null default 'queued' check (state in ('queued','claimed','accepted','rejected','unconfirmed','blocked')),
  provider_id text
);
alter table command_automation.meera_whatsapp_followups enable row level security;
revoke all on command_automation.meera_whatsapp_followups from public,anon,authenticated;
grant select,insert,update on command_automation.meera_whatsapp_followups to service_role;

create function command_automation.queue_requested_meera_followup()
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
    if found then
      insert into command_automation.meera_whatsapp_followups(task_id) values(new.id)
        on conflict(task_id) do nothing;
    end if;
  end if;
  return new;
end
$$;
revoke all on function command_automation.queue_requested_meera_followup() from public,anon,authenticated;
create trigger queue_requested_meera_followup after update of details on public.command_records
for each row when (
  new.module='tasks' and not new.is_demo and new.source='AI Command Centre — WhatsApp staff handoff'
  and new.details->>'callback_follow_up_signal' ='whatsapp_requested'
  and new.details->>'callback_follow_up_signal' is distinct from old.details->>'callback_follow_up_signal'
) execute function command_automation.queue_requested_meera_followup();

create function public.command_claim_meera_whatsapp_followup(_id uuid,_token uuid)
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
    or not exists (
      select 1 from command_automation.meera_whatsapp_followup_test_target
      where recipient=phone and reserved_task_id=_id and expires_at>now()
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
create function public.command_finish_meera_whatsapp_followup(_id uuid,_state text,_provider text)
returns void language sql set search_path='' as $$
  with updated as (
    update command_automation.meera_whatsapp_followups set state=_state,provider_id=_provider
    where task_id=_id and state='claimed' and _state in ('accepted','rejected','unconfirmed','blocked')
    returning task_id,state
  )
  update public.command_records t
  set details=t.details||jsonb_build_object('callback_follow_up_dispatch',updated.state),
    next_action=case updated.state when 'accepted' then 'WhatsApp accepted the requested follow-up.'
      else 'Review the automatic WhatsApp follow-up result before retrying.' end
  from updated where t.id=updated.task_id;
$$;
revoke all on function public.command_claim_meera_whatsapp_followup(uuid,uuid),
  public.command_finish_meera_whatsapp_followup(uuid,text,text) from public,anon,authenticated;
grant execute on function public.command_claim_meera_whatsapp_followup(uuid,uuid),
  public.command_finish_meera_whatsapp_followup(uuid,text,text) to service_role;

select cron.schedule('command-meera-whatsapp-followup','* * * * *',$job$
  select net.http_post(
    url := 'https://project-insight-harbor.lovable.app/api/public/whatsapp/dispatch',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := jsonb_build_object('id',task_id,'token',token,'kind','meera-followup'),
    timeout_milliseconds := 25000
  ) from command_automation.meera_whatsapp_followups
  where state='queued' and queued_at>now()-interval '30 minutes' order by queued_at limit 10;
$job$);