create table command_automation.whatsapp_inbox_control (
  customer_key text not null,
  recipient text not null,
  paused boolean not null,
  changed_by uuid not null,
  updated_at timestamptz not null default now(),
  primary key (customer_key, recipient)
);

create table command_automation.whatsapp_staff_messages (
  request_id uuid primary key,
  inbox_id uuid not null,
  staff_id uuid not null,
  body text not null,
  state text not null default 'claimed' check (state in ('claimed', 'accepted', 'rejected', 'unconfirmed')),
  provider_id text unique,
  created_at timestamptz not null default now(),
  check ((state = 'accepted') = (provider_id is not null))
);

create index whatsapp_staff_messages_thread on command_automation.whatsapp_staff_messages(inbox_id, created_at);
alter table command_automation.whatsapp_inbox_control enable row level security;
alter table command_automation.whatsapp_staff_messages enable row level security;
revoke all on command_automation.whatsapp_inbox_control, command_automation.whatsapp_staff_messages from public, anon, authenticated;
grant select, insert, update on command_automation.whatsapp_inbox_control, command_automation.whatsapp_staff_messages to service_role;

-- Resolve destination from verified ingress, never from a browser-supplied phone or CRM field.
create function command_automation.whatsapp_inbox_threads(_ids uuid[])
returns table (inbox_id uuid, customer_key text, recipient text, message_id text, received_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select i.id, l.customer_key, l.details->>'phone', w.message_id, w.received_at
  from public.command_records i
  join public.command_records l on l.id = i.related_record_id and l.customer_key = i.customer_key
  join command_automation.whatsapp_test_messages w on w.enquiry_id = l.id
  where i.id = any(_ids) and i.module = 'inbox' and not i.is_demo and i.environment = 'Test'
    and i.details->>'channel' = 'WhatsApp'
    and i.source = 'AI Command Centre — WhatsApp Test'
    and l.module = 'leads' and l.environment = i.environment and not l.is_demo
    and l.source = i.source and w.phone_number_id = '1435166076339350'
    and w.message_id not like 'wamid.synthetic.%' and l.details->>'phone' ~ '^[+][1-9][0-9]{6,14}$';
$$;

create function public.command_whatsapp_inbox_info(_ids uuid[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  with visible as materialized (select * from command_automation.whatsapp_inbox_threads(_ids)),
  anchor as (select * from visible where inbox_id = _ids[1])
  select jsonb_build_object(
    'recipient', a.recipient,
    'paused', coalesce(c.paused, exists (
      select 1 from public.command_records r where r.id in (select inbox_id from visible)
        and r.details->>'human_takeover' = 'true'
        and coalesce(r.details->>'reply_decision','') not in ('staff_review','opt_out')
    )),
    'windowOpen', max(v.received_at) > now() - interval '24 hours',
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'text', m.body,
        'direction', case when m.author is null then 'Inbound' else 'Outbound' end,
        'timestamp', m.at, 'delivery', m.delivery, 'author', m.author) order by m.at, m.id)
      from (
        select v2.message_id as id, i.details->>'latest_message' as body, v2.received_at as at,
          'Received on WhatsApp' as delivery, null::text as author
        from visible v2 join public.command_records i on i.id = v2.inbox_id
        where v2.customer_key = a.customer_key and v2.recipient = a.recipient
        union all
        select r.provider_id, r.reply_text, r.claimed_at, 'Accepted by WhatsApp', 'Riya'
        from command_automation.whatsapp_customer_replies r join visible v2 on v2.message_id = r.message_id
        where r.phone_number_id = '1435166076339350' and r.state = 'accepted'
          and v2.customer_key = a.customer_key and v2.recipient = a.recipient
        union all
        select coalesce(s.provider_id, s.request_id::text), s.body, s.created_at,
          case s.state when 'accepted' then 'Accepted by WhatsApp' when 'rejected' then 'WhatsApp rejected this message'
          when 'unconfirmed' then 'Delivery could not be confirmed' else 'Sending status pending' end, 'Staff'
        from command_automation.whatsapp_staff_messages s join visible v2 on v2.inbox_id = s.inbox_id
        where v2.customer_key = a.customer_key and v2.recipient = a.recipient
      ) m
    ), '[]'::jsonb)
  )
  from anchor a join visible v on v.customer_key = a.customer_key and v.recipient = a.recipient
  left join command_automation.whatsapp_inbox_control c on c.customer_key = a.customer_key and c.recipient = a.recipient
  group by a.customer_key, a.recipient, c.paused;
$$;

create function public.command_whatsapp_inbox_takeover(_id uuid, _paused boolean, _staff uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare t record;
begin
  select * into t from command_automation.whatsapp_inbox_threads(array[_id]);
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('wa-customer-reply:' || t.customer_key,0));
  insert into command_automation.whatsapp_inbox_control(customer_key,recipient,paused,changed_by)
  values (t.customer_key,t.recipient,_paused,_staff)
  on conflict (customer_key,recipient) do update set paused = excluded.paused,
    changed_by = excluded.changed_by, updated_at = now();
  update public.command_records i
  set details = i.details || jsonb_build_object('whatsapp_staff_takeover', _paused)
  from public.command_records l
  join command_automation.whatsapp_test_messages w on w.enquiry_id = l.id
  where i.related_record_id = l.id and i.customer_key = t.customer_key and l.customer_key = t.customer_key
    and i.module = 'inbox' and not i.is_demo and i.environment = 'Test'
    and i.source = 'AI Command Centre — WhatsApp Test' and i.details->>'channel' = 'WhatsApp'
    and w.phone_number_id = '1435166076339350' and l.details->>'phone' = t.recipient;
  return true;
end; $$;

create function public.command_claim_whatsapp_staff_message(
  _id uuid, _staff uuid, _request uuid, _body text, _template boolean, _marketing boolean
)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  t record;
  last_inbound timestamptz;
begin
  select * into t from command_automation.whatsapp_inbox_threads(array[_id]);
  if not found then raise exception 'The recipient could not be verified.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('wa-customer-reply:' || t.customer_key,0));
  select max(w.received_at) into last_inbound from command_automation.whatsapp_test_messages w
    join public.command_records l on l.id = w.enquiry_id
    where w.phone_number_id = '1435166076339350' and w.message_id not like 'wamid.synthetic.%'
      and l.customer_key = t.customer_key and l.details->>'phone' = t.recipient
      and l.environment = 'Test' and not l.is_demo;
  if (select payload->>'paused' = 'true' from public.command_config
      where module = 'health' and state = 'Published' order by updated_at desc limit 1)
  then raise exception 'Customer messaging is paused.'; end if;
  if not exists (select 1 from command_automation.whatsapp_inbox_control c
      where c.customer_key = t.customer_key and c.recipient = t.recipient and c.paused)
    and not exists (select 1 from public.command_records r where r.id = _id
      and r.details->>'human_takeover' = 'true'
      and coalesce(r.details->>'reply_decision','') not in ('staff_review','opt_out')
      and not exists (select 1 from command_automation.whatsapp_inbox_control c
        where c.customer_key = t.customer_key and c.recipient = t.recipient))
  then raise exception 'Take over from AI before sending a message.'; end if;
  if exists (select 1 from public.command_records r where r.environment = 'Test'
      and r.customer_key = t.customer_key and not r.is_demo and (
        r.details->>'contact_permission' = 'Opted out'
        or r.details->'consent_by_channel'->>'whatsapp' = 'Opted out'
        or (r.source = 'AI Command Centre — WhatsApp Test' and r.details->>'phone' = t.recipient and (
          r.details->>'original_text' ~* '^[[:space:]]*(please[[:space:]]+)?(stop|unsubscribe|opt[ -]?out|cancel)[.![:space:]]*$'
          or r.details->>'original_text' ~* '\m(stop (messaging|contacting|texting)|do not (contact|message|text)|don.t contact|unsubscribe)\M'
        ))
      ))
  then raise exception 'This customer has opted out of WhatsApp contact.'; end if;
  if not _template and (last_inbound is null or last_inbound <= now() - interval '24 hours')
  then raise exception 'The reply window has closed. Use an approved WhatsApp template.'; end if;
  if (_marketing or last_inbound is null or last_inbound <= now() - interval '24 hours') and not exists (
    select 1 from public.command_records r where r.environment = 'Test' and r.module = 'customers'
      and r.customer_key = t.customer_key and not r.is_demo
      and regexp_replace(r.details->>'phone', '[^0-9]', '', 'g') = substring(t.recipient from 2)
      and lower(r.details->'consent_by_channel'->>'whatsapp') in ('opted in','allowed','consented')
  ) then raise exception 'Recorded WhatsApp permission is required for this follow-up.'; end if;
  insert into command_automation.whatsapp_staff_messages(request_id,inbox_id,staff_id,body)
  values (_request,_id,_staff,_body) on conflict (request_id) do nothing;
  if not found then return null; end if;
  return t.recipient;
end; $$;

create function public.command_finish_whatsapp_staff_message(_request uuid, _state text, _provider text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update command_automation.whatsapp_staff_messages
    set state = _state, provider_id = _provider
    where request_id = _request and state = 'claimed' and _state in ('accepted','rejected','unconfirmed');
  return found;
end; $$;

create function public.command_whatsapp_inbox_automation_allowed(_message_id text, _recipient text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select not exists (
    select 1 from command_automation.whatsapp_test_messages w
    join public.command_records l on l.id = w.enquiry_id
    join command_automation.whatsapp_inbox_control c on c.customer_key = l.customer_key and c.recipient = _recipient
    where w.phone_number_id = '1435166076339350' and w.message_id = _message_id
      and l.details->>'phone' = _recipient and c.paused
  );
$$;

revoke execute on function command_automation.whatsapp_inbox_threads(uuid[]),
  public.command_whatsapp_inbox_info(uuid[]), public.command_whatsapp_inbox_takeover(uuid,boolean,uuid),
  public.command_claim_whatsapp_staff_message(uuid,uuid,uuid,text,boolean,boolean),
  public.command_finish_whatsapp_staff_message(uuid,text,text),
  public.command_whatsapp_inbox_automation_allowed(text,text) from public, anon, authenticated;
grant execute on function command_automation.whatsapp_inbox_threads(uuid[]),
  public.command_whatsapp_inbox_info(uuid[]), public.command_whatsapp_inbox_takeover(uuid,boolean,uuid),
  public.command_claim_whatsapp_staff_message(uuid,uuid,uuid,text,boolean,boolean),
  public.command_finish_whatsapp_staff_message(uuid,text,text),
  public.command_whatsapp_inbox_automation_allowed(text,text) to service_role;

create or replace function public.command_claim_whatsapp_customer_reply(_message_id text, _recipient text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  lead public.command_records%rowtype;
  original_at timestamptz;
  turn_history jsonb;
begin
  select l.* into lead
  from command_automation.whatsapp_test_messages m
  join public.command_records l on l.id=m.enquiry_id
  join command_automation.whatsapp_customer_reply_control c on c.slot and m.received_at >= c.enabled_at
  where m.phone_number_id='1435166076339350' and m.message_id=_message_id
    and m.received_at between now()-interval '15 minutes' and now()+interval '1 minute'
    and l.module='leads' and l.environment='Test' and not l.is_demo
    and l.source='AI Command Centre — WhatsApp Test'
    and l.details->>'phone'=_recipient and l.customer_key is not null;
  if not found then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('wa-customer-reply:' || lead.customer_key,0));
  if not public.command_whatsapp_inbox_automation_allowed(_message_id, _recipient) or exists (
    select 1 from public.command_records r where r.environment='Test' and r.customer_key=lead.customer_key
      and (r.details->>'contact_permission'='Opted out' or r.details->'consent_by_channel'->>'whatsapp'='Opted out'
        or (r.details->>'human_takeover'='true' and coalesce(r.details->>'reply_decision','') not in ('staff_review','opt_out')
          and not exists (select 1 from command_automation.whatsapp_inbox_control c
            where c.customer_key=lead.customer_key and c.recipient=_recipient))
        or (r.source='AI Command Centre — WhatsApp Test' and r.details->>'phone'=_recipient
          and (r.details->>'original_text' ~* '^[[:space:]]*(please[[:space:]]+)?(stop|unsubscribe|opt[ -]?out)[.![:space:]]*$'
            or r.details->>'original_text' ~* '\m(stop (messaging|contacting|texting)|do not contact|don.t contact|unsubscribe)\M')))
  ) or exists (
    select 1 from command_automation.whatsapp_staff_greeting_pilot p where p.message_id=_message_id
  ) then return null; end if;
  insert into command_automation.whatsapp_customer_replies(phone_number_id,message_id,customer_key)
  values ('1435166076339350',_message_id,lead.customer_key) on conflict do nothing;
  if not found then return null; end if;
  select m.received_at into original_at from command_automation.whatsapp_test_messages m
    where m.phone_number_id='1435166076339350' and m.message_id=_message_id;
  select coalesce(jsonb_agg(v.turns order by v.received_at),'[]'::jsonb) into turn_history
  from (
    select m.received_at, jsonb_build_object('user',left(l.details->>'original_text',1600),'assistant',left(a.reply_text,1400)) as turns
    from command_automation.whatsapp_customer_replies a
    join command_automation.whatsapp_test_messages m on m.phone_number_id=a.phone_number_id and m.message_id=a.message_id
    join public.command_records l on l.id=m.enquiry_id
    where a.customer_key=lead.customer_key and l.details->>'phone'=_recipient and a.state='accepted'
      and m.received_at < original_at and m.received_at > now()-interval '7 days'
    order by m.received_at desc limit 6
  ) v;
  return jsonb_build_object('enquiry_reference',lead.reference,'history',turn_history);
end; $$;
