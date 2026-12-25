create table command_automation.whatsapp_staff_greeting_pilot (
  slot boolean primary key default true check (slot),
  recipient text not null check (recipient ~ '^\+91[0-9]{10}$'),
  expires_at timestamptz not null,
  phone_number_id text not null default '1435166076339350' check (phone_number_id = '1435166076339350'),
  message_id text unique,
  state text check (state in ('claimed', 'accepted', 'rejected', 'unconfirmed')),
  provider_id text,
  foreign key (phone_number_id, message_id)
    references command_automation.whatsapp_test_messages(phone_number_id, message_id)
);
alter table command_automation.whatsapp_staff_greeting_pilot enable row level security;
revoke all on command_automation.whatsapp_staff_greeting_pilot from public, anon, authenticated;
grant select, update on command_automation.whatsapp_staff_greeting_pilot to service_role;

create function public.command_claim_whatsapp_staff_greeting(_message_id text, _recipient text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update command_automation.whatsapp_staff_greeting_pilot p
  set message_id = _message_id, state = 'claimed'
  where p.slot and p.recipient = _recipient and p.expires_at > now() and p.message_id is null
    and exists (
      select 1 from command_automation.whatsapp_test_messages m
      join public.command_records lead on lead.id = m.enquiry_id
      where m.message_id = _message_id and m.phone_number_id = '1435166076339350'
        and m.received_at > now() - interval '15 minutes' and lead.environment = 'Test'
        and lead.source = 'AI Command Centre — WhatsApp Test' and not lead.is_demo
        and lead.details->>'phone' = _recipient
        and lead.details->>'contact_permission' is distinct from 'Opted out'
        and not exists (
          select 1 from public.command_records r
          where r.environment = 'Test' and r.customer_key = lead.customer_key
            and (r.details->>'contact_permission' = 'Opted out' or r.details->>'human_takeover' = 'true')
        )
    );
  return found;
end;
$$;

create function public.command_record_whatsapp_staff_greeting(
  _message_id text, _state text, _provider_id text
)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update command_automation.whatsapp_staff_greeting_pilot p
  set state = _state, provider_id = _provider_id
  where p.message_id = _message_id and p.state = 'claimed'
    and _state in ('accepted', 'rejected', 'unconfirmed')
    and (_state = 'accepted') = (_provider_id is not null);
  return found;
end;
$$;

revoke all on function public.command_claim_whatsapp_staff_greeting(text,text) from public, anon, authenticated;
revoke all on function public.command_record_whatsapp_staff_greeting(text,text,text) from public, anon, authenticated;
grant execute on function public.command_claim_whatsapp_staff_greeting(text,text) to service_role;
grant execute on function public.command_record_whatsapp_staff_greeting(text,text,text) to service_role;
