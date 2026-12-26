CREATE OR REPLACE FUNCTION command_automation.save_whatsapp_test_inbox_reply()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  enquiry public.command_records%rowtype;
  message_text text;
  normalized text;
  reply text := '';
  decision text := 'clarify';
  source_reference text;
  is_synthetic boolean;
begin
  if current_user not in ('postgres', 'service_role')
    or new.phone_number_id <> '1435166076339350' then
    return new;
  end if;

  select * into enquiry from public.command_records
  where id = new.enquiry_id and module = 'leads' and environment = 'Test'
    and not is_demo and source = 'AI Command Centre — WhatsApp Test';
  if not found or enquiry.related_record_id is null or enquiry.customer_key is null
    or coalesce(enquiry.details->>'identity_state', '') not in ('matched', 'new') then
    return new;
  end if;

  message_text := btrim(coalesce(enquiry.details->>'original_text', ''));
  if message_text = '' then return new; end if;
  normalized := lower(replace(message_text, '’', ''''));
  is_synthetic := new.message_id like 'wamid.synthetic.%';

  if enquiry.details->>'contact_permission' = 'Opted out'
    or normalized ~ '^(please[[:space:]]+)?(stop|unsubscribe|opt[ -]?out|cancel)[.![:space:]]*$'
    or normalized ~ $re$\m(unsubscribe|opt[ -]?out|stop (messaging|texting|contacting)|do not (message|text|contact)|don't (message|text|contact)|remove (my number|me from)|no more messages)\M$re$ then
    decision := 'opt_out';
  elsif exists (select 1 from public.command_ai_access where paused)
    or enquiry.details->>'human_takeover' = 'true'
    or length(message_text) > 4096
    or normalized ~ '\m(human|person|representative|staff|call me|complaint|refund|billing|existing order|password|credit card|price|prices|pricing|cost|quote|quotation|budget|timeline|turnaround|deadline|delivery date|how much|how long|guarantee)\M' then
    decision := 'staff_review';
  elsif normalized ~ '\m(e[ -]?commerce|online store|online shop|sell(ing)? online|woocommerce|shopify|marketplace|storefront)\M' then
    select k.reference into source_reference from public.command_records k
    where k.reference = 'KB-S360-ECOMMERCE'
      and command_automation.enquiry_knowledge_eligible(k)
      and command_automation.enquiry_knowledge_fingerprint(k) = '455b5a5a1bd844096115bf30cc64883185119c9b1587509931c4b21f7716c739';
    if found then
      decision := 'service_reply';
      reply := 'Sales360’s Ecommerce Sales Cloud supports businesses selling online, including help with ecommerce websites and store operations. Are you starting a new store or improving an existing one? Which sales channels or systems should it connect to?';
    else
      decision := 'staff_review';
    end if;
  elsif normalized ~ '^(hi|hello|hey|good (morning|afternoon|evening))[.![:space:]]*$' then
    decision := 'greeting';
    reply := 'Hi, thanks for contacting Sales360. How can we help with your online store?';
  else
    reply := 'Thanks for reaching out to Sales360. Could you tell us what you’re looking to achieve so the team can point you in the right direction?';
  end if;

  insert into public.command_records (
    reference, module, title, customer_key, company, owner_name, assigned_to, team, source,
    status, next_action, is_demo, environment, related_record_id, details
  ) values (
    'WA-' || upper(replace(enquiry.id::text, '-', '')), 'inbox',
    case when is_synthetic then 'Synthetic WhatsApp Test — Sales360' else 'WhatsApp — ' || left(enquiry.title, 220) end,
    enquiry.customer_key, enquiry.company, enquiry.owner_name, enquiry.assigned_to, enquiry.team,
    enquiry.source, case when decision in ('opt_out', 'staff_review') then 'Human attention' else 'Open' end,
    case when decision = 'opt_out' then 'Review opt-out internally'
      when decision = 'staff_review' then 'Review enquiry before drafting a reply'
      else 'Review the draft reply internally' end,
    false, 'Test', enquiry.id,
    jsonb_build_object(
      'channel', 'WhatsApp', 'phone', enquiry.details->>'phone',
      'whatsapp_provider_state', case when is_synthetic then 'Test' else 'Live' end, 'unread', true, 'last_activity', new.received_at,
      'human_attention', decision in ('opt_out', 'staff_review'), 'human_takeover', decision in ('opt_out', 'staff_review'),
      'latest_message', message_text, 'draft', reply, 'reply_decision', decision,
      'reply_source_reference', source_reference, 'outbound_allowed', false,
      'notes', case when is_synthetic then 'Synthetic Test message. Staff reply preview only.' else 'Staff reply preview only.' end,
      'messages', jsonb_build_array(jsonb_build_object('id', new.message_id, 'direction', 'Inbound',
        'timestamp', new.received_at, 'text', message_text, 'delivery',
        case when is_synthetic then 'Synthetic Test input' else 'Received on WhatsApp' end))
    )
  ) on conflict (reference) do nothing;
  return new;
end;
$function$;

-- Distinguish verified customer traffic from synthetic previews without changing
-- the CRM environment key that must match the related lead.
update public.command_records i
set details = i.details || jsonb_build_object(
  'phone', l.details->>'phone', 'whatsapp_provider_state', 'Live')
from public.command_records l
join command_automation.whatsapp_test_messages w on w.enquiry_id = l.id
where i.related_record_id = l.id and i.customer_key = l.customer_key
  and i.module = 'inbox' and i.environment = 'Test' and not i.is_demo
  and i.details->>'channel' = 'WhatsApp' and i.source = 'AI Command Centre — WhatsApp Test'
  and l.module = 'leads' and l.environment = 'Test' and not l.is_demo and l.source = i.source
  and w.phone_number_id = '1435166076339350' and w.message_id not like 'wamid.synthetic.%';
