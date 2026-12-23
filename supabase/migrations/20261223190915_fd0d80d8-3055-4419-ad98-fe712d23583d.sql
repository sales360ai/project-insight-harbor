CREATE TABLE public.command_template_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE DEFAULT ('TPM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  environment text NOT NULL DEFAULT 'Test' CHECK (environment = 'Test'),
  channel text NOT NULL CHECK (channel IN ('WhatsApp', 'Email')),
  provider text NOT NULL CHECK (provider IN ('Meta WhatsApp', 'Brevo')),
  provider_template_id text NOT NULL CHECK (length(provider_template_id) BETWEEN 1 AND 64),
  template_name text NOT NULL CHECK (length(template_name) BETWEEN 1 AND 512),
  template_language text CHECK (template_language IS NULL OR length(template_language) <= 12),
  customer_record_id uuid NOT NULL REFERENCES public.command_records(id),
  followup_record_id uuid REFERENCES public.command_records(id),
  variables jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(variables) = 'object'),
  subject text CHECK (subject IS NULL OR length(subject) <= 500),
  preview text NOT NULL CHECK (length(preview) <= 20000),
  outcome text NOT NULL CHECK (outcome IN ('Test validated', 'Blocked')),
  block_reasons text[] NOT NULL DEFAULT '{}',
  delivery_state text NOT NULL DEFAULT 'Test activity — not sent to a customer.' CHECK (delivery_state = 'Test activity — not sent to a customer.'),
  request_key uuid NOT NULL,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (created_by, request_key),
  CHECK ((outcome = 'Blocked') = (cardinality(block_reasons) > 0))
);
CREATE INDEX command_template_messages_customer_idx ON public.command_template_messages (customer_record_id, created_at DESC);
CREATE INDEX command_template_messages_followup_idx ON public.command_template_messages (followup_record_id);

REVOKE ALL ON public.command_template_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.command_template_messages TO authenticated;
GRANT ALL ON public.command_template_messages TO service_role;

ALTER TABLE public.command_template_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "template_messages_read" ON public.command_template_messages
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.command_records r WHERE r.id = command_template_messages.customer_record_id));

CREATE POLICY "template_messages_create" ON public.command_template_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.command_can('inbox', 'send')
    AND EXISTS (
      SELECT 1 FROM public.command_records c
      WHERE c.id = command_template_messages.customer_record_id
        AND c.module = 'customers' AND NOT c.is_demo AND c.environment = 'Test'
        AND (
          command_template_messages.followup_record_id IS NULL
          OR EXISTS (
            SELECT 1 FROM public.command_records f
            WHERE f.id = command_template_messages.followup_record_id
              AND NOT f.is_demo AND f.environment = 'Test'
              AND f.module <> 'customers'
              AND f.customer_key IS NOT DISTINCT FROM c.customer_key
              AND c.customer_key IS NOT NULL
          )
        )
    )
  );

CREATE OR REPLACE FUNCTION public.command_template_message_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _actor text := coalesce((SELECT full_name FROM public.staff_profiles WHERE id = new.created_by), 'System');
  _line text := 'Template ' || new.channel || ' Test ' || CASE WHEN new.outcome = 'Blocked' THEN 'blocked' ELSE 'validated' END
    || ': ' || new.template_name || ' (' || new.reference || '). Test activity — not sent to a customer.';
BEGIN
  INSERT INTO public.command_activity (record_id, actor_id, actor_name, action, is_ai)
  VALUES (new.customer_record_id, new.created_by, _actor, _line, false);
  IF new.followup_record_id IS NOT NULL THEN
    INSERT INTO public.command_activity (record_id, actor_id, actor_name, action, is_ai)
    VALUES (new.followup_record_id, new.created_by, _actor, _line, false);
  END IF;
  RETURN new;
END;
$$;
REVOKE ALL ON FUNCTION public.command_template_message_activity() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER command_template_message_activity
  AFTER INSERT ON public.command_template_messages
  FOR EACH ROW EXECUTE FUNCTION public.command_template_message_activity();