import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { areas, briefing } from "./staff-brief";
export const readBrief = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      pairing: z
        .string()
        .regex(/^\d{8}$/)
        .optional(),
      area: z.enum(areas),
      reference: z
        .string()
        .trim()
        .min(2)
        .max(100)
        .regex(/^[A-Za-z0-9_-]+$/),
    }),
  )
  .handler(async ({ context, data }) => {
    const db = context.supabase;
    const [profile, roles] = await Promise.all([
      db.from("staff_profiles").select("active").eq("id", context.userId).maybeSingle(),
      db.from("command_user_roles").select("role").eq("user_id", context.userId),
    ]);
    if (
      !profile.data?.active ||
      !roles.data?.some((r) => ["Super Admin", "Sales/Operations User"].includes(r.role)) ||
      (roles.data.some((r) => r.role === "Super Admin") && context.claims["aal"] !== "aal2")
    )
      return null;
    const rpc = db as unknown as {
      rpc: (name: string, args: object) => PromiseLike<{ data: unknown }>;
    };
    for (const m of ["calls", data.area]) {
      if ((await rpc.rpc("command_can", { _module: m, _action: "view" })).data !== true)
        return null;
    }
    const result = await db
      .from("command_records")
      .select("module,reference,environment,is_demo,status,due_at,updated_at,approval_state")
      .eq("environment", "Test")
      .eq("is_demo", false)
      .eq("module", data.area)
      .eq("reference", data.reference)
      .limit(2);
    if (result.error) throw Error("Lookup unavailable");
    const brief = briefing(result.data, data.area, data.reference);
    if (!brief) return null;
    if (!data.pairing) return { ...brief, authorized: false };
    const { approveVoice } = await import("./staff-voice.server");
    const authorized = await approveVoice(
      context.userId,
      context.claims.email,
      context.claims.aal,
      data.pairing,
      brief,
      process.env,
      undefined,
      data.area,
    );
    return { ...brief, authorized };
  });
