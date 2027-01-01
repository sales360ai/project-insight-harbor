create table command_automation.razorpay_test_receipts (
  order_id text primary key check (order_id ~ '^order_[A-Za-z0-9]{8,64}$'),
  id uuid unique not null default gen_random_uuid(),
  token uuid not null default gen_random_uuid(),
  recipient text not null check (recipient ~ '^[+]91[0-9]{10}$'),
  customer_name text not null check (length(customer_name) between 1 and 80),
  expires_at timestamptz not null,
  payment_id text unique,
  state text not null default 'armed'
    check (state in ('armed','queued','claimed','blocked','accepted','rejected','unconfirmed')),
  provider_id text,
  error_code text
);
alter table command_automation.razorpay_test_receipts enable row level security;
revoke all on command_automation.razorpay_test_receipts from public, anon, authenticated;
grant select, insert, update on command_automation.razorpay_test_receipts to service_role;

create function public.command_capture_scoped_razorpay_receipt(_order text, _payment text)
returns boolean language plpgsql set search_path = '' as $$
declare receipt command_automation.razorpay_test_receipts;
begin
  if coalesce(_payment,'') !~ '^pay_[A-Za-z0-9]{8,64}$' then return false; end if;
  select * into receipt from command_automation.razorpay_test_receipts
    where order_id=_order and expires_at>now() for update;
  if not found then return false; end if;
  if receipt.state <> 'armed' then return receipt.payment_id = _payment; end if;
  insert into public.command_records(reference,module,title,source,status,environment,is_demo,amount,details)
    values ('ORD-RAZORPAY-TEST-'||_order,'orders','Razorpay ₹2 checkout (Test Mode)',
      'Razorpay Test Mode','Completed','Test',false,0,
      jsonb_build_object('currency','INR','payment_method','Razorpay Test Mode',
        'verified_payment_status','Test captured','provider_confirmed',true,
        'transaction_reference',_payment,'razorpay_order_id',_order,'test_amount_paise',200))
    on conflict (reference) do nothing;
  if not exists (select 1 from public.command_records where reference='ORD-RAZORPAY-TEST-'||_order
    and module='orders' and source='Razorpay Test Mode' and details->>'transaction_reference'=_payment)
  then return false; end if;
  update command_automation.razorpay_test_receipts set payment_id=_payment, state='queued'
    where order_id=_order;
  perform net.http_post(
    url := 'https://sales360.online/api/public/whatsapp/dispatch',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := jsonb_build_object('id',receipt.id,'token',receipt.token,'kind','razorpay-test-receipt'),
    timeout_milliseconds := 30000);
  return true;
end;
$$;

create function public.command_claim_razorpay_test_receipt(_id uuid,_token uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare receipt command_automation.razorpay_test_receipts;
begin
  select * into receipt from command_automation.razorpay_test_receipts
    where id=_id and token=_token and state='queued' and expires_at>now() for update;
  if not found then return null; end if;
  if exists (select 1 from public.command_records c where c.module='customers' and not c.is_demo
    and regexp_replace(c.details->>'phone','[^0-9]','','g')=substring(receipt.recipient from 2)
    and (lower(c.details->>'contact_permission') in ('opted out','rejected','do not contact')
      or lower(c.details->'consent_by_channel'->>'whatsapp')='opted out'
      or c.details->'outbound_allowed'='false'::jsonb)) then
    update command_automation.razorpay_test_receipts set state='blocked',error_code='opted_out' where id=_id;
    return null;
  end if;
  update command_automation.razorpay_test_receipts set state='claimed' where id=_id;
  return jsonb_build_object('recipient',receipt.recipient,'name',receipt.customer_name,
    'order',receipt.order_id,'payment',receipt.payment_id);
end;
$$;

create function public.command_finish_razorpay_test_receipt(
  _id uuid,_state text,_provider text,_error text
) returns void language sql set search_path = '' as $$
  update command_automation.razorpay_test_receipts
    set state=_state,provider_id=_provider,error_code=_error
    where id=_id and state='claimed' and _state in ('blocked','accepted','rejected','unconfirmed');
$$;

revoke all on function public.command_capture_scoped_razorpay_receipt(text,text),
  public.command_claim_razorpay_test_receipt(uuid,uuid),
  public.command_finish_razorpay_test_receipt(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.command_capture_scoped_razorpay_receipt(text,text),
  public.command_claim_razorpay_test_receipt(uuid,uuid),
  public.command_finish_razorpay_test_receipt(uuid,text,text,text) to service_role;
