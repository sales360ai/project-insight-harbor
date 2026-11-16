import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { generationSchema, trendInputSchema, posterInputSchema, socialStaffAllowed } from "./social-ai-model";

export const generateSocialContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator(v => generationSchema.parse(v))
  .handler(async ({ data, context }) => {
    const [profile, roles] = await Promise.all([
      context.supabase.from("staff_profiles").select("active").eq("id", context.userId).maybeSingle(),
      context.supabase.from("command_user_roles").select("role").eq("user_id", context.userId),
    ]);
    if (!socialStaffAllowed(profile.data?.active === true, roles.data?.map(r => r.role) ?? [], context.claims["aal"])) throw new Error("Active staff access and required two-step verification are needed.");
    const apiKey = process.env["OPENAI_API_KEY"];
    if (!apiKey) return { ok: false as const, error: "OpenAI is not configured. Use sample draft; your edits are preserved." };
    const { runSocialContent } = await import("./social-ai.server");
    return runSocialContent(apiKey, data.brief, data.channels, getRequest().signal);
  });
export const findSocialTrends = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator(v => trendInputSchema.parse(v))
  .handler(async ({ data, context }) => {
    const [profile, roles] = await Promise.all([
      context.supabase.from("staff_profiles").select("active").eq("id", context.userId).maybeSingle(),
      context.supabase.from("command_user_roles").select("role").eq("user_id", context.userId),
    ]);
    if (!socialStaffAllowed(profile.data?.active === true, roles.data?.map(r => r.role) ?? [], context.claims["aal"])) throw new Error("Active staff access and required two-step verification are needed.");
    const apiKey = process.env["OPENAI_API_KEY"];
    if (!apiKey) return { ok: false as const, error: "OpenAI is not configured. Live trends are unavailable." };
    const { runSocialTrends } = await import("./social-ai.server");
    return runSocialTrends(apiKey, data.services, getRequest().signal);
  });
export const generateSocialPoster = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator(v => posterInputSchema.parse(v))
  .handler(async ({ data, context }) => {
    const [profile, roles] = await Promise.all([
      context.supabase.from("staff_profiles").select("active").eq("id", context.userId).maybeSingle(),
      context.supabase.from("command_user_roles").select("role").eq("user_id", context.userId),
    ]);
    if (!socialStaffAllowed(profile.data?.active === true, roles.data?.map(r => r.role) ?? [], context.claims["aal"])) throw new Error("Active staff access and required two-step verification are needed.");
    const apiKey = process.env["OPENAI_API_KEY"];
    if (!apiKey) return { ok: false as const, error: "OpenAI is not configured. Poster generation is unavailable." };
    const { runSocialPoster } = await import("./social-ai.server");
    return runSocialPoster(apiKey, data, getRequest().signal);
  });
