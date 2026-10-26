create or replace function public.command_config_guard() returns trigger language plpgsql set search_path=public as $$ begin
if command_redact(new.payload)<>new.payload then raise exception 'Credentials must be stored securely, not in dashboard configuration.';end if;
if TG_OP='INSERT' and auth.uid() is not null and (new.state<>'Draft' or new.approved_by is not null or new.test_results is not null) then raise exception 'Save draft first.';end if;
if TG_OP='UPDATE' then
if new.module<>old.module or new.version<>old.version then raise exception 'Create a new version.';end if;
if old.state in ('Published','Archived') and new.payload is distinct from old.payload then raise exception 'Published versions are immutable. Create a draft.';end if;
if new.payload is distinct from old.payload then new.state='Draft';new.test_results=null;new.approved_by=null;new.approved_at=null;end if;
if new.state is distinct from old.state and not ((old.state='Draft' and new.state='Reviewed') or (old.state='Reviewed' and new.state='Tested') or (old.state='Tested' and new.state='Approved') or (old.state='Approved' and new.state='Published') or (old.state='Published' and new.state='Archived') or new.state='Draft') then raise exception 'Follow draft, review, test, approval, publication sequence.';end if;
if new.state='Tested' and (new.test_results is null or not command_is_admin()) then raise exception 'Reviewed test evidence required.';end if;
if new.state='Approved' and (old.state<>'Tested' or new.approved_by is distinct from auth.uid() or not command_is_admin()) then raise exception 'Tested configuration and administrator approval required.';end if;
if new.approved_by is distinct from old.approved_by and new.approved_by is not null and (not command_is_admin() or new.approved_by<>auth.uid() or old.state<>'Tested') then raise exception 'Review and test before approval.';end if;
if new.state='Published' and old.state<>'Published' and (not command_is_admin() or old.state<>'Approved' or new.approved_by is null or new.test_results is null) then raise exception 'Tested approved configuration required.';end if;
end if;return new;end $$;
revoke all on function public.command_config_guard() from public,anon,authenticated;grant execute on function public.command_config_guard() to service_role;