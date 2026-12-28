create or replace function public.command_store_live_call_transcript(_id uuid, _transcript text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.command_records r
  set title = 'Meera — Customer Support inbound call'
  where r.id = _id and r.module = 'calls' and not r.is_demo
    and r.source = 'ElevenLabs' and r.status = 'Recorded'
    and r.details->>'direction' = 'Inbound'
    and r.details->>'voice_agent_role' = 'Customer Support'
    and r.details->>'provider_event_type' = 'post_call_transcription'
    and r.title in ('Meera — Customer Support Test call', 'Meera — Customer Support inbound call');
  if not found then return false; end if;

  if _transcript is not null then
    insert into command_automation.live_call_transcripts(call_id, transcript)
    values (_id, _transcript) on conflict(call_id) do update
    set transcript = excluded.transcript;
  end if;
  return true;
end;
$$;

-- This call was verified against the production number and its private audio object.
select public.command_store_live_call_transcript(r.id, null)
from public.command_records r
where r.reference = 'EL-T-4a11d0eacd18b2a89dd69b9a5d273db7293466cb2b80595ed7c4aef239b6c59f';
