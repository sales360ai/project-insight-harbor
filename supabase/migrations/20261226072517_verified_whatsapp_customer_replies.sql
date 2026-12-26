create table command_automation.whatsapp_customer_reply_control (
  slot boolean primary key default true check (slot),
  enabled_at timestamptz
);
insert into command_automation.whatsapp_customer_reply_control(slot) values (true);
alter table command_automation.whatsapp_customer_reply_control enable row level security;
revoke all on command_automation.whatsapp_customer_reply_control from public, anon, authenticated;
grant select on command_automation.whatsapp_customer_reply_control to service_role;

create table command_automation.whatsapp_customer_replies (
  phone_number_id text not null,
  message_id text not null,
  customer_key text not null,
  claimed_at timestamptz not null default now(),
  state text not null default 'claimed' check (state in ('claimed','accepted','rejected','unconfirmed')),
  provider_id text unique,
  reply_text text,
  primary key (phone_number_id,message_id),
  foreign key (phone_number_id,message_id) references command_automation.whatsapp_test_messages(phone_number_id,message_id),
  check ((state = 'accepted') = (provider_id is not null and reply_text is not null))
);
create index whatsapp_customer_replies_conversation on command_automation.whatsapp_customer_replies(customer_key, claimed_at desc);
alter table command_automation.whatsapp_customer_replies enable row level security;
revoke all on command_automation.whatsapp_customer_replies from public, anon, authenticated;
grant select, insert, update on command_automation.whatsapp_customer_replies to service_role;

create function public.command_claim_whatsapp_customer_reply(_message_id text, _recipient text)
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
  if exists (
    select 1 from public.command_records r where r.environment='Test' and r.customer_key=lead.customer_key
      and (r.details->>'contact_permission'='Opted out' or r.details->>'human_takeover'='true'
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

create function public.command_record_whatsapp_customer_reply(_message_id text, _state text, _provider_id text, _reply_text text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update command_automation.whatsapp_customer_replies
  set state=_state, provider_id=_provider_id, reply_text=_reply_text
  where phone_number_id='1435166076339350' and message_id=_message_id and state='claimed'
    and ((_state='accepted' and _provider_id ~ '^wamid[.][A-Za-z0-9_./+=-]{4,490}$'
          and length(_reply_text) between 1 and 1400)
      or (_state in ('rejected','unconfirmed') and _provider_id is null and _reply_text is null));
  return found;
end; $$;
revoke all on function public.command_claim_whatsapp_customer_reply(text,text) from public, anon, authenticated;
revoke all on function public.command_record_whatsapp_customer_reply(text,text,text,text) from public, anon, authenticated;
grant execute on function public.command_claim_whatsapp_customer_reply(text,text) to service_role;
grant execute on function public.command_record_whatsapp_customer_reply(text,text,text,text) to service_role;
