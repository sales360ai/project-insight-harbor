import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { navigationSchema, defaultNavigation } from "./navigation-model";

export const getNavigationLayout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: profile } = await context.supabase
      .from("staff_profiles")
      .select("active")
      .eq("id", context.userId)
      .maybeSingle();
    if (!profile?.active) throw new Error("Active staff sign-in required.");
    const { data: roles } = await context.supabase
      .from("command_user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (!roles?.length) throw new Error("Staff access required.");
    if (roles.some((r) => r.role === "Super Admin") && context.claims["aal"] !== "aal2")
      throw new Error("Two-step verification required.");
    const { data, error } = await context.supabase
      .from("command_nav_preferences")
      .select("layout")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error("Personal layout storage unavailable.");
    const parsed = navigationSchema.safeParse(data?.layout);
    return parsed.success ? parsed.data : defaultNavigation;
  });
export const saveNavigationLayout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => navigationSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: profile } = await context.supabase
      .from("staff_profiles")
      .select("active")
      .eq("id", context.userId)
      .maybeSingle();
    if (!profile?.active) throw new Error("Active staff sign-in required.");
    const { data: roles } = await context.supabase
      .from("command_user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (!roles?.length) throw new Error("Staff access required.");
    if (roles.some((r) => r.role === "Super Admin") && context.claims["aal"] !== "aal2")
      throw new Error("Two-step verification required.");
    const { error } = await context.supabase
      .from("command_nav_preferences")
      .upsert({ user_id: context.userId, layout: data });
    if (error) throw new Error("Could not save your personal layout.");
    return { ok: true };
  });
