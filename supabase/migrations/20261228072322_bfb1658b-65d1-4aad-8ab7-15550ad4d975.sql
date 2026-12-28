ALTER POLICY "Staff read own navigation layout" ON public.command_nav_preferences USING (user_id = (select auth.uid()));
ALTER POLICY "Staff create own navigation layout" ON public.command_nav_preferences WITH CHECK (user_id = (select auth.uid()));
ALTER POLICY "Staff update own navigation layout" ON public.command_nav_preferences USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE FUNCTION public.command_nav_touch() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END; $$;
CREATE TRIGGER command_nav_touch BEFORE UPDATE ON public.command_nav_preferences FOR EACH ROW EXECUTE FUNCTION public.command_nav_touch();