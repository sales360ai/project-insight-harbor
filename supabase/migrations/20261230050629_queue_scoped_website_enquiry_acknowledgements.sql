create table command_automation.website_ack_authorizations (
  contact_hash text primary key,
  expires_at timestamptz not null,
  reserved_enquiry_id uuid references public.command_records(id)
);

create table command_automation.website_ack_jobs (
  id uuid primary key default gen_random_uuid(),
  token uuid not null default gen_random_uuid(),
  enquiry_id uuid not null references public.command_records(id),
  channel text not null check (channel in ('whatsapp','email')),
  state text not null default 'queued'
    check (state in ('queued','claimed','blocked','rejected','unconfirmed','accepted','delivered','failed')),
  provider_id text,
  error_code text,
  created_at timestamptz not null default now(),
  checked_at timestamptz,
  unique (enquiry_id,channel)
);

alter table command_automation.website_ack_authorizations enable row level security;
alter table command_automation.website_ack_jobs enable row level security;
revoke all on command_automation.website_ack_authorizations,command_automation.website_ack_jobs from public,anon,authenticated;
grant select,insert,update on command_automation.website_ack_authorizations,command_automation.website_ack_jobs to service_role;

create function command_automation.website_ack_contact_hash(_phone text,_email text)
returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(_phone || '|' || lower(btrim(_email)),'sha256'),'hex');
$$;

create function command_automation.queue_website_acknowledgements()
returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null or new.customer_key is null
    or new.details->>'identity_state' is distinct from 'matched'
    or not coalesce(new.details->>'phone' ~ '^\+[1-9][0-9]{6,14}$',false)
    or length(coalesce(new.details->>'email','')) not between 5 and 254 then
    return new;
  end if;

  update command_automation.website_ack_authorizations
    set reserved_enquiry_id = new.id
    where contact_hash = command_automation.website_ack_contact_hash(
      new.details->>'phone',new.details->>'email')
    and expires_at > now() and reserved_enquiry_id is null;

  if found then
    insert into command_automation.website_ack_jobs(enquiry_id,channel)
      values (new.id,'whatsapp'),(new.id,'email') on conflict (enquiry_id,channel) do nothing;
  end if;
  return new;
end;
$$;

create trigger queue_website_acknowledgements after update of details on public.command_records
for each row when (
  new.module = 'leads' and not new.is_demo and new.source = 'Website — Preview'
  and new.details ? 'website_request_hash' and not (old.details ? 'website_request_hash')
)
execute function command_automation.queue_website_acknowledgements();

create function public.command_claim_website_ack_job(_id uuid,_token uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  delivery command_automation.website_ack_jobs%rowtype;
  enquiry public.command_records%rowtype;
  email_address text;
  phone_number text;
begin
  select * into delivery from command_automation.website_ack_jobs
    where id=_id and token=_token and state='queued' for update;
  if not found then return null; end if;

  select * into enquiry from public.command_records
    where id=delivery.enquiry_id and module='leads' and not is_demo and source='Website — Preview';
  email_address := lower(btrim(enquiry.details->>'email'));
  phone_number := enquiry.details->>'phone';

  if delivery.created_at < now() - interval '30 minutes'
    or enquiry.customer_key is null or enquiry.details->>'identity_state' is distinct from 'matched'
    or not exists (
      select 1 from command_automation.website_ack_authorizations a
      where a.reserved_enquiry_id=enquiry.id and a.expires_at>now()
        and a.contact_hash=command_automation.website_ack_contact_hash(phone_number,email_address)
    )
    or (delivery.channel='whatsapp' and not command_automation.whatsapp_template_contact_allowed(enquiry.customer_key,phone_number))
    or (delivery.channel='email' and exists (
      select 1 from public.command_records c where c.module='customers' and not c.is_demo
        and c.environment=enquiry.environment
        and (c.customer_key=enquiry.customer_key or lower(btrim(c.details->>'email'))=email_address)
        and (lower(c.details->>'contact_permission') in ('opted out','rejected','do not contact')
          or lower(c.details->'consent_by_channel'->>'email')='opted out'
          or c.details->'outbound_allowed'='false'::jsonb)
    )) then
    update command_automation.website_ack_jobs set state='blocked',error_code='recipient_scope_or_permission' where id=_id;
    return null;
  end if;
  update command_automation.website_ack_jobs set state='claimed',checked_at=now() where id=_id;
  return jsonb_build_object(
    'channel',delivery.channel,
    'recipient',case delivery.channel when 'whatsapp' then phone_number else email_address end,
    'name',enquiry.details->>'customer_name',
    'reference',enquiry.reference,
    'service',enquiry.details->>'product_interest'
  );
end;
$$;

create function public.command_finish_website_ack_job(_id uuid,_state text,_provider text,_error text)
returns void language sql set search_path = '' as $$
  update command_automation.website_ack_jobs
    set state=_state,provider_id=_provider,error_code=_error,checked_at=now()
    where id=_id and state='claimed' and _state in ('accepted','rejected','unconfirmed','blocked');
$$;

create function public.command_claim_website_email_status(_id uuid,_token uuid)
returns text language sql set search_path = '' as $$
  update command_automation.website_ack_jobs set checked_at=now()
    where id=_id and token=_token and channel='email' and state='accepted'
      and created_at > now()-interval '30 minutes' and checked_at < now()-interval '45 seconds'
    returning provider_id;
$$;

create function public.command_finish_website_email_status(_id uuid,_provider text,_status text)
returns void language sql set search_path = '' as $$
  update command_automation.website_ack_jobs set state=_status,checked_at=now()
    where id=_id and provider_id=_provider and channel='email' and state='accepted'
      and _status in ('delivered','failed');
$$;

revoke all on function command_automation.website_ack_contact_hash(text,text),
  command_automation.queue_website_acknowledgements(),
  public.command_claim_website_ack_job(uuid,uuid),
  public.command_finish_website_ack_job(uuid,text,text,text),
  public.command_claim_website_email_status(uuid,uuid),
  public.command_finish_website_email_status(uuid,text,text)
from public,anon,authenticated;
grant execute on function command_automation.website_ack_contact_hash(text,text),
  public.command_claim_website_ack_job(uuid,uuid),
  public.command_finish_website_ack_job(uuid,text,text,text),
  public.command_claim_website_email_status(uuid,uuid),
  public.command_finish_website_email_status(uuid,text,text)
to service_role;

select cron.schedule('command-website-acknowledgements','* * * * *',$job$
  select net.http_post(
    url := 'https://project-insight-harbor.lovable.app/api/public/whatsapp/dispatch',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := jsonb_build_object('id',id,'token',token,'kind',
      case state when 'queued' then 'website-ack' else 'website-ack-status' end),
    timeout_milliseconds := 30000
  )
  from command_automation.website_ack_jobs
  where created_at > now()-interval '30 minutes'
    and (state='queued' or (channel='email' and state='accepted' and checked_at < now()-interval '45 seconds'))
  order by created_at,id limit 10;
$job$);
