update public.command_records r set title=c.title,company=c.company from public.command_records c where c.module='customers' and c.customer_key=r.customer_key and r.reference in ('CON-6003','CON-6004');
update public.command_records set details=details||jsonb_build_object('responsibility_reference',case reference when 'AI-6023' then 'AI-0001' when 'AI-6024' then 'AI-0004' when 'AI-6025' then 'AI-0003' else 'AI-0008' end) where reference in ('AI-6023','AI-6024','AI-6025','AI-6026');
update public.command_records set status='Awaiting Internal Action' where reference='SUP-8011';
create table public.command_ai_access(id integer primary key default 1,paused boolean not null default false,reason text,code integer,updated_at timestamptz not null default now());
grant select on public.command_ai_access to authenticated;grant all on public.command_ai_access to service_role;
alter table public.command_ai_access enable row level security;
create policy ai_access_read on public.command_ai_access for select to authenticated using(command_can('dashboard','view'));
insert into public.command_ai_access(id) values(1);
create or replace function public.command_phase3_lifecycle() returns trigger language plpgsql set search_path=public as $$ begin
if new.module not in ('inbox','campaigns','templates','calls','support','retention','ai','knowledge') or auth.uid() is null then return new;end if;
if TG_OP='UPDATE' then
if new.status in ('Approved','Awaiting approval') and new.status is distinct from old.status and new.approval_state not in ('Approved','Awaiting approval') then raise exception 'Use the approval queue for review decisions.';end if;
if new.module='support' and old.status in ('Closed','Resolved') and new.status='New' and length(coalesce(new.details->>'decision_reason',''))<3 then raise exception 'Reopening requires an explanation.';end if;
if new.module='ai' and new.status='Active' and new.details->>'test_results' not like 'Passed%' then raise exception 'Test and review this version before publication.';end if;
if new.module='knowledge' and new.status='Published' and new.details->>'review_date' is not null and (new.details->>'review_date')::date<current_date then raise exception 'Review expired knowledge before publication.';end if;
if (new.details->'storage_path') is distinct from (old.details->'storage_path') and (new.module<>'knowledge' or split_part(new.details->>'storage_path','/',1)<>auth.uid()::text or split_part(new.details->>'storage_path','/',2)<>new.id::text) then raise exception 'Invalid private source path.';end if;
end if;return new;end $$;
revoke execute on function public.command_phase3_lifecycle() from public,anon,authenticated;grant execute on function public.command_phase3_lifecycle() to service_role;
create trigger z_phase3_lifecycle before insert or update on public.command_records for each row execute function public.command_phase3_lifecycle();