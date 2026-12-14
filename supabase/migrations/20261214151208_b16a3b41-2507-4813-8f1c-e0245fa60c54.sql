CREATE TABLE public.command_outreach_prospects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  team text,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  email text NOT NULL DEFAULT '' CHECK (length(email) <= 320 AND email = lower(email)),
  phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 20),
  company text NOT NULL DEFAULT '' CHECK (length(company) <= 200),
  segment text NOT NULL DEFAULT 'General' CHECK (length(btrim(segment)) BETWEEN 1 AND 120),
  email_permission text NOT NULL DEFAULT 'Unknown' CHECK (email_permission IN ('Unknown','Opted out')),
  whatsapp_permission text NOT NULL DEFAULT 'Unknown' CHECK (whatsapp_permission IN ('Unknown','Opted out')),
  environment text NOT NULL DEFAULT 'Test' CHECK (environment = 'Test'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (email <> '' OR phone <> '')
);

CREATE UNIQUE INDEX command_outreach_prospects_owner_email_key ON public.command_outreach_prospects (owner_id, email) WHERE email <> '';
CREATE UNIQUE INDEX command_outreach_prospects_owner_phone_key ON public.command_outreach_prospects (owner_id, phone) WHERE phone <> '';
CREATE INDEX command_outreach_prospects_email_idx ON public.command_outreach_prospects (email) WHERE email <> '';
CREATE INDEX command_outreach_prospects_phone_idx ON public.command_outreach_prospects (phone) WHERE phone <> '';
CREATE INDEX command_outreach_prospects_team_idx ON public.command_outreach_prospects (team);

-- Staff read through RLS; all writes go through the import function, so no direct write privileges.
GRANT SELECT ON public.command_outreach_prospects TO authenticated;
GRANT ALL ON public.command_outreach_prospects TO service_role;

ALTER TABLE public.command_outreach_prospects ENABLE ROW LEVEL SECURITY;

CREATE POLICY command_outreach_prospects_read ON public.command_outreach_prospects
  FOR SELECT TO authenticated
  USING ((SELECT public.command_can('campaigns','view')) AND public.command_scope(owner_id, team));
CREATE POLICY command_outreach_prospects_create ON public.command_outreach_prospects
  FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND (SELECT public.command_can('campaigns','create'))
    AND team IS NOT DISTINCT FROM (SELECT s.team FROM public.staff_profiles s WHERE s.id = (SELECT auth.uid()) AND s.active)
  );
CREATE POLICY command_outreach_prospects_edit ON public.command_outreach_prospects
  FOR UPDATE TO authenticated
  USING ((SELECT public.command_can('campaigns','create')) AND public.command_scope(owner_id, team))
  WITH CHECK ((SELECT public.command_can('campaigns','create')) AND public.command_scope(owner_id, team));

CREATE OR REPLACE FUNCTION public.command_outreach_prospect_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
begin
  if new.id is distinct from old.id or new.owner_id is distinct from old.owner_id or new.team is distinct from old.team
     or new.email is distinct from old.email or new.phone is distinct from old.phone
     or new.environment is distinct from old.environment or new.created_at is distinct from old.created_at then
    raise exception 'prospect identity, team and ownership cannot be changed' using errcode = '42501';
  end if;
  if old.email_permission = 'Opted out' then new.email_permission := 'Opted out'; end if;
  if old.whatsapp_permission = 'Opted out' then new.whatsapp_permission := 'Opted out'; end if;
  new.updated_at := now();
  return new;
end $$;

CREATE TRIGGER command_outreach_prospect_guard BEFORE UPDATE ON public.command_outreach_prospects
  FOR EACH ROW EXECUTE FUNCTION public.command_outreach_prospect_guard();

-- Runs with definer rights so staff need no direct write privilege; every check below uses the caller's own identity and scope.
CREATE OR REPLACE FUNCTION public.command_import_outreach_prospects_test(_rows jsonb, _default_segment text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
declare
  v_uid uuid := auth.uid();
  r jsonb; v_name text; v_email text; v_phone text; v_company text; v_segment text;
  v_eout boolean; v_wout boolean; v_team text; v_active boolean;
  v_has_email boolean; v_has_phone boolean; v_n int; v_changed int; v_new int;
  added int := 0; updated int := 0; unchanged int := 0; skipped int := 0;
begin
  if v_uid is null or not public.command_can('campaigns','create') then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  select s.team, s.active into v_team, v_active from public.staff_profiles s where s.id = v_uid;
  if v_active is not true then raise exception 'not permitted' using errcode = '42501'; end if;
  if _rows is null or jsonb_typeof(_rows) <> 'array' or jsonb_array_length(_rows) > 5000 then
    raise exception 'invalid rows' using errcode = '22023';
  end if;
  for r in select value from jsonb_array_elements(_rows) loop
    v_name := left(btrim(coalesce(r->>'name','')), 200);
    v_email := lower(btrim(coalesce(r->>'email','')));
    v_phone := regexp_replace(coalesce(r->>'phone',''), '[ ().-]', '', 'g');
    if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(v_email) > 254 then v_email := ''; end if;
    if v_phone !~ '^\+[1-9][0-9]{7,14}$' then v_phone := ''; end if;
    if v_name = '' or (v_email = '' and v_phone = '') then skipped := skipped + 1; continue; end if;
    v_company := left(btrim(coalesce(r->>'company','')), 200);
    v_segment := left(coalesce(nullif(btrim(coalesce(r->>'segment','')), ''), nullif(btrim(coalesce(_default_segment,'')), ''), 'General'), 120);
    v_eout := coalesce(r->>'email_opt_out','') = 'true';
    v_wout := coalesce(r->>'whatsapp_opt_out','') = 'true';
    -- Only prospects inside the caller's own scope are ever matched or changed.
    v_has_email := v_email <> '' and exists (select 1 from public.command_outreach_prospects p where p.email = v_email and public.command_scope(p.owner_id, p.team));
    v_has_phone := v_phone <> '' and exists (select 1 from public.command_outreach_prospects p where p.phone = v_phone and public.command_scope(p.owner_id, p.team));
    v_changed := 0; v_new := 0;
    if not v_has_email and not v_has_phone then
      insert into public.command_outreach_prospects (owner_id, team, name, email, phone, company, segment, email_permission, whatsapp_permission)
      values (v_uid, v_team, v_name, v_email, v_phone, v_company, v_segment,
              case when v_eout and v_email <> '' then 'Opted out' else 'Unknown' end,
              case when v_wout and v_phone <> '' then 'Opted out' else 'Unknown' end)
      on conflict do nothing;
      get diagnostics v_new = row_count;
      if v_new > 0 then added := added + 1; else unchanged := unchanged + 1; end if;
      continue;
    end if;
    -- Each channel's opt-out is applied only to the prospects holding that channel's destination.
    if v_has_email and v_eout then
      update public.command_outreach_prospects p set email_permission = 'Opted out'
        where p.email = v_email and p.email_permission <> 'Opted out' and public.command_scope(p.owner_id, p.team);
      get diagnostics v_n = row_count; v_changed := v_changed + v_n;
    end if;
    if v_has_phone and v_wout then
      update public.command_outreach_prospects p set whatsapp_permission = 'Opted out'
        where p.phone = v_phone and p.whatsapp_permission <> 'Opted out' and public.command_scope(p.owner_id, p.team);
      get diagnostics v_n = row_count; v_changed := v_changed + v_n;
    end if;
    -- An opt-out for a destination no prospect holds yet is kept as its own entry so it is never lost.
    if v_eout and v_email <> '' and not v_has_email then
      insert into public.command_outreach_prospects (owner_id, team, name, email, company, segment, email_permission)
      values (v_uid, v_team, v_name, v_email, v_company, v_segment, 'Opted out') on conflict do nothing;
      get diagnostics v_n = row_count; v_changed := v_changed + v_n;
    end if;
    if v_wout and v_phone <> '' and not v_has_phone then
      insert into public.command_outreach_prospects (owner_id, team, name, phone, company, segment, whatsapp_permission)
      values (v_uid, v_team, v_name, v_phone, v_company, v_segment, 'Opted out') on conflict do nothing;
      get diagnostics v_n = row_count; v_changed := v_changed + v_n;
    end if;
    if v_changed > 0 then updated := updated + 1; else unchanged := unchanged + 1; end if;
  end loop;
  return jsonb_build_object('added', added, 'opted_out_updated', updated, 'unchanged', unchanged, 'skipped', skipped, 'environment', 'Test', 'outbound_sent', false);
end $$;

REVOKE ALL ON FUNCTION public.command_import_outreach_prospects_test(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.command_import_outreach_prospects_test(jsonb, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.command_outreach_prospect_guard() FROM PUBLIC, anon, authenticated;