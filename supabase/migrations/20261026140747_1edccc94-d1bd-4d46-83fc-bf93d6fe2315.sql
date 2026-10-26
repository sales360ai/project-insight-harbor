create type public.command_role as enum ('Super Admin','Sales/Operations User','Knowledge Contributor','Reporting Viewer');
create table public.staff_profiles (id uuid primary key references auth.users(id) on delete cascade, full_name text not null default '', timezone text not null default 'Asia/Kolkata', notifications boolean not null default true, active boolean not null default true, team text not null default 'Sales', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
grant select, update on public.staff_profiles to authenticated; grant all on public.staff_profiles to service_role;
alter table public.staff_profiles enable row level security;
create policy staff_read_self on public.staff_profiles for select to authenticated using(id=auth.uid());
create table public.command_user_roles (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, role public.command_role not null, scope text not null default 'team', created_at timestamptz not null default now(), unique(user_id,role));
grant select on public.command_user_roles to authenticated; grant all on public.command_user_roles to service_role;
alter table public.command_user_roles enable row level security;
create policy role_read_self on public.command_user_roles for select to authenticated using(user_id=auth.uid());
create table public.command_permissions (id uuid primary key default gen_random_uuid(), role public.command_role not null, module text not null, actions text[] not null, unique(role,module));
grant select on public.command_permissions to authenticated; grant all on public.command_permissions to service_role;
alter table public.command_permissions enable row level security;
create policy permissions_read on public.command_permissions for select to authenticated using(true);
insert into public.command_permissions(role,module,actions) select 'Super Admin',m,array['view','create','edit','assign','send','approve','export','configure'] from unnest(array['dashboard','leads','customers','pipeline','tasks','appointments','quotations','orders','products','approvals','inbox','campaigns','templates','calls','support','retention','ai','knowledge','revenue','reports','integrations','settings','sales-rules','users','import','health','audit']) m;
insert into public.command_permissions(role,module,actions) select 'Sales/Operations User',m,array['view','create','edit','assign','send','export'] from unnest(array['leads','customers','pipeline','tasks','appointments','quotations','inbox','calls','support','retention']) m;
insert into public.command_permissions(role,module,actions) values ('Sales/Operations User','dashboard',array['view']),('Sales/Operations User','orders',array['view']),('Sales/Operations User','products',array['view']),('Knowledge Contributor','dashboard',array['view']),('Knowledge Contributor','knowledge',array['view','create','edit']),('Reporting Viewer','dashboard',array['view']),('Reporting Viewer','revenue',array['view','export']),('Reporting Viewer','reports',array['view','export']);
create function public.command_can(_module text,_action text) returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from command_user_roles r join command_permissions p on p.role=r.role join staff_profiles s on s.id=r.user_id where r.user_id=auth.uid() and s.active and p.module=_module and _action=any(p.actions) and (r.role<>'Super Admin' or coalesce(auth.jwt()->>'aal','')='aal2')) $$;
revoke all on function public.command_can(text,text) from public; grant execute on function public.command_can(text,text) to authenticated;
create function public.command_is_admin() returns boolean language sql stable security definer set search_path=public as $$ select public.command_can('users','configure') $$;
revoke all on function public.command_is_admin() from public; grant execute on function public.command_is_admin() to authenticated;
create policy admin_read_profiles on public.staff_profiles for select to authenticated using(public.command_is_admin());
create policy admin_update_profiles on public.staff_profiles for update to authenticated using(public.command_is_admin()) with check(public.command_is_admin());
create policy admin_read_roles on public.command_user_roles for select to authenticated using(public.command_is_admin());
create table public.command_settings (id integer primary key default 1, invitation_days integer not null default 7, session_minutes integer not null default 30, max_login_attempts integer not null default 5, lockout_minutes integer not null default 15, environment text not null default 'Test', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
grant select,update on public.command_settings to authenticated; grant all on public.command_settings to service_role;
alter table public.command_settings enable row level security;
create policy settings_read on public.command_settings for select to authenticated using(public.command_can('dashboard','view'));
create policy settings_admin on public.command_settings for update to authenticated using(public.command_can('settings','configure')) with check(public.command_can('settings','configure'));
insert into public.command_settings(id) values(1);
create table public.command_invitations(id uuid primary key default gen_random_uuid(), email text not null, full_name text not null, role public.command_role not null, expires_at timestamptz not null default now()+interval '7 days', accepted_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
grant select on public.command_invitations to authenticated; grant all on public.command_invitations to service_role;
alter table public.command_invitations enable row level security;
create policy invitations_admin on public.command_invitations for select to authenticated using(public.command_is_admin());
create table public.command_login_limits(key text primary key, attempts integer not null default 0, locked_until timestamptz, updated_at timestamptz not null default now());
grant all on public.command_login_limits to service_role;
alter table public.command_login_limits enable row level security;
create function public.command_login_check(_key text) returns boolean language plpgsql security definer set search_path=public as $$ declare permitted boolean; begin insert into command_login_limits(key) values(_key) on conflict do nothing; update command_login_limits set attempts=case when updated_at<now()-interval '15 minutes' then 0 else attempts end, updated_at=now() where key=_key and (locked_until is null or locked_until<now()); select locked_until is null or locked_until<now() into permitted from command_login_limits where key=_key; return permitted; end $$;
create function public.command_login_result(_key text,_success boolean) returns void language plpgsql security definer set search_path=public as $$ declare limit_count integer; lock_minutes integer; begin select max_login_attempts,lockout_minutes into limit_count,lock_minutes from command_settings where id=1; update command_login_limits set attempts=case when _success then 0 else attempts+1 end, locked_until=case when _success then null when attempts+1>=limit_count then now()+make_interval(mins=>lock_minutes) else null end, updated_at=now() where key=_key; end $$;
revoke all on function public.command_login_check(text), public.command_login_result(text,boolean) from public,anon,authenticated; grant execute on function public.command_login_check(text), public.command_login_result(text,boolean) to service_role;
create table public.command_records(id uuid primary key default gen_random_uuid(), reference text not null unique, module text not null, title text not null, customer_key text, company text, owner_name text not null default 'Unassigned', assigned_to uuid, team text not null default 'Sales', source text not null default 'Website', status text not null default 'New', approval_state text not null default 'Not required', execution_state text not null default 'Not started', delivery_state text not null default 'Delivery status unavailable.', amount numeric not null default 0, next_action text, due_at timestamptz, is_ai boolean not null default false, is_demo boolean not null default false, environment text not null default 'Test', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
grant select on public.command_records to anon; grant select,insert,update,delete on public.command_records to authenticated; grant all on public.command_records to service_role;
alter table public.command_records enable row level security;
create function public.command_scope(_assigned uuid,_team text) returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from command_user_roles r join staff_profiles p on p.id=r.user_id where r.user_id=auth.uid() and p.active and (r.role in ('Super Admin','Reporting Viewer') or _assigned=auth.uid() or (r.scope='team' and p.team=_team))) $$;
revoke all on function public.command_scope(uuid,text) from public; grant execute on function public.command_scope(uuid,text) to authenticated;
create policy sample_read on public.command_records for select to anon using(is_demo and environment='Test');
create policy staff_record_read on public.command_records for select to authenticated using(public.command_can(module,'view') and public.command_scope(assigned_to,team));
create policy staff_record_create on public.command_records for insert to authenticated with check(not is_demo and public.command_can(module,'create') and public.command_scope(assigned_to,team));
create policy staff_record_edit on public.command_records for update to authenticated using(not is_demo and public.command_can(module,'edit') and public.command_scope(assigned_to,team)) with check(not is_demo and public.command_can(module,'edit') and public.command_scope(assigned_to,team));
create table public.command_activity(id uuid primary key default gen_random_uuid(),record_id uuid not null references public.command_records(id) on delete cascade, actor_id uuid,actor_name text not null, action text not null, is_ai boolean not null default false, created_at timestamptz not null default now());
grant select on public.command_activity to anon,authenticated; grant all on public.command_activity to service_role;
alter table public.command_activity enable row level security;
create policy sample_activity_read on public.command_activity for select to anon using(exists(select 1 from command_records r where r.id=record_id and r.is_demo and r.environment='Test'));
create policy staff_activity_read on public.command_activity for select to authenticated using(exists(select 1 from command_records r where r.id=record_id));
create function public.command_record_guard() returns trigger language plpgsql set search_path=public as $$ begin if auth.uid() is not null then if new.assigned_to is distinct from old.assigned_to and not public.command_can(old.module,'assign') then raise exception 'You do not have permission to view this record.'; end if; if new.approval_state is distinct from old.approval_state and not public.command_can(old.module,'approve') then raise exception 'You do not have permission to view this record.'; end if; if new.delivery_state is distinct from old.delivery_state then raise exception 'Delivery status is provider-owned.'; end if; end if; new.updated_at=now(); return new; end $$;
create trigger record_guard before update on public.command_records for each row execute function public.command_record_guard();
create function public.command_record_audit() returns trigger language plpgsql security definer set search_path=public as $$ begin insert into command_activity(record_id,actor_id,actor_name,action,is_ai) values(new.id,auth.uid(),coalesce((select full_name from staff_profiles where id=auth.uid()),'System'),case when TG_OP='INSERT' then 'Record created' else 'Record updated: '||new.status end,new.is_ai); return new; end $$;
create trigger record_audit after insert or update on public.command_records for each row execute function public.command_record_audit();
create function public.command_touch_updated() returns trigger language plpgsql set search_path=public as $$ begin new.updated_at=now(); return new; end $$;
create trigger staff_touch before update on public.staff_profiles for each row execute function public.command_touch_updated();
create trigger settings_touch before update on public.command_settings for each row execute function public.command_touch_updated();
create trigger invitations_touch before update on public.command_invitations for each row execute function public.command_touch_updated();
insert into public.command_records(reference,module,title,customer_key,company,owner_name,source,status,amount,next_action,due_at,is_ai,is_demo,created_at) values
('ENQ-1041','leads','Bulk packaging enquiry','sample-01','Evergreen Retail','Ananya Rao','Website','New',0,'Qualify requirements',now()+interval '2 hours',false,true,now()-interval '1 day'),
('ENQ-1042','leads','Request for wholesale pricing','sample-01','Evergreen Retail','Ananya Rao','Email','Qualified',0,'Prepare quotation',now()+interval '4 hours',false,true,now()-interval '1 day'),
('ENQ-1043','leads','Custom gift boxes','sample-02','Bloom & Co.','Rahul Shah','WhatsApp','New',0,'Contact customer',now()+interval '1 hour',false,true,now()-interval '2 days'),
('ENQ-1044','leads','Corporate supply enquiry','sample-03','Northstar Trading','Unassigned','Website','New',0,'Assign an owner',now(),false,true,now()-interval '2 days'),
('ENQ-1045','leads','Repeat order enquiry','sample-04','Studio Form','Priya Nair','Email','Qualified',0,'Discuss timeline',now()+interval '1 day',false,true,now()-interval '3 days'),
('ENQ-1046','leads','Product specifications','sample-05','Urban Living','Unassigned','WhatsApp','New',0,'Assign an owner',now(),false,true,now()-interval '3 days'),
('ENQ-1047','leads','Delivery timeline enquiry','sample-02','Bloom & Co.','Rahul Shah','Email','Qualified',0,'Share proposal',now()+interval '1 day',false,true,now()-interval '4 days'),
('ENQ-1048','leads','Wholesale partnership','sample-06','Greenleaf Stores','Ananya Rao','Website','Qualified',0,'Book discovery call',now()+interval '2 days',false,true,now()-interval '5 days'),
('OPP-2081','pipeline','Quarterly packaging supply','sample-01','Evergreen Retail','Ananya Rao','Website','Negotiation',285000,'Confirm final quantities',now()-interval '1 day',false,true,now()-interval '4 days'),
('OPP-2082','pipeline','Festive gifting collection','sample-02','Bloom & Co.','Rahul Shah','WhatsApp','Proposal',180000,'Follow up on quotation',now()-interval '2 days',false,true,now()-interval '6 days'),
('OPP-2083','pipeline','Corporate office supplies','sample-03','Northstar Trading','Priya Nair','Website','Qualified',125000,'Prepare tailored proposal',now()+interval '1 day',false,true,now()-interval '8 days'),
('OPP-2084','pipeline','Retail expansion order','sample-05','Urban Living','Ananya Rao','Email','New',95000,null,null,false,true,now()-interval '10 days'),
('OPP-2085','pipeline','Annual supply agreement','sample-06','Greenleaf Stores','Rahul Shah','Website','Negotiation',420000,'Schedule decision call',now()+interval '1 day',false,true,now()-interval '12 days'),
('OPP-2086','pipeline','Studio starter collection','sample-04','Studio Form','Priya Nair','Email','Won',156000,'Await commerce confirmation',null,false,true,now()-interval '14 days'),
('OPP-2087','pipeline','Seasonal product range','sample-07','Oak Market','Rahul Shah','Website','Lost',85000,null,null,false,true,now()-interval '16 days'),
('TSK-3021','tasks','Follow up on festive quotation','sample-02','Bloom & Co.','Rahul Shah','WhatsApp','Overdue',0,'Call purchasing lead',now()-interval '2 days',false,true,now()-interval '3 days'),
('TSK-3022','tasks','Confirm packaging quantities','sample-01','Evergreen Retail','Ananya Rao','Email','Overdue',0,'Request final quantity',now()-interval '1 day',false,true,now()-interval '2 days'),
('TSK-3023','tasks','Prepare corporate proposal','sample-03','Northstar Trading','Priya Nair','Website','Pending',0,'Draft proposal',now()+interval '1 day',false,true,now()-interval '1 day'),
('APT-4011','appointments','Wholesale discovery call','sample-06','Greenleaf Stores','Ananya Rao','Website','Booked',0,'Discovery call',now()+interval '2 hours',false,true,now()-interval '1 day'),
('APT-4012','appointments','Supply agreement discussion','sample-01','Evergreen Retail','Rahul Shah','Email','Booked',0,'Discuss terms',now()+interval '4 hours',false,true,now()-interval '2 days'),
('QUO-5021','quotations','Festive gift box proposal','sample-02','Bloom & Co.','Rahul Shah','Email','Awaiting response',180000,'Review before sending',now()+interval '1 day',false,true,now()-interval '4 days'),
('QUO-5022','quotations','Corporate supply proposal','sample-03','Northstar Trading','Priya Nair','Email','Draft',125000,'Complete draft',now()+interval '1 day',false,true,now()-interval '3 days'),
('AI-6021','approvals','Follow-up recommendation','sample-02','Bloom & Co.','Rahul Shah','System','Awaiting approval',0,'Approve follow-up draft',now(),true,true,now()-interval '1 day'),
('AI-6022','approvals','Quotation review','sample-01','Evergreen Retail','Ananya Rao','System','Awaiting approval',0,'Review proposed terms',now(),true,true,now()-interval '2 days'),
('AI-6023','ai','Opportunity risk detected','sample-01','Evergreen Retail','Ananya Rao','System','Recommendation',0,'Review overdue next action',now(),true,true,now()-interval '1 day'),
('AI-6024','ai','Follow-up draft prepared','sample-02','Bloom & Co.','Rahul Shah','System','Approved',0,'Review before execution',now(),true,true,now()-interval '3 days'),
('AI-6025','ai','Lead classification completed','sample-03','Northstar Trading','Priya Nair','System','Completed',0,'Review classification',null,true,true,now()-interval '4 days'),
('AI-6026','ai','Owner changed recommendation','sample-05','Urban Living','Ananya Rao','System','Human override',0,'Confirm ownership',null,true,true,now()-interval '5 days'),
('INB-7011','inbox','Pricing question awaiting reply','sample-02','Bloom & Co.','Rahul Shah','WhatsApp','Unanswered',0,'Respond to pricing question',now(),false,true,now()-interval '1 day'),
('SUP-8011','support','Packaging quality review','sample-04','Studio Form','Priya Nair','Email','Escalated',0,'Review customer concern',now(),false,true,now()-interval '2 days'),
('KNW-9011','knowledge','Wholesale terms and conditions',null,null,'Priya Nair','Internal','Draft',0,'Submit for review',null,false,true,now()-interval '2 days');
update public.command_records set approval_state='Approved',execution_state='Not started' where reference in ('AI-6024','QUO-5021');
update public.command_records set approval_state='Awaiting approval' where module='approvals';
update public.command_records set execution_state='Completed' where reference='AI-6025';
insert into public.command_activity(record_id,actor_name,action,is_ai) select id,owner_name,'Test activity — not sent to a customer.',is_ai from public.command_records where is_demo;
