CREATE TABLE public.whatsapp_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id text NOT NULL UNIQUE CHECK (length(delivery_id) BETWEEN 1 AND 200),
  event text NOT NULL CHECK (length(event) BETWEEN 1 AND 120),
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  outcome text,
  processing_error text,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX whatsapp_webhook_events_pending_idx ON public.whatsapp_webhook_events (next_attempt_at) WHERE processed_at IS NULL;
REVOKE ALL ON public.whatsapp_webhook_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.whatsapp_webhook_events TO service_role;
ALTER TABLE public.whatsapp_webhook_events ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.whatsapp_webhook_events IS 'Server-only delivery log for verified WhatsApp connector callbacks. No policies by design: only the service role reads or writes it.';