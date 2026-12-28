import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { advisorQuestion, type AdvisorAnswer } from "./sales-advisor-model";
import { isAggregateViewer } from "./reporting-viewer-model";

export const askSalesAdvisor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(advisorQuestion)
  .handler(async ({ context, data }): Promise<AdvisorAnswer> => {
    const { supabase, userId, claims } = context;
    const [profile, roles] = await Promise.all([
      supabase.from("staff_profiles").select("active").eq("id", userId).maybeSingle(),
      supabase.from("command_user_roles").select("role").eq("user_id", userId),
    ]);
    if (profile.error || roles.error || !profile.data?.active || !roles.data?.length)
      return { ok: false, error: "Sign in with an active staff account to use the Sales Advisor." };
    const admin = roles.data.some(({ role }) => role === "Super Admin");
    if (admin && claims["aal"] !== "aal2")
      return { ok: false, error: "Complete two-step verification to use the Sales Advisor." };

    // The global pause flag is server-owned. It must apply even for staff without dashboard access.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const access = await supabaseAdmin
      .from("command_ai_access")
      .select("paused")
      .eq("id", 1)
      .single();
    if (access.data?.paused)
      return {
        ok: false,
        error: "AI access is paused. Ask your Command Centre administrator to restore it.",
      };
    if (access.error || !access.data)
      return { ok: false, error: "AI access could not be checked. Try again shortly." };
    const apiKey = process.env["OPENAI_API_KEY"]?.trim();
    if (!apiKey)
      return { ok: false, error: "The Sales Advisor needs the workspace OpenAI connection." };

    const { runSalesAdvisor } = await import("./sales-advisor.server");
    return runSalesAdvisor({
      db: supabase,
      userId,
      admin,
      aggregateOnly: isAggregateViewer(roles.data, false),
      input: data,
      apiKey,
      signal: AbortSignal.any([getRequest().signal, AbortSignal.timeout(40000)]),
    });
  });
