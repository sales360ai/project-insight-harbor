create schema if not exists staff_voice_private;
revoke all on schema staff_voice_private from public, anon, authenticated;
create table staff_voice_private.sessions (
  conversation text primary key,
  staff uuid not null references auth.users(id) on delete cascade,
  pairing text unique not null,
  expires timestamptz not null,
  brief jsonb,
  handed boolean not null default false,
  used boolean not null default false
);
alter table staff_voice_private.sessions enable row level security;
create function public.staff_voice_test(op text, uid uuid, cid text, code text, summary_json jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  delete from staff_voice_private.sessions where expires <= now();
  if not exists (select 1 from public.staff_profiles where id=uid and active)
     or not exists (select 1 from public.command_user_roles where user_id=uid and role in ('Super Admin','Sales/Operations User'))
  then return null; end if;
  if op='start' and cid ~ '^conv_[a-zA-Z0-9_-]{5,120}$' and code ~ '^[0-9]{8}$' then
    insert into staff_voice_private.sessions(conversation,staff,pairing,expires)
      values(cid,uid,code,now()+interval '2 minutes') on conflict do nothing
      returning jsonb_build_object('pairing',pairing) into result;
  elsif op='approve' and summary_json is not null then
    update staff_voice_private.sessions set brief=summary_json,expires=now()+interval '60 seconds'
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
revoke all on function public.staff_voice_test(text,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.staff_voice_test(text,uuid,text,text,jsonb) to service_role;
