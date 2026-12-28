CREATE TABLE public.command_nav_preferences (
  user_id uuid PRIMARY KEY DEFAULT auth.uid(),
  layout jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT command_nav_preferences_layout_object CHECK (jsonb_typeof(layout) = 'object'),
  CONSTRAINT command_nav_preferences_layout_size CHECK (pg_column_size(layout) < 300000)
);
GRANT SELECT, INSERT, UPDATE ON public.command_nav_preferences TO authenticated;
GRANT ALL ON public.command_nav_preferences TO service_role;
ALTER TABLE public.command_nav_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read own navigation layout" ON public.command_nav_preferences FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Staff create own navigation layout" ON public.command_nav_preferences FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Staff update own navigation layout" ON public.command_nav_preferences FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());