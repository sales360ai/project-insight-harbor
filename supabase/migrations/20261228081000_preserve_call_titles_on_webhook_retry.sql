create or replace function public.command_store_live_call_transcript(_id uuid, _transcript text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.command_records r
  where r.id = _id and r.module = 'calls' and not r.is_demo
    and r.source = 'ElevenLabs' and r.status = 'Recorded'
    and r.details->>'direction' = 'Inbound'
    and r.details->>'voice_agent_role' = 'Customer Support'
    and r.details->>'provider_event_type' = 'post_call_transcription'
  for update;
  if not found then return false; end if;

  update public.command_records
  set title = 'Meera — Customer Support inbound call'
  where id = _id and title = 'Meera — Customer Support Test call';

  if _transcript is not null then
    insert into command_automation.live_call_transcripts(call_id, transcript)
    values (_id, _transcript) on conflict(call_id) do update
    set transcript = excluded.transcript
    where live_call_transcripts.transcript is distinct from excluded.transcript;
  end if;
  return true;
end;
$$;
