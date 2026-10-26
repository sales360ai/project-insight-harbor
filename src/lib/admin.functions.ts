import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { configuredStages, validateImport } from "./admin-model";
import type { Database, Json } from "@/integrations/supabase/types";
export const getAdminData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [config, audit, imports] = await Promise.all([
      context.supabase.from("command_config").select("*").order("updated_at", { ascending: false }),
      context.supabase
        .from("command_audit")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500),
      context.supabase
        .from("command_imports")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
    ]);
    if (config.error) throw new Error(config.error.message);
    return { config: config.data ?? [], audit: audit.data ?? [], imports: imports.data ?? [] };
  });
export const saveConfiguration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z
      .object({
        module: z.enum(["settings", "sales-rules", "integrations", "health"]),
        title: z.string().min(1),
        payload: z.record(z.unknown()),
        reason: z.string().min(3),
      })
      .parse(v),
  )
  .handler(async ({ context, data }) => {
    const { data: can } = await context.supabase.rpc("command_can", {
      _module: data.module,
      _action: "configure",
    });
    if (!can) throw new Error("You do not have permission to view this record.");
    const { data: last } = await context.supabase
      .from("command_config")
      .select("version")
      .eq("module", data.module)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data: row, error } = await context.supabase
      .from("command_config")
      .insert({
        module: data.module,
        title: data.title,
        payload: JSON.parse(JSON.stringify(data.payload)) as Json,
        reason: data.reason,
        version: (last?.version ?? 0) + 1,
        created_by: context.userId,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row;
  });
export const configurationAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z
      .object({
        id: z.string().uuid(),
        action: z.enum(["review", "test", "approve", "publish"]),
        mapping: z.record(z.string()).default({}),
      })
      .parse(v),
  )
  .handler(async ({ context, data }) => {
    const { data: c } = await context.supabase
      .from("command_config")
      .select("*")
      .eq("id", data.id)
      .single();
    const { data: can } = await context.supabase.rpc("command_is_admin");
    if (!can || !c) throw new Error("You do not have permission to view this record.");
    if (data.action === "publish") {
      const { error } = await context.supabase.rpc("command_publish_config", {
        _id: c.id,
        _mapping: data.mapping,
      });
      if (error) throw new Error(error.message);
      return { ok: true };
    }
    let patch: Database["public"]["Tables"]["command_config"]["Update"] = {};
    if (data.action === "review") {
      if (c.state !== "Draft") throw new Error("Save draft first.");
      patch = { state: "Reviewed" };
    }
    if (data.action === "test") {
      if (c.state !== "Reviewed") throw new Error("Review proposed changes first.");
      if (c.module === "sales-rules") {
        const stages = configuredStages(c.payload);
        if (
          stages.length < 3 ||
          new Set(stages).size !== stages.length ||
          !stages.includes("Won") ||
          !stages.includes("Lost") ||
          stages.some((s) => !s.trim())
        )
          throw new Error("Stages must be unique and preserve Won / Lost outcomes.");
      }
      patch = {
        state: "Tested",
        test_results: {
          checked_at: new Date().toISOString(),
          checks: [
            "Unique stages and terminal outcomes",
            "Draft approval gate",
            "Record remapping required at publish",
          ],
          result: "Passed structural sample checks; provider behavior untested",
        },
      };
    }
    if (data.action === "approve") {
      if (c.state !== "Tested" || !c.test_results) throw new Error("Test sample cases first.");
      patch = {
        state: "Approved",
        approved_by: context.userId,
        approved_at: new Date().toISOString(),
      };
    }
    const { error } = await context.supabase.from("command_config").update(patch).eq("id", c.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
export const staffAccessAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z
      .object({
        id: z.string().uuid(),
        action: z.enum(["role", "scope", "deactivate", "revoke_invitation"]),
        value: z.string().default(""),
        reason: z.string().min(3),
        replacement: z.string().uuid().nullable().default(null),
      })
      .parse(v),
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.rpc("command_staff_change", {
      _id: data.id,
      _action: data.action,
      _value: data.value,
      _reason: data.reason,
      ...(data.replacement ? { _replacement: data.replacement } : {}),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
export const importContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z
      .object({
        file: z.string().min(1),
        source: z.string().min(1),
        rows: z
          .array(
            z.object({
              name: z.string(),
              email: z.string(),
              phone: z.string(),
              company: z.string(),
            }),
          )
          .min(1)
          .max(500),
      })
      .parse(v),
  )
  .handler(async ({ context, data }) => {
    const { data: existing, error: e } = await context.supabase
      .from("command_records")
      .select("*")
      .eq("module", "customers");
    if (e) throw new Error(e.message);
    const checks = validateImport(data.rows, existing ?? []);
    if (checks.some((r) => r.issues.length || r.duplicate))
      throw new Error("Exclude invalid or ambiguous duplicate rows before import.");
    const { data: id, error } = await context.supabase.rpc("command_import_contacts", {
      _file: data.file,
      _source: data.source,
      _rows: data.rows,
    });
    if (error) throw new Error(error.message);
    return { id };
  });
export const revenueAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z
      .object({
        recordId: z.string().uuid(),
        issue: z.string().min(1),
        action: z.enum(["Accepted", "Dismissed", "Completed", "task", "approval"]),
        reason: z.string().min(3),
      })
      .parse(v),
  )
  .handler(async ({ context, data }) => {
    const { data: can } = await context.supabase.rpc("command_can", {
      _module: "revenue",
      _action: "edit",
    });
    const { data: r } = await context.supabase
      .from("command_records")
      .select("*")
      .eq("id", data.recordId)
      .single();
    if (!can || !r || r.is_demo) throw new Error("You do not have permission to view this record.");
    const module =
      data.action === "task" ? "tasks" : data.action === "approval" ? "approvals" : "revenue";
    const { data: create } = await context.supabase.rpc("command_can", {
      _module: module,
      _action: "create",
    });
    if (!create) throw new Error("You do not have permission to view this record.");
    const { error } = await context.supabase
      .from("command_records")
      .insert({
        module,
        reference:
          (module === "tasks" ? "TSK" : module === "approvals" ? "APR" : "REV") +
          "-" +
          crypto.randomUUID().slice(0, 8),
        title: data.issue,
        customer_key: r.customer_key,
        company: r.company,
        assigned_to: r.assigned_to,
        team: r.team,
        owner_name: r.owner_name,
        related_record_id: r.id,
        environment: r.environment,
        status:
          module === "tasks"
            ? "Pending"
            : module === "approvals"
              ? "Awaiting approval"
              : data.action,
        details: {
          issue: data.issue,
          decision_reason: data.reason,
          outcome: data.action === "Completed" ? data.reason : "Not recorded",
          supporting_reference: r.reference,
          created_by: "Human",
        },
        next_action: data.reason,
        due_at: new Date(Date.now() + 86400000).toISOString(),
      });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
export const getStaffDirectory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: can } = await context.supabase.rpc("command_is_admin");
    if (!can) throw new Error("You do not have permission to view this record.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 100 });
    if (error) throw new Error(error.message);
    return data.users.map((u) => ({
      id: u.id,
      email: u.email ?? "",
      last_login: u.last_sign_in_at ?? null,
      two_factor: u.factors?.some((f) => f.status === "verified") ?? false,
    }));
  });
export const logSensitiveExport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z
      .object({
        module: z.string(),
        ids: z.array(z.string().uuid()).max(1000),
        format: z.enum(["Excel", "PDF"]),
      })
      .parse(v),
  )
  .handler(async ({ context, data }) => {
    const { data: can } = await context.supabase.rpc("command_can", {
      _module: data.module,
      _action: "export",
    });
    if (!can) throw new Error("You do not have permission to view this record.");
    if (data.ids.length) {
      const { data: rows, error } = await context.supabase
        .from("command_records")
        .select("id")
        .in("id", data.ids);
      if (error || rows?.length !== data.ids.length)
        throw new Error("You do not have permission to view this record.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("command_audit")
      .insert({
        actor_id: context.userId,
        actor_name: "Staff",
        action: "Sensitive export: " + data.format,
        module: data.module,
        reason: "Permission-scoped export",
        updated_values: { record_count: data.ids.length },
      });
    return { ok: true };
  });
