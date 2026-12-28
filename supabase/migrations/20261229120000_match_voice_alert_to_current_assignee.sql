CREATE OR REPLACE FUNCTION public.command_claim_whatsapp_staff_alert_test(_task_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  target command_automation.whatsapp_staff_alert_config%rowtype;
  task_uuid uuid;
  staff_uuid uuid;
  lead_reference text;
begin
  select * into target from command_automation.whatsapp_staff_alert_config where slot and enabled;
  if not found then return jsonb_build_object('state','configuration_required'); end if;
  select a.staff_id into staff_uuid
    from command_automation.whatsapp_handoff_assignment a
    join public.staff_profiles p on p.id = a.staff_id and p.active
    where a.slot and a.phone = target.team_number;
  if staff_uuid is null then return jsonb_build_object('state','assignment_required'); end if;
  select t.id, l.reference into task_uuid, lead_reference
    from public.command_records t join public.command_records l on l.id = t.related_record_id
    join command_automation.whatsapp_test_messages m on m.enquiry_id = l.id
    where t.reference = _task_reference and t.assigned_to = staff_uuid and t.environment = 'Test' and t.module = 'tasks'
      and t.source = 'AI Command Centre — WhatsApp staff handoff' and t.status = 'Pending'
      and not t.is_demo and t.details->>'handoff_kind' = 'call_now'
      and l.environment = 'Test' and l.details->>'contact_permission' is distinct from 'Opted out'
      and m.phone_number_id = '1435166076339350' and m.received_at > now() - interval '15 minutes'
      and l.details->>'phone' is distinct from target.team_number
      and not exists (
        select 1 from public.command_records customer
        where customer.environment = 'Test' and customer.customer_key = l.customer_key
          and customer.details->>'contact_permission' = 'Opted out'
      );
  if task_uuid is null then return jsonb_build_object('state','not_eligible'); end if;
  insert into command_automation.whatsapp_staff_alert_attempts(task_id) values (task_uuid) on conflict do nothing;
  if not found then return jsonb_build_object('state','already_claimed'); end if;
  return jsonb_build_object('state','claimed','agent_id',target.agent_id,'agent_phone_number_id',
    target.outbound_phone_id,'to_number',target.team_number,'lead_reference',lead_reference);
end;
$function$
