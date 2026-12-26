create or replace function public.command_record_whatsapp_customer_reply(_message_id text, _state text, _provider_id text, _reply_text text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update command_automation.whatsapp_customer_replies
  set state=_state, provider_id=_provider_id, reply_text=_reply_text
  where phone_number_id='1435166076339350' and message_id=_message_id and state='claimed'
    and ((_state='accepted' and length(_provider_id) between 10 and 496 and _provider_id ~ '^wamid[.][A-Za-z0-9_./+=-]+$'
          and length(_reply_text) between 1 and 1400)
      or (_state in ('rejected','unconfirmed') and _provider_id is null and _reply_text is null));
  return found;
end; $$;
