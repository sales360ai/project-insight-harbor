revoke execute on function public.command_can(text,text),public.command_is_admin(),public.command_scope(uuid,text),public.command_record_audit() from public,anon;
revoke execute on function public.command_record_audit() from authenticated;
grant execute on function public.command_record_audit() to service_role;
create policy service_security_only on public.command_login_limits for all to service_role using(true) with check(true);
revoke execute on function public.command_record_guard(),public.command_touch_updated() from public,anon,authenticated;