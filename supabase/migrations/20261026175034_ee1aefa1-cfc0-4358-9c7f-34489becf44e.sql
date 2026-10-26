create or replace function public.command_phase3_version() returns trigger language plpgsql set search_path=public as $$ declare v integer; begin
if new.module not in ('ai','templates') then return new;end if;
if auth.uid() is null then return new;end if;
if TG_OP='INSERT' then new.details=new.details||jsonb_build_object('version',1);return new;end if;
if new.module='ai' and new.details->'instructions' is distinct from old.details->'instructions' then new.details=new.details||jsonb_build_object('test_reviewed',false);end if;
if new.module='ai' and new.status='Active' and (new.details->>'test_reviewed' is distinct from 'true' or new.details->>'tested_instructions' is distinct from new.details->>'instructions' or length(coalesce(new.details->>'last_test_output',''))<3) then raise exception 'A real test, human review and approval are required before publishing an AI version.';end if;
if new.module='templates' and (new.details->'content' is distinct from old.details->'content' or new.details->'personalization_fields' is distinct from old.details->'personalization_fields') then new.details=new.details||jsonb_build_object('version',coalesce((old.details->>'version')::integer,1)+1);end if;
if new.module='ai' and new.status='Active' and old.status<>'Active' then
v=coalesce((old.details->>'current_version')::integer,0)+1;
new.details=new.details||jsonb_build_object('current_version',v,'versions',coalesce(old.details->'versions','[]'::jsonb)||jsonb_build_array(jsonb_build_object('version',v,'instructions',new.details->>'instructions','approval','Approved','published_at',now())));
end if;return new;end $$;
revoke execute on function public.command_phase3_version() from public,anon,authenticated;grant execute on function public.command_phase3_version() to service_role;
create trigger zz_phase3_version before insert or update on public.command_records for each row execute function public.command_phase3_version();
create or replace function public.command_phase3_lifecycle() returns trigger language plpgsql set search_path=public as $$ begin
if new.module not in ('inbox','campaigns','templates','calls','support','retention','ai','knowledge') or auth.uid() is null then return new;end if;
if TG_OP='UPDATE' then
if new.status in ('Approved','Awaiting approval') and new.status is distinct from old.status and new.approval_state not in ('Approved','Awaiting approval') then raise exception 'Use the approval queue for review decisions.';end if;
if new.module='support' and old.status in ('Closed','Resolved') and new.status='New' and length(coalesce(new.details->>'decision_reason',''))<3 then raise exception 'Reopening requires an explanation.';end if;
if new.module='knowledge' and new.status='Published' and new.details->>'review_date' is not null and (new.details->>'review_date')::date<current_date then raise exception 'Review expired knowledge before publication.';end if;
if (new.details->'storage_path') is distinct from (old.details->'storage_path') and (new.module<>'knowledge' or split_part(new.details->>'storage_path','/',1)<>auth.uid()::text or split_part(new.details->>'storage_path','/',2)<>new.id::text) then raise exception 'Invalid private source path.';end if;
end if;return new;end $$;