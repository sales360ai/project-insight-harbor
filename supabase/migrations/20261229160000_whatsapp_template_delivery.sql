create extension if not exists pg_net;

create or replace function command_automation.whatsapp_delivery_label(_provider_id text)
returns text language sql stable security invoker set search_path = '' as $$
  select coalesce((
    select case status.value->>'status'
      when 'read' then 'Read on WhatsApp'
      when 'delivered' then 'Delivered on WhatsApp'
      when 'sent' then 'Sent by WhatsApp'
      when 'failed' then case status.value#>>'{errors,0,code}'
        when '131042' then case when status.value#>>'{errors,0,error_data,details}' ilike '%currency is not configured%'
          then 'Delivery failed — Meta billing currency is missing (131042)'
          else 'Delivery failed — WhatsApp billing or account eligibility (131042)' end
        else 'Delivery failed — reported by WhatsApp' end
      else 'Accepted by WhatsApp' end
    from public.whatsapp_webhook_events e
    cross join lateral jsonb_path_query(e.payload, '$.entry[*].changes[*].value.statuses[*]') status(value)
    where _provider_id is not null and e.event = 'whatsapp.status'
      and e.payload @> jsonb_build_object('entry', jsonb_build_array(jsonb_build_object(
        'changes', jsonb_build_array(jsonb_build_object('value', jsonb_build_object(
          'statuses', jsonb_build_array(jsonb_build_object('id', _provider_id))))))))
      and status.value->>'id' = _provider_id
      and status.value->>'status' in ('sent','delivered','read','failed')
    order by case status.value->>'status' when 'read' then 4 when 'delivered' then 3 when 'failed' then 2 else 1 end desc,
      e.received_at desc
    limit 1
  ), 'Accepted by WhatsApp');
$$;

create table command_automation.whatsapp_template_jobs (
  id uuid primary key default gen_random_uuid(),
  token uuid not null default gen_random_uuid(),
  source_id uuid not null references public.command_records(id),
  customer_id uuid references public.command_records(id),
  batch_id uuid references command_automation.outreach_test_batches(id),
  staff_id uuid not null,
  recipient text not null check (recipient ~ '^\+[1-9][0-9]{7,14}$'),
  template_name text not null,
  language text not null,
  category text not null,
  body text not null,
  parameters jsonb not null,
  due_at timestamptz not null,
  claimed_at timestamptz,
  state text not null default 'queued' check (state in ('queued','claimed','accepted','rejected','unconfirmed','blocked')),
  provider_id text,
  error_code text,
  unique (source_id, customer_id)
);
create index whatsapp_template_jobs_due on command_automation.whatsapp_template_jobs (due_at) where state = 'queued';
alter table command_automation.whatsapp_template_jobs enable row level security;
create unique index whatsapp_followup_schedule_once on command_automation.whatsapp_template_jobs
  (source_id, due_at, template_name, language, md5(body)) where customer_id is null;

create function command_automation.whatsapp_template_contact_allowed(_key text, _recipient text)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.command_records c where c.module = 'customers' and c.environment = 'Test'
      and not c.is_demo and c.status = 'Active' and c.customer_key = _key
      and regexp_replace(c.details->>'phone','[^0-9]','','g') = substring(_recipient from 2)
      and lower(c.details->'consent_by_channel'->>'whatsapp') in ('opted in','allowed','consented')
    )
    and not exists (
      select 1 from public.command_records r where not r.is_demo and r.environment = 'Test'
        and (r.customer_key = _key or regexp_replace(r.details->>'phone','[^0-9]','','g') = substring(_recipient from 2))
        and (lower(r.details->>'contact_permission') in ('opted out','rejected','do not contact')
          or lower(r.details->'consent_by_channel'->>'whatsapp') = 'opted out'
          or r.details->'outbound_allowed' = 'false'::jsonb
          or (r.source = 'AI Command Centre — WhatsApp Test' and r.details->>'phone' = _recipient and (
            r.details->>'original_text' ~* '^[[:space:]]*(please[[:space:]]+)?(stop|unsubscribe|opt[ -]?out|cancel)[.![:space:]]*$'
            or r.details->>'original_text' ~* '\m(stop (messaging|contacting|texting)|do not (contact|message|text)|don.t contact|unsubscribe)\M'
          )))
    );
$$;

create function public.command_queue_whatsapp_template(
  _id uuid, _request uuid, _staff uuid, _name text, _language text, _category text,
  _body text, _parameters jsonb, _due timestamptz, _selected uuid[] default null
) returns integer language plpgsql set search_path = '' as $$
declare
  source public.command_records%rowtype;
  thread record;
  current_batch uuid;
  queued_count integer;
begin
  if coalesce((select payload->>'paused' = 'true' from public.command_config
      where module = 'health' and state = 'Published' order by updated_at desc limit 1),false) then
    raise exception 'Customer messaging is paused.';
  end if;
  select * into source from public.command_records where id = _id and not is_demo and environment = 'Test' for update;
  if not found then raise exception 'The source record is unavailable.'; end if;

  if source.module = 'inbox' then
    select * into thread from command_automation.whatsapp_inbox_threads(array[_id]);
    if not found or not command_automation.whatsapp_template_contact_allowed(thread.customer_key,thread.recipient) then
      raise exception 'Recorded WhatsApp permission is required for this follow-up.';
    end if;
    insert into command_automation.whatsapp_template_jobs
      (id,source_id,staff_id,recipient,template_name,language,category,body,parameters,due_at)
    values (_request,_id,_staff,thread.recipient,_name,_language,_category,_body,_parameters,_due)
    on conflict do nothing;
  elsif source.module = 'campaigns' and source.status = 'Approved' and source.approval_state = 'Approved'
    and source.details->>'channel' = 'WhatsApp'
    and source.details#>>'{whatsapp_template,name}' = _name
    and source.details#>>'{whatsapp_template,language}' = _language and _category = 'MARKETING' then
    select b.id into current_batch from command_automation.outreach_test_batches b
      where b.campaign_id = _id and b.channel = 'WhatsApp'
        and b.content_fingerprint = encode(sha256(convert_to(jsonb_build_array(source.title,source.details)::text,'UTF8')), 'hex')
      order by b.created_at desc limit 1;
    if current_batch is null then raise exception 'The campaign audience or content has changed. Request approval again.'; end if;
    insert into command_automation.whatsapp_template_jobs
      (source_id,customer_id,batch_id,staff_id,recipient,template_name,language,category,body,parameters,due_at)
    select _id,c.id,current_batch,_staff,contact.destination,_name,_language,_category,_body,_parameters,_due
    from command_automation.outreach_test_recipients a
    join public.command_records c on c.id = a.customer_id
    cross join lateral (select regexp_replace(btrim(c.details->>'phone'),'[ ().-]','','g') destination) contact
    join public.command_outreach_audience_test('WhatsApp', _selected, false) eligible
      on eligible.customer_id = c.id and eligible.decision = 'eligible' and eligible.destination_fingerprint = a.destination_fingerprint
    where a.batch_id = current_batch and c.id = any(_selected)
      and a.destination_fingerprint = encode(sha256(convert_to(contact.destination,'UTF8')),'hex')
      and command_automation.whatsapp_template_contact_allowed(c.customer_key,contact.destination)
    on conflict (source_id,customer_id) do nothing;
  else
    raise exception 'An approved WhatsApp marketing campaign is required.';
  end if;
  get diagnostics queued_count = row_count;
  return queued_count;
end;
$$;

create function public.command_claim_whatsapp_template_job(_id uuid, _token uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  job command_automation.whatsapp_template_jobs%rowtype;
  source public.command_records%rowtype;
  contact_key text;
begin
  select * into job from command_automation.whatsapp_template_jobs
    where id = _id and token = _token and state = 'queued' and due_at <= now() for update skip locked;
  if not found then return null; end if;
  if coalesce((select payload->>'paused' = 'true' from public.command_config
      where module = 'health' and state = 'Published' order by updated_at desc limit 1),false) then
    update command_automation.whatsapp_template_jobs set state = 'blocked', error_code = 'messaging_paused' where id = _id;
    return null;
  end if;
  select * into source from public.command_records where id = job.source_id and environment = 'Test' and not is_demo;
  if source.module = 'inbox' then
    select t.customer_key into contact_key from command_automation.whatsapp_inbox_threads(array[job.source_id]) t
      where t.recipient = job.recipient;
  elsif source.module = 'campaigns' and source.status = 'Approved' and source.approval_state = 'Approved'
    and exists (select 1 from command_automation.outreach_test_batches b
      where b.id = job.batch_id
      and b.content_fingerprint = encode(sha256(convert_to(jsonb_build_array(source.title,source.details)::text,'UTF8')),'hex'))
    and exists (select 1 from public.command_outreach_audience_test('WhatsApp',array[job.customer_id],false) a
      where a.decision = 'eligible' and a.destination_fingerprint = encode(sha256(convert_to(job.recipient,'UTF8')),'hex')) then
    select customer_key into contact_key from public.command_records where id = job.customer_id;
  end if;
  if contact_key is null or not command_automation.whatsapp_template_contact_allowed(contact_key,job.recipient) then
    update command_automation.whatsapp_template_jobs set state = 'blocked', error_code = 'permission_or_approval_changed' where id = _id;
    return null;
  end if;
  update command_automation.whatsapp_template_jobs set state = 'claimed', claimed_at = now() where id = _id;
  return jsonb_build_object('recipient',job.recipient,'name',job.template_name,'language',job.language,
    'category',job.category,'body',job.body,'parameters',job.parameters);
end;
$$;

create function public.command_finish_whatsapp_template_job(_id uuid,_state text,_provider text,_error text)
returns void language sql set search_path = '' as $$
  update command_automation.whatsapp_template_jobs set state = _state, provider_id = _provider, error_code = _error
  where id = _id and state = 'claimed' and _state in ('accepted','rejected','unconfirmed','blocked');
$$;

create function public.command_read_whatsapp_template_jobs(_ids uuid[])
returns table(id uuid, source_id uuid, body text, due_at timestamptz, status text)
language sql stable set search_path = '' as $$
  select j.id,j.source_id,j.body,j.due_at,
    case j.state when 'accepted' then command_automation.whatsapp_delivery_label(j.provider_id)
      when 'queued' then 'Scheduled' when 'blocked' then 'Blocked: ' || replace(j.error_code,'_',' ')
      when 'rejected' then 'WhatsApp rejected this template' || coalesce(' ('||j.error_code||')','')
      when 'claimed' then case when j.claimed_at < now()-interval '2 minutes'
        then 'Delivery could not be confirmed' else 'Sending' end
      else 'Delivery could not be confirmed' end
  from command_automation.whatsapp_template_jobs j where j.source_id = any(_ids)
  order by j.due_at desc, j.id limit 500;
$$;

revoke all on function command_automation.whatsapp_template_contact_allowed(text,text),
  public.command_queue_whatsapp_template(uuid,uuid,uuid,text,text,text,text,jsonb,timestamptz,uuid[]),
  public.command_claim_whatsapp_template_job(uuid,uuid), public.command_finish_whatsapp_template_job(uuid,text,text,text),
  public.command_read_whatsapp_template_jobs(uuid[]) from public,anon,authenticated;
grant select,insert,update on command_automation.whatsapp_template_jobs to service_role;
grant execute on function command_automation.whatsapp_template_contact_allowed(text,text),
  public.command_queue_whatsapp_template(uuid,uuid,uuid,text,text,text,text,jsonb,timestamptz,uuid[]),
  public.command_claim_whatsapp_template_job(uuid,uuid), public.command_finish_whatsapp_template_job(uuid,text,text,text),
  public.command_read_whatsapp_template_jobs(uuid[]) to service_role;

-- Each request can claim just its due row once. The dispatch token is never exposed to staff.
select cron.schedule('command-whatsapp-template-delivery','* * * * *',$job$
  select net.http_post(
    url := 'https://project-insight-harbor.lovable.app/api/public/whatsapp/dispatch',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := jsonb_build_object('id',j.id,'token',j.token),
    timeout_milliseconds := 30000
  )
  from command_automation.whatsapp_template_jobs j
  where j.state = 'queued' and j.due_at <= now()
  order by j.due_at,j.id limit 20;
$job$);
