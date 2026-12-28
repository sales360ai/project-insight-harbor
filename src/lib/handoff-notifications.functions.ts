import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

type Assignment = { staffId: string; phone: string };
export const handoffAssignment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        staffId: z.string().uuid(),
        phone: z
          .string()
          .trim()
          .regex(/^\+[1-9]\d{7,14}$/, "Enter the number with its country code."),
      })
      .nullable()
      .parse(input),
  )
  .handler(async ({ context, data }): Promise<Assignment | null> => {
    const { data: admin } = await context.supabase.rpc("command_is_admin");
    if (!admin || context.claims["aal"] !== "aal2")
      throw new Error("Admin two-step verification is required.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (
      name: string,
      args: { _staff?: string; _phone?: string },
    ) => PromiseLike<{ data: Assignment | null; error: unknown }>;
    const result = await rpc(
      "command_whatsapp_handoff_assignment",
      data ? { _staff: data.staffId, _phone: data.phone } : {},
    );
    if (result.error) throw new Error("Could not save or load the WhatsApp handoff assignment.");
    return result.data;
  });

export const listStaffHandoffs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { data: can, error: permissionError } = await supabase.rpc("command_can", {
      _module: "tasks",
      _action: "view",
    });
    if (permissionError || !can) return [];
    const { data, error } = await supabase
      .from("command_records")
      .select("id,title,reference,owner_name,created_at")
      .eq("module", "tasks")
      .eq("source", "AI Command Centre — WhatsApp staff handoff")
      .eq("is_demo", false)
      .in("status", ["Pending", "Open", "In progress", "Overdue"])
      .in("details->>handoff_kind", ["call_now", "consultation"])
      .order("created_at", { ascending: false })
      .limit(25);
    if (error) throw new Error("Could not load WhatsApp handoffs.");
    return data;
  });
