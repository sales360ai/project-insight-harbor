create function command_automation.record_consultation_request(_task_id uuid)
returns void
language sql
set search_path = ''
as $$
  insert into public.command_records (
    reference,module,title,customer_key,company,owner_name,assigned_to,team,
    source,status,next_action,is_demo,environment,related_record_id,details
  )
  select 'APT-HANDOFF-' || replace(t.id::text,'-',''), 'appointments',
    'Consultation request', t.customer_key,t.company,t.owner_name,t.assigned_to,t.team,
    t.source,'Requested','Confirm the preferred time and calendar availability',
    false,t.environment,t.id,
    jsonb_build_object('appointment_type','Consultation','timezone','Asia/Kolkata')
  from public.command_records t
  where t.id = _task_id and t.module = 'tasks' and not t.is_demo
    and t.source = 'AI Command Centre — WhatsApp staff handoff'
    and t.details->>'handoff_kind' = 'consultation'
    and t.customer_key is not null
    and t.status not in ('Completed','Cancelled')
  on conflict (reference) do nothing;
$$;

revoke all on function command_automation.record_consultation_request(uuid) from public, anon, authenticated;
grant execute on function command_automation.record_consultation_request(uuid) to service_role;

create function command_automation.record_new_consultation_request()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null then
    perform command_automation.record_consultation_request(new.id);
  end if;
  return new;
end;
$$;

revoke all on function command_automation.record_new_consultation_request() from public, anon, authenticated;

create trigger record_new_consultation_request
after insert on public.command_records
for each row when (
  new.module='tasks' and not new.is_demo
  and new.source='AI Command Centre — WhatsApp staff handoff'
  and new.details->>'handoff_kind'='consultation'
)
execute function command_automation.record_new_consultation_request();