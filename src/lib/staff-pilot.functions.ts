import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Sends the single allowlisted pilot address its own sign-in link. The answer is the same for
// every address, so this cannot be used to find out who is enrolled.
export const pilotSignInLink = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ email: z.string().trim().email().max(254), origin: z.string().url() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { getRequest } = await import("@tanstack/react-start/server");
    if (new URL(getRequest().url).origin !== new URL(data.origin).origin) return { ok: true };
    const { pilotAllowed } = await import("./staff-voice.server");
    const email = data.email.toLowerCase();
    if (!(await pilotAllowed(email))) return { ok: true };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const redirectTo = new URL(data.origin).origin + "/staff-voice-pilot";
    const invite = await supabaseAdmin.auth.admin.inviteUserByEmail(email, { redirectTo });
    if (invite.error) {
      const again = await supabaseAdmin.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
      });
      if (again.error) console.error("[staff-pilot] sign-in link not sent");
    }
    return { ok: true };
  });

export const approvePilotVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ pairing: z.string().regex(/^\d{8}$/) }).parse(d))
  .handler(async ({ context, data }) => {
    const { approvePilot } = await import("./staff-voice.server");
    return {
      authorized: await approvePilot(context.userId, context.claims["aal"], data.pairing),
    };
  });
