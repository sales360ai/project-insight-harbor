import { createElevenLabsTestHook } from './elevenlabs-handler.mjs';

const baseUrl = Deno.env.get('SUPABASE_URL');
let serverKey = '';
try { serverKey = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default || ''; }
catch { /* Fall back to the legacy server key. */ }
if (!serverKey) serverKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

function serviceHeaders(contentType: string) {
  const headers = new Headers({ apikey: serverKey, 'content-type': contentType });
  if (serverKey.split('.').length === 3) headers.set('authorization', `Bearer ${serverKey}`);
  return headers;
}

async function recordCall(rpc: string, event: unknown, requireCallId = true) {
  const result = await fetch(`${baseUrl}/rest/v1/rpc/${rpc}`, {
    method: 'POST', headers: serviceHeaders('application/json'),
    body: JSON.stringify({ _event: event }), signal: AbortSignal.timeout(10000),
  });
  if (!result.ok) throw new Error('Call result not accepted');
  const saved = await result.json();
  if (saved?.environment !== 'Test' || (requireCallId && typeof saved.id !== 'string')) {
    throw new Error('Call result not confirmed');
  }
  return saved;
}

async function supportCallReference(agentId: string, conversationId: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${agentId}:${conversationId}`));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return `EL-T-${hash}`;
}

async function hasSupportPhoneSummary(agentId: string, conversationId: string) {
  const reference = await supportCallReference(agentId, conversationId);
  const query = new URLSearchParams({
    select: 'id', reference: `eq.${reference}`, module: 'eq.calls', environment: 'eq.Test',
    source: 'eq.ElevenLabs', is_demo: 'eq.false', 'details->>voice_agent_role': 'eq.Customer Support',
    'details->>provider_event_type': 'eq.post_call_transcription', 'details->>direction': 'in.(Inbound,Outbound)',
    limit: '1',
  });
  const result = await fetch(`${baseUrl}/rest/v1/command_records?${query}`, {
    headers: serviceHeaders('application/json'), signal: AbortSignal.timeout(10000),
  });
  if (!result.ok) throw new Error('Call summary could not be checked');
  const matches = await result.json();
  return Array.isArray(matches) && matches.length === 1 && typeof matches[0].id === 'string';
}

async function saveSupportRecording(agentId: string, conversationId: string, audio: Uint8Array<ArrayBuffer>) {
  const reference = await supportCallReference(agentId, conversationId);
  const headers = serviceHeaders('audio/mpeg');
  headers.set('x-upsert', 'false');
  const result = await fetch(`${baseUrl}/storage/v1/object/command-test-call-recordings/${reference}.mp3`, {
    method: 'POST', headers, body: audio, signal: AbortSignal.timeout(25000),
  });
  if (!result.ok && result.status !== 409) {
    const failure = await result.json().catch(() => null);
    if (failure?.error !== 'Duplicate' && String(failure?.statusCode) !== '409') {
      throw new Error('Call recording not accepted');
    }
  }
  if (!result.bodyUsed) await result.body?.cancel();
  await recordCall('command_record_elevenlabs_support_test_event', {
    agent_id: agentId, conversation_id: conversationId, event_type: 'post_call_audio',
  }, false);
}

Deno.serve(createElevenLabsTestHook({
  enabled: Deno.env.get('COMMERCE_ELEVENLABS_TEST_ENABLED') === 'true' && !!baseUrl && !!serverKey,
  secret: Deno.env.get('COMMERCE_ELEVENLABS_WEBHOOK_SECRET'),
  agentId: Deno.env.get('COMMERCE_ELEVENLABS_TEST_AGENT_ID'),
  persist: (event: unknown) => recordCall('command_record_elevenlabs_test_call', event),
  support: {
    // Pin Meera to the zero-traffic Command Centre Test branch.
    agentId: 'agent_6101m86x65nqfrbbgqta2dkb94hh',
    branchId: 'agtbrch_3601m9cw1myzfmss33t553vp3t6f',
    // Enable only when a restricted inbound pilot number routes to this Test branch.
    allowInboundPhoneTest: Deno.env.get('COMMERCE_ELEVENLABS_TEST_SUPPORT_INBOUND') === 'true',
    mainPhone: {
      enabled: Deno.env.get('COMMERCE_ELEVENLABS_SUPPORT_MAIN_PHONE_ENABLED') === 'true',
      branchId: 'agtbrch_8001m86x66kae1srhx1h9ahp1a5a',
      number: '+918064276425',
      hasPhoneSummary: hasSupportPhoneSummary,
    },
    callbackPhone: {
      branchId: 'agtbrch_3601mayncwjxevz92m274smhkmrm',
      persistFailure: async (conversation: string) => {
        const result = await fetch(`${baseUrl}/rest/v1/rpc/command_fail_whatsapp_meera_callback`, {
          method: 'POST', headers: serviceHeaders('application/json'),
          body: JSON.stringify({ _conversation: conversation }), signal: AbortSignal.timeout(10000),
        });
        if (!result.ok || await result.json() !== true)
          throw new Error('Awaiting the matched outbound callback');
      },
    },
    persistSummary: async (
      event: { direction?: string; conversation_id: string },
      isLiveInbound: boolean,
      transcript: string | null,
      isCallback: boolean,
      followUpSignal: string,
    ) => {
      const saved = await recordCall('command_record_elevenlabs_support_test_event', event);
      if (isCallback) {
        const completion = await fetch(`${baseUrl}/rest/v1/rpc/command_record_whatsapp_callback_outcome`, {
          method: 'POST', headers: serviceHeaders('application/json'),
          body: JSON.stringify({
            _call: saved.id, _conversation: event.conversation_id,
            _transcript: transcript, _follow_up_signal: followUpSignal,
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (!completion.ok || await completion.json() !== true)
          throw new Error('Callback outcome could not be matched');
      }
      if (!isLiveInbound) return;
      const result = await fetch(`${baseUrl}/rest/v1/rpc/command_store_live_call_transcript`, {
        method: 'POST', headers: serviceHeaders('application/json'),
        body: JSON.stringify({ _id: saved.id, _transcript: transcript }),
        signal: AbortSignal.timeout(10000),
      });
      if (!result.ok || await result.json() !== true) throw new Error('Transcript could not be saved');
    },
    persistAudio: saveSupportRecording,
  },
}));
