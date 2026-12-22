create table staff_voice_private.pilots (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
alter table staff_voice_private.pilots enable row level security;
revoke all on staff_voice_private.pilots from public, anon, authenticated;
insert into staff_voice_private.pilots(email) values ('speedup.online2024@gmail.com');
create index sessions_staff_idx on staff_voice_private.sessions(staff);

create function public.staff_voice_pilot_allowed(_email text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from staff_voice_private.pilots where email = lower(_email));
$$;
revoke all on function public.staff_voice_pilot_allowed(text) from public, anon, authenticated;
grant execute on function public.staff_voice_pilot_allowed(text) to service_role;

create function public.staff_voice_pilot_test(op text, uid uuid, cid text, code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  delete from staff_voice_private.sessions where expires <= now();
  if not exists (
       select 1 from auth.users u
       join staff_voice_private.pilots p on p.email = lower(u.email)
       where u.id = uid and u.email_confirmed_at is not null and u.deleted_at is null
         and (u.banned_until is null or u.banned_until <= now()))
     or not exists (select 1 from auth.mfa_factors f where f.user_id = uid and f.status = 'verified')
     or exists (select 1 from public.command_user_roles where user_id = uid)
  then return null; end if;
  if op='start' and cid ~ '^conv_[a-zA-Z0-9_-]{5,120}$' and code ~ '^[0-9]{8}$' then
    insert into staff_voice_private.sessions(conversation,staff,pairing,expires)
      values(cid,uid,code,now()+interval '2 minutes') on conflict do nothing
      returning jsonb_build_object('pairing',pairing) into result;
  elsif op='approve' then
    update staff_voice_private.sessions
      set brief=jsonb_build_object('reference','TEST-PILOT-FIXTURE','status','Synthetic Test fixture','approval',null,'updated',now()),
          expires=now()+interval '60 seconds'
      where staff=uid and pairing=code and expires>now() and brief is null and not used
      returning 'true'::jsonb into result;
  elsif op='transfer' then
    update staff_voice_private.sessions set handed=true
      where staff=uid and conversation=cid and expires>now() and brief is not null and not handed and not used
      returning 'true'::jsonb into result;
  elsif op='read' then
    select brief into result from staff_voice_private.sessions
      where staff=uid and conversation=cid and expires>now() and handed and not used for update;
    if result is not null then
      update staff_voice_private.sessions set used=true,brief=null where conversation=cid;
    end if;
  end if;
  return result;
end $$;
revoke all on function public.staff_voice_pilot_test(text,uuid,text,text) from public, anon, authenticated;
grant execute on function public.staff_voice_pilot_test(text,uuid,text,text) to service_role;
