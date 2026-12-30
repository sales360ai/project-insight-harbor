create function command_automation.stage_website_cart_quotation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null then
    perform command_automation.stage_enquiry_sales_records(new.id);
  end if;
  return new;
end;
$$;

revoke all on function command_automation.stage_website_cart_quotation() from public, anon, authenticated;

create trigger stage_website_cart_quotation
after update of details on public.command_records
for each row
when (
  new.module = 'leads' and not new.is_demo and new.source like 'Website — %'
  and new.details->>'submission_type' = 'proposal_request'
  and new.details->'cart' is distinct from old.details->'cart'
)
execute function command_automation.stage_website_cart_quotation();