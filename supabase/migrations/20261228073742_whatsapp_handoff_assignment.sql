create table command_automation.whatsapp_handoff_assignment (
  slot boolean primary key default true check (slot),
  staff_id uuid not null references public.staff_profiles(id),
  phone text not null check (phone ~ '^[+][1-9][0-9]{7,14}$'),
  updated_at timestamptz not null default now()
);
alter table command_automation.whatsapp_handoff_assignment enable row level security;
revoke all on command_automation.whatsapp_handoff_assignment from public, anon, authenticated;
grant select, insert, update on command_automation.whatsapp_handoff_assignment to service_role;

create function public.command_whatsapp_handoff_assignment(_staff uuid default null, _phone text default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if _staff is not null then
    if not exists (
      select 1 from public.staff_profiles p
      join public.command_user_roles u on u.user_id = p.id
      join public.command_permissions perms on perms.role = u.role
      where p.id = _staff and p.active and perms.module = 'tasks'
        and 'view' = any(perms.actions)
    ) then raise exception 'Choose an active staff member with access to tasks.'; end if;
    insert into command_automation.whatsapp_handoff_assignment(staff_id, phone)
    values (_staff, _phone)
    on conflict (slot) do update set staff_id=excluded.staff_id, phone=excluded.phone, updated_at=now();
  end if;
  return (select jsonb_build_object('staffId', staff_id, 'phone', phone)
    from command_automation.whatsapp_handoff_assignment where slot);
end;
$$;

create function command_automation.assign_whatsapp_handoff()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  owner public.staff_profiles%rowtype;
begin
  if current_user not in ('postgres','service_role') or new.is_demo
    or new.module <> 'tasks' or new.source is distinct from 'AI Command Centre — WhatsApp staff handoff'
    or coalesce(new.details->>'handoff_kind','') not in ('call_now','consultation')
  then return new; end if;
  select p.* into owner
  from command_automation.whatsapp_handoff_assignment a
  join public.staff_profiles p on p.id = a.staff_id and p.active where a.slot;
  if not found then return new; end if;
  new.assigned_to := owner.id;
  new.owner_name := owner.full_name;
  new.team := owner.team;
  return new;
end;
$$;

create trigger assign_whatsapp_handoff before insert on public.command_records
for each row when (new.module = 'tasks' and new.source = 'AI Command Centre — WhatsApp staff handoff')
execute function command_automation.assign_whatsapp_handoff();

revoke all on function public.command_whatsapp_handoff_assignment(uuid,text),
  command_automation.assign_whatsapp_handoff() from public, anon, authenticated;
grant execute on function public.command_whatsapp_handoff_assignment(uuid,text),
  command_automation.assign_whatsapp_handoff() to service_role;
