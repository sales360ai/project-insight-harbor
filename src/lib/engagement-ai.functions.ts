import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { detailsOf, text } from "./sales-model";
import type { Json } from "@/integrations/supabase/types";
export const generateEngagementAi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z
      .object({
        id: z.string().uuid(),
        mode: z.enum(["draft", "mentor", "role_test", "role_review", "knowledge"]),
        question: z.string().trim().min(1).max(2000),
      })
      .parse(v),
  )
  .handler(async ({ context, data }) => {
    const { supabase } = context;
    const record = await supabase.from("command_records").select("*").eq("id", data.id).single();
    if (record.error || !record.data || record.data.is_demo)
      throw new Error(
        "Sign in and select a permitted staff record. Synthetic Test records do not run live AI.",
      );
    const r = record.data;
    const module = data.mode === "mentor" ? "calls" : r.module;
    const action =
      data.mode === "mentor" || data.mode === "knowledge" || data.mode === "role_review"
        ? "view"
        : data.mode === "role_test"
          ? "configure"
          : "edit";
    const permission = await supabase.rpc("command_can", { _module: module, _action: action });
    if (permission.error || !permission.data)
      throw new Error("You do not have permission to use AI on this record.");
    if (
      (["role_test","role_review"].includes(data.mode) && r.module !== "ai") ||
      (data.mode === "knowledge" && r.module !== "knowledge") ||
      (data.mode === "draft" &&
        !["inbox", "campaigns", "templates", "support", "retention"].includes(r.module)) ||
      (data.mode === "mentor" && r.module !== "customers")
    )
      throw new Error("Invalid AI responsibility for this record.");
    const access = await supabase.from("command_ai_access").select("*").eq("id", 1).single();
    if (access.error) throw new Error("AI readiness could not be checked.");
    if (access.data.paused)
      throw new Error(
        access.data.reason ??
          "AI access is paused. An administrator must restore access before a fresh request.",
      );
    const evidence = await supabase
      .from("command_records")
      .select("*")
      .eq("is_demo", false)
      .limit(1000);
    if (evidence.error) throw new Error(evidence.error.message);
    const roleModules: Record<string, string[]> = {
      "AI-LIVE-LEADS": ["leads"],
      "AI-LIVE-CUSTOMERS": ["customers", "leads", "tasks", "pipeline"],
      "AI-LIVE-SUPPORT": ["support", "inbox", "tasks"],
      "AI-LIVE-REVENUE": ["pipeline", "quotations", "orders"],
    };
    const reviewModules = roleModules[r.reference];
    if (data.mode === "role_review" && (r.status !== "Active" || !reviewModules))
      throw new Error("This AI role is unavailable for live review.");
    const now = Date.now();
    const approved = evidence.data.filter(
      (x) =>
        x.module === "knowledge" &&
        x.status === "Published" &&
        x.approval_state === "Approved" &&
        (!detailsOf(x)["review_date"] || Date.parse(String(detailsOf(x)["review_date"])) >= now) &&
        (!detailsOf(x)["private_customer_data"] ||
          detailsOf(x)["explicit_private_publish"] === true),
    );
    const scoped = evidence.data.filter(
      (x) => r.customer_key && x.customer_key === r.customer_key && x.module !== "knowledge",
    );
    const inputs =
      data.mode === "knowledge"
        ? approved
        : data.mode === "role_test"
          ? [r, ...approved]
          : data.mode === "role_review"
            ? [r, ...evidence.data.filter((item) => reviewModules?.includes(item.module))]
            : [
              r,
              ...scoped,
              ...approved.filter((x) => detailsOf(x)["private_customer_data"] !== true),
            ];
    if (data.mode === "knowledge" && !approved.some((x) => x.id === r.id))
      throw new Error("Only approved, published, current knowledge may answer sample questions.");
    const direct = data.mode === "role_review";
    const apiKey = direct ? process.env["OPENAI_API_KEY"] : process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("AI is not configured.");
    const { runEngagementAi } = await import("./ai/engagement-ai.server");
    const response = await runEngagementAi({
      apiKey,
      direct,
      request: getRequest(),
      question: data.question,
      context: JSON.stringify(
        inputs.map((x) => ({
          reference: x.reference,
          module: x.module,
          title: x.title,
          status: x.status,
          details: direct && x.id !== r.id
            ? { amount: x.amount, next_action: x.next_action, due_at: x.due_at,
                collected: detailsOf(x)["provider_confirmed"] === true && detailsOf(x)["verified_payment_status"] === "Paid" }
            : x.details,
        })),
      ).slice(0, 100000),
      onBlocked: async (failure) => {
        if (direct) return;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const result = await supabaseAdmin
          .from("command_ai_access")
          .update({
            paused: true,
            reason: failure.error,
            code: failure.status,
            updated_at: new Date().toISOString(),
          })
          .eq("id", 1);
        if (result.error) throw new Error("AI request blocked; pause state could not be saved.");
      },
    });
    if (!response.ok) return response;
    if (data.mode === "role_test") {
      const latest = await supabase.from("command_records").select("*").eq("id", r.id).single();
      if (
        latest.error ||
        !latest.data ||
        text(detailsOf(latest.data)["instructions"]) !== text(detailsOf(r)["instructions"])
      )
        throw new Error(
          "Instructions changed during the test. Review and test the current version.",
        );
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const updated = await supabaseAdmin
        .from("command_records")
        .update({
          details: JSON.parse(
            JSON.stringify({
              ...detailsOf(r),
              test_results: `Reviewed output available · ${new Date().toISOString()}`,
              last_test_output: response.text,
              tested_instructions: detailsOf(r)["instructions"],
            }),
          ) as NonNullable<Json>,
        })
        .eq("id", r.id);
      if (updated.error) throw new Error(updated.error.message);
    }
    return {
      ...response,
      sources: inputs
        .filter((x) => response.text.includes(x.reference))
        .map((x) => ({ reference: x.reference, title: x.title })),
    };
  });
export const restoreAiAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: admin } = await context.supabase.rpc("command_can", {
      _module: "ai",
      _action: "configure",
    });
    if (!admin) throw new Error("You do not have permission to restore AI access.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const current = await supabaseAdmin.from("command_ai_access").select("*").eq("id", 1).single();
    if (current.error) throw new Error("Cannot read AI access state.");
    if (current.data.code === 403)
      throw new Error("Provider or workspace access must be restored before restarting AI.");
    const result = await supabaseAdmin
      .from("command_ai_access")
      .update({ paused: false, reason: null, code: null, updated_at: new Date().toISOString() })
      .eq("id", 1);
    if (result.error) throw new Error(result.error.message);
    return { ok: true };
  });
