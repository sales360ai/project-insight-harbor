create or replace function command_automation.whatsapp_template_contact_allowed(_key text, _recipient text)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.command_records c where c.module = 'customers' and c.environment = 'Test'
      and not c.is_demo and c.status = 'Active' and c.customer_key = _key
      and regexp_replace(c.details->>'phone','[^0-9]','','g') = substring(_recipient from 2)
      and lower(c.details->'consent_by_channel'->>'whatsapp') in ('opted in','allowed','consented')
    )
    and not exists (
      select 1 from public.command_records r where not r.is_demo and r.environment = 'Test'
        and (r.customer_key = _key or regexp_replace(r.details->>'phone','[^0-9]','','g') = substring(_recipient from 2))
        and (lower(r.details->>'contact_permission') in ('opted out','rejected','do not contact')
          or lower(r.details->'consent_by_channel'->>'whatsapp') = 'opted out'
          or (r.module = 'customers' and r.details->'outbound_allowed' = 'false'::jsonb)
          or (r.source = 'AI Command Centre — WhatsApp Test' and r.details->>'phone' = _recipient and (
            r.details->>'original_text' ~* '^[[:space:]]*(please[[:space:]]+)?(stop|unsubscribe|opt[ -]?out|cancel)[.![:space:]]*$'
            or r.details->>'original_text' ~* '\m(stop (messaging|contacting|texting)|do not (contact|message|text)|don.t contact|unsubscribe)\M'
          )))
    );
$$;
