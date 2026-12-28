const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const maxSummaryBytes = 512 * 1024;
const maxRecordingBytes = 12 * 1024 * 1024;
const maxAudioEventBytes = Math.ceil(maxRecordingBytes / 3) * 4 + 16 * 1024;
const safeId = /^[A-Za-z0-9_-]{1,128}$/;
const supportedEvents = new Set(['post_call_transcription', 'call_initiation_failure']);
const response = (status, message) => new Response(message, {
  status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
});

async function readBounded(body, limit) {
  if (!body) throw new Error('Missing body');
  const reader = body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > limit) {
        await reader.cancel();
        throw new Error('Body too large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

async function verifySignature(header, raw, secret, now) {
  const fields = header.split(',').map(field => field.trim());
  const timestamps = fields.filter(field => /^t=\d{10}$/.test(field));
  const signatures = fields.filter(field => /^v0=[a-fA-F0-9]{64}$/.test(field));
  if (timestamps.length !== 1 || signatures.length !== 1) return false;
  const timestamp = timestamps[0].slice(2);
  if (Math.abs(now - Number(timestamp) * 1000) > 30 * 60 * 1000) return false;
  const prefix = encoder.encode(timestamp + '.');
  const signedBytes = new Uint8Array(prefix.length + raw.length);
  signedBytes.set(prefix);
  signedBytes.set(raw, prefix.length);
  const signature = Uint8Array.from(signatures[0].slice(3).match(/../g), pair => parseInt(pair, 16));
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', key, signature, signedBytes);
}

function optionalText(value, limit) {
  return typeof value === 'string' ? value.trim().slice(0, limit) || null : null;
}

function phoneDirection(value) {
  if (typeof value !== 'string' || !/^(inbound|outbound)/i.test(value)) return null;
  return value.toLowerCase().startsWith('inbound') ? 'Inbound' : 'Outbound';
}

function phoneDigits(value) {
  return typeof value === 'string' ? value.replace(/[\s()+-]/g, '').replace(/^00/, '') : '';
}

export function customerSpeechTranscript(turns) {
  if (!Array.isArray(turns)) return null;
  const utterances = [];
  let length = 0;
  for (const turn of turns) {
    if (turn?.role !== 'user' && turn?.role !== 'agent') continue;
    const spoken = optionalText(turn.message, 12000);
    if (!spoken) continue;
    const line = (turn.role === 'user' ? 'Caller' : 'Meera') + ': ' + spoken;
    if (length + line.length + 2 > 120000) break;
    utterances.push(line);
    length += line.length + 2;
  }
  return utterances.join('\n\n') || null;
}

export function callbackFollowUpSignal(turns) {
  if (!Array.isArray(turns)) return 'review';
  let requested = false;
  for (const turn of turns) {
    if (turn?.role !== 'user' || typeof turn.message !== 'string') continue;
    const speech = turn.message.toLowerCase().replace(/[’‘]/g, "'");
    if (/\b(?:do not|don't|never|no need to|stop)\s+(?:send|contact|call|message|text|e-?mail|whatsapp|follow up)\b|\b(?:remove me|unsubscribe me|no follow[- ]?up)\b/.test(speech)) {
      return 'do_not_contact';
    }
    if (/^\s*(?:(?:yes[,.]?\s+)?please\s+)?(?:send me (?:the |some )?(?:details|information|a summary|an update) (?:on|via|over) whatsapp|(?:message|text|follow up with) me on whatsapp)[.!]?\s*$/.test(speech)) {
      requested = true;
    }
  }
  return requested ? 'whatsapp_requested' : 'review';
}

function buildCallEvent(payload) {
  const data = payload.data;
  const completed = payload.type === 'post_call_transcription';
  const started = data.metadata?.start_time_unix_secs;
  const seconds = data.metadata?.call_duration_secs;
  const startTime = Number.isSafeInteger(started) && started > 0 && started < 4102444800 ? started : null;
  const duration = Number.isSafeInteger(seconds) && seconds >= 0 && seconds <= 86400 ? seconds : null;
  const direction = data.metadata?.phone_call?.direction ?? data.metadata?.body?.Direction;
  return {
    event_type: payload.type,
    agent_id: data.agent_id,
    conversation_id: data.conversation_id,
    agent_name: optionalText(data.agent_name, 200),
    summary: completed ? optionalText(data.analysis?.transcript_summary, 6000) : null,
    provider_status: completed ? optionalText(data.status, 80) : 'failed',
    start_time: startTime === null ? null : new Date(startTime * 1000).toISOString(),
    end_time: startTime === null || duration === null ? null : new Date((startTime + duration) * 1000).toISOString(),
    duration,
    direction: phoneDirection(direction),
    end_reason: optionalText(completed ? data.metadata?.termination_reason : data.failure_reason, 200),
    recording_available: completed && data.has_audio === true,
  };
}

function decodeRecording(encoded) {
  const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
  const hasTag = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
  const hasFrame = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
  if (bytes.length < 4 || bytes.length > maxRecordingBytes || (!hasTag && !hasFrame)) {
    throw new Error('Invalid MP3');
  }
  return bytes;
}

async function waitForPhoneSummary(mainPhone, agentId, conversationId) {
  // ElevenLabs can deliver audio while the parallel summary write is still committing.
  for (const delay of [0, 250, 750, 2000]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    if (await mainPhone.hasPhoneSummary(agentId, conversationId)) return true;
  }
  return false;
}

export function createElevenLabsTestHook({ enabled, secret, agentId, persist, support, now = Date.now }) {
  const supportEnabled = support && safeId.test(support.agentId ?? '') && support.agentId !== agentId
    && safeId.test(support.branchId ?? '');
  const mainPhone = support?.mainPhone;
  const callbackPhone = support?.callbackPhone;
  const mainPhoneEnabled = supportEnabled && mainPhone?.enabled === true
    && safeId.test(mainPhone.branchId ?? '') && mainPhone.branchId !== support.branchId
    && /^[1-9][0-9]{7,14}$/.test(phoneDigits(mainPhone.number));
  return async function handle(request) {
    if (request.method !== 'POST') return response(405, 'Method not allowed.');
    if (!enabled || !secret || secret.length < 16 || !safeId.test(agentId || '')) return response(503, 'ElevenLabs Test callback is not configured.');
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return response(415, 'JSON required.');
    const signature = request.headers.get('elevenlabs-signature');
    if (!signature || signature.length > 512) return response(403, 'Invalid signature.');

    let raw;
    try { raw = await readBounded(request.body, supportEnabled ? maxAudioEventBytes : maxSummaryBytes); }
    catch { return response(413, 'Webhook body rejected.'); }
    if (!await verifySignature(signature, raw, secret, now())) return response(403, 'Invalid signature.');

    let payload;
    try { payload = JSON.parse(decoder.decode(raw)); }
    catch { return response(400, 'Invalid JSON.'); }
    const data = payload?.data;
    const isSupport = supportEnabled && data?.agent_id === support.agentId;
    const isSupportTest = isSupport && data.branch_id === support.branchId;
    const isSupportMain = isSupport && mainPhoneEnabled && data.branch_id === mainPhone.branchId;
    const isSupportCallback = isSupport && mainPhoneEnabled &&
      safeId.test(callbackPhone?.branchId ?? '') && data.branch_id === callbackPhone.branchId;
    const isSupportAudio = (isSupportTest || isSupportMain || isSupportCallback) && payload.type === 'post_call_audio';
    const phoneCall = data?.metadata?.phone_call;
    const isSupportPhonePilot = support?.allowInboundPhoneTest === true && phoneCall?.direction === 'inbound';
    const isMainPhoneCall = isSupportMain && phoneDirection(phoneCall?.direction) !== null
      && phoneDigits(phoneCall.agent_number) === phoneDigits(mainPhone.number);
    const isCallbackPhoneCall = isSupportCallback && phoneCall?.direction === 'outbound'
      && phoneDigits(phoneCall.agent_number) === phoneDigits(mainPhone.number);
    const isCallbackFailure = isSupportCallback && payload.type === 'call_initiation_failure';
    const isSupportSummary = payload?.type === 'post_call_transcription'
      && ((isSupportTest && (phoneCall == null || isSupportPhonePilot)) || isMainPhoneCall || isCallbackPhoneCall);
    const isAdvisor = data?.agent_id === agentId && supportedEvents.has(payload.type);
    if (!isSupportAudio && raw.length > maxSummaryBytes) return response(413, 'Webhook body rejected.');
    if (!isSupportAudio && !isSupportSummary && !isAdvisor && !isCallbackFailure) return response(200, 'Ignored.');
    if (typeof data.conversation_id !== 'string' || !safeId.test(data.conversation_id)) return response(400, 'Invalid conversation ID.');

    if (isSupportAudio) {
      let recording;
      try { recording = decodeRecording(data.full_audio); }
      catch { return response(400, 'Invalid recording.'); }
      try {
        // Audio does not contain the phone number. Confirm the signed summary before storing it.
        if ((isSupportMain || isSupportCallback) && !await waitForPhoneSummary(mainPhone, data.agent_id, data.conversation_id)) {
          return response(503, 'Awaiting the verified phone summary.');
        }
        await support.persistAudio(data.agent_id, data.conversation_id, recording);
      }
      catch { return response(503, 'Call recording could not be saved.'); }
      return response(200, 'OK');
    }

    try {
      const event = buildCallEvent(payload);
      if (isCallbackFailure) {
        await callbackPhone.persistFailure(event.conversation_id);
      } else if (isSupportSummary) {
        const isLiveInbound = isMainPhoneCall && event.direction === 'Inbound';
        await support.persistSummary(
          event, isLiveInbound,
          isLiveInbound || isCallbackPhoneCall ? customerSpeechTranscript(data.transcript) : null,
          isCallbackPhoneCall, isCallbackPhoneCall ? callbackFollowUpSignal(data.transcript) : 'review',
        );
      } else await persist(event);
    }
    catch { return response(503, 'Call result could not be saved.'); }
    return response(200, 'OK');
  };
}
