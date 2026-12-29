create function command_automation.stage_enquiry_sales_records(_enquiry_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  enquiry public.command_records%rowtype;
  initial_stage text;
  items jsonb;
  quoted_amount numeric;
begin
  select * into enquiry from public.command_records
  where id = _enquiry_id and module = 'leads' and not is_demo;
  if not found then return; end if;

  initial_stage := (public.command_pipeline_stages())[1];
  if initial_stage is not null then
    insert into public.command_records
      (reference,module,title,customer_key,company,owner_name,assigned_to,team,source,status,
       is_demo,environment,related_record_id,details)
    values
      ('OPP-INTAKE-' || replace(enquiry.id::text,'-',''),'pipeline',enquiry.title,
       enquiry.customer_key,enquiry.company,enquiry.owner_name,enquiry.assigned_to,enquiry.team,
       enquiry.source,initial_stage,false,enquiry.environment,enquiry.id,
       jsonb_build_object('product_interest',enquiry.details->>'product_interest'))
    on conflict (reference) do nothing;
  end if;

  if enquiry.source not like 'Website — %'
      or enquiry.details->>'submission_type' is distinct from 'proposal_request'
      or jsonb_typeof(enquiry.details->'cart') is distinct from 'array' then
    return;
  end if;

  select jsonb_agg(jsonb_build_object(
           'product',initcap(line->>'plan'),
           'description',concat_ws(' · ',nullif(initcap(line->>'period'),''),
             case when jsonb_typeof(line->'ad_budget_minor')='number'
               then 'Ad budget requested separately: INR ' ||
                    ((line->>'ad_budget_minor')::numeric/100)::text end),
           'quantity',(line->>'quantity')::numeric,
           'unit_price',(line->>'unit_price_minor')::numeric/100,
           'discount',0,'tax',0
         ) order by position),
         sum((line->>'quantity')::numeric * (line->>'unit_price_minor')::numeric/100)
    into items,quoted_amount
  from jsonb_array_elements(enquiry.details->'cart') with ordinality as cart(line,position)
  where line->>'currency'='INR' and length(line->>'plan') between 1 and 100
    and case when jsonb_typeof(line->'quantity')='number'
             then (line->>'quantity')::numeric between 1 and 100 else false end
    and case when jsonb_typeof(line->'unit_price_minor')='number'
             then (line->>'unit_price_minor')::numeric between 0 and 100000000000 else false end;

  if items is null or jsonb_array_length(items) <> jsonb_array_length(enquiry.details->'cart') then
    return;
  end if;

  insert into public.command_records
    (reference,module,title,customer_key,company,owner_name,assigned_to,team,source,status,
     amount,next_action,is_demo,environment,related_record_id,details)
  values
    ('QUO-INTAKE-' || replace(enquiry.id::text,'-',''),'quotations',
     left('Quotation for ' || coalesce(nullif(enquiry.details->>'product_interest',''),'website plan'),300),
     enquiry.customer_key,enquiry.company,enquiry.owner_name,enquiry.assigned_to,enquiry.team,
     enquiry.source,'Draft',quoted_amount,'Review cart pricing, taxes and terms before approval',
     false,enquiry.environment,enquiry.id,
     jsonb_build_object('document_type','Quotation','version',1,'currency','INR','line_items',items))
  on conflict (reference) do nothing;
end;
$$;

revoke all on function command_automation.stage_enquiry_sales_records(uuid) from public, anon, authenticated;

grant execute on function command_automation.stage_enquiry_sales_records(uuid) to service_role;

create function command_automation.stage_sales_records_after_intake()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform command_automation.stage_enquiry_sales_records(new.enquiry_record_id);
  return new;
end;
$$;

revoke all on function command_automation.stage_sales_records_after_intake() from public, anon, authenticated;

create trigger stage_sales_records_after_intake
after insert on command_automation.enquiry_intake
for each row execute function command_automation.stage_sales_records_after_intake();
