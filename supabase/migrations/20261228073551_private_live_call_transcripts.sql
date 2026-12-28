create table command_automation.live_call_transcripts (
  call_id uuid primary key references public.command_records(id) on delete cascade,
  transcript text not null check (char_length(transcript) between 1 and 120000)
);

alter table command_automation.live_call_transcripts enable row level security;
revoke all on command_automation.live_call_transcripts from public, anon, authenticated;
grant select, insert, update on command_automation.live_call_transcripts to service_role;

create function public.command_store_live_call_transcript(_id uuid, _transcript text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (
    select 1 from public.command_records r where r.id = _id and r.module = 'calls'
      and not r.is_demo and r.source = 'ElevenLabs' and r.status = 'Recorded'
      and r.details->>'direction' = 'Inbound'
      and r.details->>'voice_agent_role' = 'Customer Support'
      and r.details->>'provider_event_type' = 'post_call_transcription'
  ) then return false; end if;
  insert into command_automation.live_call_transcripts(call_id, transcript)
  values (_id, _transcript) on conflict(call_id) do update
  set transcript = excluded.transcript;
  return true;
end;
$$;

create function public.command_read_live_call_transcript(_id uuid)
returns text language sql stable security invoker set search_path = '' as $$
  select transcript from command_automation.live_call_transcripts where call_id = _id;
$$;

revoke all on function public.command_store_live_call_transcript(uuid,text),
  public.command_read_live_call_transcript(uuid) from public, anon, authenticated;
grant execute on function public.command_store_live_call_transcript(uuid,text),
  public.command_read_live_call_transcript(uuid) to service_role;
