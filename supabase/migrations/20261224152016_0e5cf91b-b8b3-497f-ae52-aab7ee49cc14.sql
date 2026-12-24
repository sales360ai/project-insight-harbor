create function public.command_record_elevenlabs_staff_test_event(_event jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  agent text := _event->>'agent_id';
  conversation text := _event->>'conversation_id';
  event_ref text;
  recorded jsonb;
begin
  if current_user not in ('postgres', 'service_role') then
    raise exception using errcode = '42501', message = 'Service access is required.';
  end if;
  if jsonb_typeof(_event) is distinct from 'object' or octet_length(_event::text) > 8000
    or agent is distinct from 'agent_0001mad3z25aeapvmenk9xvkv4em'
    or conversation is null or conversation !~ '^conv_[A-Za-z0-9_-]{5,120}$'
    or _event->>'event_type' is distinct from 'post_call_transcription' then
    raise exception using errcode = '22023', message = 'Invalid staff call event.';
  end if;
  event_ref := 'EL-T-' || encode(sha256(convert_to(agent || ':' || conversation, 'UTF8')), 'hex');
  perform pg_advisory_xact_lock(hashtextextended(event_ref, 0));
  -- Only audit fields and a short summary are kept: no caller number, transcript or recording.
  recorded := public.command_record_elevenlabs_test_call(jsonb_build_object(
    'agent_id', agent, 'conversation_id', conversation, 'event_type', 'post_call_transcription',
    'agent_name', 'Internal Sales Head',
    'provider_status', left(_event->>'provider_status', 40),
    'summary', left(_event->>'summary', 2000),
    'start_time', left(_event->>'start_time', 40), 'end_time', left(_event->>'end_time', 40),
    'duration', case when _event->>'duration' ~ '^[0-9]{1,6}$' then (_event->>'duration')::int end,
    'end_reason', left(_event->>'end_reason', 120),
    'direction', 'Inbound', 'recording_available', false));
  update public.command_records
  set title = 'Internal Sales Head — staff Test call',
      details = details || jsonb_build_object('voice_agent_role', 'Internal Staff', 'voice_agent_id', agent,
        'staff_only', true, 'recording_available', false)
  where id = (recorded->>'id')::uuid
    and reference = event_ref and module = 'calls' and source = 'ElevenLabs' and environment = 'Test' and not is_demo
    and details->>'voice_agent_role' is distinct from 'Internal Staff';
  return recorded;
end $$;
revoke all on function public.command_record_elevenlabs_staff_test_event(jsonb) from public, anon, authenticated;
grant execute on function public.command_record_elevenlabs_staff_test_event(jsonb) to service_role;