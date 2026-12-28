create table command_automation.staff_callback_route_test (
  slot boolean primary key default true check (slot),
  started_at timestamptz not null default now(),
  provider_status integer,
  conversation_id text
);
alter table command_automation.staff_callback_route_test enable row level security;
revoke all on command_automation.staff_callback_route_test from public, anon, authenticated;
grant select, insert, update on command_automation.staff_callback_route_test to service_role;

create function public.command_staff_callback_route_test(_operation text, _status integer default null, _conversation text default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  destination text;
begin
  if _operation = 'claim' then
    select a.phone into destination
    from command_automation.whatsapp_handoff_assignment a
    join public.staff_profiles p on a.staff_id = p.id and p.active
    where a.slot and a.phone = '+919564490755';
    if not found then return jsonb_build_object('state','recipient_not_configured'); end if;
    insert into command_automation.staff_callback_route_test default values on conflict do nothing;
    if not found then return jsonb_build_object('state','already_attempted'); end if;
    return jsonb_build_object('state','claimed','phone',destination);
  end if;
  if _operation = 'save' then
    update command_automation.staff_callback_route_test
    set provider_status = _status, conversation_id = _conversation
    where slot and provider_status is null;
  end if;
  return (select jsonb_build_object('provider_status',provider_status,'conversation_id',conversation_id)
    from command_automation.staff_callback_route_test where slot);
end;
$$;
revoke all on function public.command_staff_callback_route_test(text,integer,text) from public, anon, authenticated;
grant execute on function public.command_staff_callback_route_test(text,integer,text) to service_role;
