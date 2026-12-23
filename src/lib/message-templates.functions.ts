import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  evaluateTemplateTest,
  TEST_NOT_SENT,
  type TemplateCatalogue,
} from "./message-templates-model";
import { providerCatalogue } from "./message-templates.server";

const channel = z.enum(["WhatsApp", "Email"]);
const DENIED = "You do not have permission to use message templates.";
const STORAGE =
  "Template follow-up storage is not available in Test yet. Nothing was recorded; ask an administrator to apply the template follow-up database change.";
type Result = { data: unknown; error: { code?: string; message?: string } | null };
type Loose = {
  from: (t: string) => {
    insert: (row: object) => { select: (c: string) => { single: () => PromiseLike<Result> } };
    select: (c: string) => {
      eq: (
        c: string,
        v: string,
      ) => { eq: (c: string, v: string) => { maybeSingle: () => PromiseLike<Result> } };
    };
  };
};
type Ctx = {
  supabase: {
    rpc: (
      n: "command_can",
      a: { _module: string; _action: string },
    ) => PromiseLike<{ data: boolean | null }>;
  };
};
const can = async (c: Ctx, module: string, action: string) =>
  (await c.supabase.rpc("command_can", { _module: module, _action: action })).data === true;

/** Read-only provider catalogue for signed-in staff who may view templates or message customers. Keys never leave the server. */
export const listProviderTemplates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ channel }).parse(v))
  .handler(async ({ context, data }): Promise<TemplateCatalogue & { fetchedAt: string }> => {
    const profile = await context.supabase
      .from("staff_profiles")
      .select("active")
      .eq("id", context.userId)
      .maybeSingle();
    if (!profile.data?.active) throw new Error("Inactive account.");
    if (!(await can(context, "templates", "view")) && !(await can(context, "inbox", "send")))
      throw new Error(DENIED);
    return {
      ...(await providerCatalogue(data.channel, process.env)),
      fetchedAt: new Date().toISOString(),
    };
  });

export type TemplateTestResult = {
  reference: string;
  outcome: "Test validated" | "Blocked";
  reasons: string[];
  preview: string;
  subject: string | null;
  delivery_state: string;
  sent: false;
  repeated: boolean;
};

/** Validates one provider template for one existing Test customer and records the Test result. Nothing is sent to any provider. */
export const recordTemplateTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z
      .object({
        channel,
        template_id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
        customer_id: z.string().uuid(),
        followup_id: z.string().uuid().nullable(),
        variables: z
          .record(z.string().max(60), z.string().max(2000))
          .refine((r) => Object.keys(r).length <= 40),
        confirm: z.literal(true),
        request_key: z.string().uuid(),
      })
      .parse(v),
  )
  .handler(async ({ context, data }): Promise<TemplateTestResult> => {
    const { supabase, userId } = context;
    const profile = await supabase
      .from("staff_profiles")
      .select("active")
      .eq("id", userId)
      .maybeSingle();
    if (!profile.data?.active) throw new Error("Inactive account.");
    if (!(await can(context, "inbox", "send")))
      throw new Error("You do not have permission to send.");
    const customer = (
      await supabase.from("command_records").select("*").eq("id", data.customer_id).maybeSingle()
    ).data;
    if (
      !customer ||
      customer.is_demo ||
      customer.module !== "customers" ||
      customer.environment !== "Test" ||
      !customer.customer_key
    )
      throw new Error("You do not have permission to view this customer.");
    const linked =
      (
        await supabase
          .from("command_records")
          .select("*")
          .eq("customer_key", customer.customer_key)
          .eq("is_demo", false)
          .limit(1000)
      ).data ?? [];
    if (
      data.followup_id &&
      !linked.some(
        (r) => r.id === data.followup_id && r.module !== "customers" && r.environment === "Test",
      )
    )
      throw new Error("The follow-up must belong to the same customer.");
    const catalogue = await providerCatalogue(data.channel, process.env);
    if (catalogue.error) throw new Error(catalogue.error);
    const template = catalogue.templates.find((t) => t.id === data.template_id);
    if (!template)
      throw new Error(
        data.channel === "WhatsApp"
          ? "This template is no longer approved by Meta. Refresh the list."
          : "This email template is no longer saved in Brevo. Refresh the list.",
      );
    const payload = (m: string) =>
      supabase
        .from("command_config")
        .select("payload")
        .eq("module", m)
        .eq("state", "Published")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
    const [health, rules] = await Promise.all([payload("health"), payload("sales-rules")]);
    const flag = (p: unknown, k: string) =>
      p && typeof p === "object" && !Array.isArray(p)
        ? (p as Record<string, unknown>)[k]
        : undefined;
    const values = Object.fromEntries(
      template.variables.map((k) => [k, (data.variables[k] ?? "").trim()]),
    );
    const checked = evaluateTemplateTest({
      template,
      customer,
      records: linked,
      values,
      paused: flag(health.data?.payload, "paused") === true,
      maxContacts: Number(flag(rules.data?.payload, "frequency_limit") ?? 3),
    });
    const table = (supabase as unknown as Loose).from("command_template_messages");
    const columns = "reference,outcome,block_reasons,preview,subject,delivery_state";
    const saved = await table
      .insert({
        channel: template.channel,
        provider: template.provider,
        provider_template_id: template.id,
        template_name: template.name,
        template_language: template.language,
        customer_record_id: customer.id,
        followup_record_id: data.followup_id,
        variables: values,
        subject: checked.subject?.slice(0, 500) ?? null,
        preview: checked.preview.slice(0, 20000),
        outcome: checked.outcome,
        block_reasons: checked.reasons,
        request_key: data.request_key,
        created_by: userId,
      })
      .select(columns)
      .single();
    let row = saved.data,
      repeated = false;
    if (saved.error?.code === "23505") {
      // Same confirmation submitted twice: return the result already recorded instead of a second entry.
      row = (
        await table
          .select(columns)
          .eq("created_by", userId)
          .eq("request_key", data.request_key)
          .maybeSingle()
      ).data;
      repeated = true;
    } else if (saved.error) {
      console.error("template test record", saved.error.code);
      if (["42P01", "PGRST205", "PGRST204"].includes(saved.error.code ?? ""))
        throw new Error(STORAGE);
      throw new Error(
        saved.error.code === "42501"
          ? "You do not have permission to send."
          : "Could not record the Test result. Nothing was sent.",
      );
    }
    const r = (row ?? {}) as Record<string, unknown>;
    if (typeof r["reference"] !== "string")
      throw new Error("Could not record the Test result. Nothing was sent.");
    return {
      reference: r["reference"],
      outcome: r["outcome"] === "Test validated" ? "Test validated" : "Blocked",
      reasons: Array.isArray(r["block_reasons"]) ? r["block_reasons"].map(String) : [],
      preview: String(r["preview"] ?? ""),
      subject: typeof r["subject"] === "string" ? r["subject"] : null,
      delivery_state: String(r["delivery_state"] ?? TEST_NOT_SENT),
      sent: false,
      repeated,
    };
  });
