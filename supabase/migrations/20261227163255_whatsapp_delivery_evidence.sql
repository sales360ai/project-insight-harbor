create index whatsapp_status_payload_index on public.whatsapp_webhook_events
  using gin (payload jsonb_path_ops) where event = 'whatsapp.status';

create function command_automation.whatsapp_delivery_label(_provider_id text)
returns text language sql stable security invoker set search_path = '' as $$
  select coalesce((
    select case status.value->>'status'
      when 'read' then 'Read on WhatsApp'
      when 'delivered' then 'Delivered on WhatsApp'
      when 'sent' then 'Sent by WhatsApp'
      when 'failed' then case status.value#>>'{errors,0,code}'
        when '131042' then 'Delivery failed — WhatsApp billing or account eligibility (131042)'
        else 'Delivery failed — reported by WhatsApp' end
      else 'Accepted by WhatsApp' end
    from public.whatsapp_webhook_events e
    cross join lateral jsonb_path_query(e.payload, '$.entry[*].changes[*].value.statuses[*]') status(value)
    where _provider_id is not null and e.event = 'whatsapp.status'
      and e.payload @> jsonb_build_object('entry', jsonb_build_array(jsonb_build_object(
        'changes', jsonb_build_array(jsonb_build_object('value', jsonb_build_object(
          'statuses', jsonb_build_array(jsonb_build_object('id', _provider_id))))))))
      and status.value->>'id' = _provider_id
      and status.value->>'status' in ('sent','delivered','read','failed')
    order by case status.value->>'status' when 'read' then 4 when 'delivered' then 3 when 'failed' then 2 else 1 end desc,
      e.received_at desc
    limit 1
  ), 'Accepted by WhatsApp');
$$;

revoke all on function command_automation.whatsapp_delivery_label(text) from public, anon, authenticated;
grant execute on function command_automation.whatsapp_delivery_label(text) to service_role;

CREATE OR REPLACE FUNCTION public.command_whatsapp_inbox_info(_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with visible as materialized (select * from command_automation.whatsapp_inbox_threads(_ids)),
  anchor as (select * from visible where inbox_id = _ids[1])
  select jsonb_build_object(
    'recipient', a.recipient,
    'paused', coalesce(c.paused, exists (
      select 1 from public.command_records r where r.id in (select inbox_id from visible)
        and r.details->>'human_takeover' = 'true'
        and coalesce(r.details->>'reply_decision','') not in ('staff_review','opt_out')
    )),
    'windowOpen', max(v.received_at) > now() - interval '24 hours',
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'text', m.body,
        'direction', case when m.author is null then 'Inbound' else 'Outbound' end,
        'timestamp', m.at, 'delivery', m.delivery, 'author', m.author) order by m.at, m.id)
      from (
        select v2.message_id as id, i.details->>'latest_message' as body, v2.received_at as at,
          'Received on WhatsApp' as delivery, null::text as author
        from visible v2 join public.command_records i on i.id = v2.inbox_id
        where v2.customer_key = a.customer_key and v2.recipient = a.recipient
        union all
        select r.provider_id, r.reply_text, r.claimed_at, command_automation.whatsapp_delivery_label(r.provider_id), 'Riya'
        from command_automation.whatsapp_customer_replies r join visible v2 on v2.message_id = r.message_id
        where r.phone_number_id = '1435166076339350' and r.state = 'accepted'
          and v2.customer_key = a.customer_key and v2.recipient = a.recipient
        union all
        select coalesce(s.provider_id, s.request_id::text), s.body, s.created_at,
          case s.state when 'accepted' then command_automation.whatsapp_delivery_label(s.provider_id) when 'rejected' then 'WhatsApp rejected this message'
          when 'unconfirmed' then 'Delivery could not be confirmed' else 'Sending status pending' end, 'Staff'
        from command_automation.whatsapp_staff_messages s join visible v2 on v2.inbox_id = s.inbox_id
        where v2.customer_key = a.customer_key and v2.recipient = a.recipient
      ) m
    ), '[]'::jsonb)
  )
  from anchor a join visible v on v.customer_key = a.customer_key and v.recipient = a.recipient
  left join command_automation.whatsapp_inbox_control c on c.customer_key = a.customer_key and c.recipient = a.recipient
  group by a.customer_key, a.recipient, c.paused;
$function$;
