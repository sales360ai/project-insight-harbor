import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  engagementModules,
  engagementFields,
  validateEngagement,
  eligibility,
  personalize,
  segmentCustomers,
  knowledgeSources,
  knowledgeTargets,
} from "./engagement-model";
import { detailsOf, text } from "./sales-model";
import type { Json } from "@/integrations/supabase/types";
const schema = z.object({
  id: z.string().uuid().optional(),
  module: z.enum(engagementModules),
  title: z.string().trim().min(1).max(300),
  customer_key: z.string().max(200).nullable(),
  related_record_id: z.string().uuid().nullable(),
  assigned_to: z.string().uuid().nullable(),
  status: z.string().max(60),
  details: z.record(z.unknown()),
});
export const saveEngagement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => schema.parse(v))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { data: profile, error: pe } = await supabase
      .from("staff_profiles")
      .select("*")
      .eq("id", userId)
      .single();
    if (pe || !profile?.active) throw new Error("Inactive account.");
    const { data: can } = await supabase.rpc("command_can", {
      _module: data.module,
      _action: data.id ? "edit" : "create",
    });
    if (!can) throw new Error("You do not have permission to view this record.");
    let old = null;
    if (data.id) {
      const r = await supabase.from("command_records").select("*").eq("id", data.id).single();
      if (r.error || !r.data || r.data.is_demo || r.data.module !== data.module)
        throw new Error("You do not have permission to view this record.");
      old = r.data;
    }
    if (data.assigned_to !== (old?.assigned_to ?? userId)) {
      const { data: assign } = await supabase.rpc("command_can", {
        _module: data.module,
        _action: "assign",
      });
      if (!assign) throw new Error("You do not have permission to assign this record.");
    }
    if (data.customer_key) {
      const c = await supabase
        .from("command_records")
        .select("id")
        .eq("module", "customers")
        .eq("customer_key", data.customer_key)
        .eq("is_demo", false)
        .maybeSingle();
      if (c.error || !c.data) throw new Error("You do not have permission to view this customer.");
    }
    if (data.related_record_id) {
      const l = await supabase
        .from("command_records")
        .select("*")
        .eq("id", data.related_record_id)
        .single();
      if (l.error || !l.data || l.data.is_demo || l.data.customer_key !== data.customer_key)
        throw new Error("Related record must belong to the same customer.");
    }
    const permitted = new Set([
      ...(engagementFields[data.module] ?? []).map((f) => f[0]),
      "notes",
      "decision_reason",
      "human_takeover",
      "unread",
      "sequence",
      "pause_reason",
    ]);
    const safe: Record<string, Json> = {};
    for (const [k, v] of Object.entries(data.details)) {
      if (!permitted.has(k)) continue;
      if (typeof v === "string" && v.length > 20000) throw new Error("Content is too long.");
      if (!["string", "boolean", "number"].includes(typeof v) && !Array.isArray(v))
        throw new Error("Invalid field value.");
      safe[k] = JSON.parse(JSON.stringify(v)) as Json;
    }
    const merged = { ...(old ? detailsOf(old) : {}), ...safe };
    if (data.module === "knowledge") {
      const metadata = z.object({
        source_type: z.enum(knowledgeSources).optional(),
        target_agents: z.array(z.enum(knowledgeTargets)).max(knowledgeTargets.length).optional(),
        catalogue_kind: z.enum(["Product", "Service"]).optional(),
        catalogue_price: z.number().finite().nonnegative().optional(),
      }).parse(data.details);
      Object.assign(merged, metadata);
      const previous = old ? detailsOf(old) : {};
      if (merged["source"] !== previous["source"] || merged["source_type"] !== previous["source_type"]) {
        merged["extracted_content"] = "";
        merged["processing_status"] = "Ready to extract";
      }
      if (metadata.source_type === "Website" || metadata.source_type === "Landing page") {
        const source = String(merged["source"] ?? "").trim();
        if (!z.string().url().safeParse(source).success || !/^https?:\/\//i.test(source))
          throw new Error("Enter a valid website or landing page link.");
      }
    }
    validateEngagement(
      data.module,
      data.status,
      old?.approval_state ?? "Not required",
      merged,
      old?.status,
    );
    if (old && data.status === "Approved" && old.status !== "Approved")
      throw new Error("Use the approval queue for review decisions.");
    if (!old && !["Draft", "New", "Open", "Paused", "Submitted"].includes(data.status))
      throw new Error("Create a draft or pending record first.");
    if (["Active", "Published"].includes(data.status)) {
      const { data: publish } = await supabase.rpc("command_can", {
        _module: data.module,
        _action: "approve",
      });
      if (!publish) throw new Error("Publication permission is required.");
    }
    let owner = profile.full_name;
    if (data.assigned_to) {
      const staff = await supabase
        .from("staff_profiles")
        .select("full_name")
        .eq("id", data.assigned_to)
        .single();
      if (staff.error || !staff.data) throw new Error("Assigned staff is unavailable.");
      owner = staff.data.full_name;
    }
    const patch = {
      title: data.title,
      customer_key: data.customer_key,
      related_record_id: data.related_record_id,
      assigned_to: data.assigned_to,
      owner_name: owner,
      status: data.status,
      details: JSON.parse(JSON.stringify(merged)) as NonNullable<Json>,
    };
    const result = old
      ? await supabase.from("command_records").update(patch).eq("id", old.id).select("*").single()
      : await supabase
          .from("command_records")
          .insert({
            ...patch,
            module: data.module,
            reference: `${data.module.slice(0, 3).toUpperCase()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
            team: profile.team,
            source: "Manual",
            environment: "Test",
            is_demo: false,
          })
          .select("*")
          .single();
    if (result.error || !result.data)
      throw new Error(result.error?.message ?? "Could not save record.");
    return result.data;
  });
export const requestEngagementApproval = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ context, data }) => {
    const r = await context.supabase.rpc("command_phase3_request", { _id: data.id });
    if (r.error) throw new Error(r.error.message);
    return { id: r.data };
  });
export const checkCommunication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z.object({ id: z.string().uuid(), testContacts: z.boolean().default(false) }).parse(v),
  )
  .handler(async ({ context, data }) => {
    const { data: r, error } = await context.supabase
      .from("command_records")
      .select("*")
      .eq("id", data.id)
      .single();
    if (error || !r || r.is_demo)
      throw new Error("You do not have permission to view this record.");
    if (!["inbox", "campaigns", "retention"].includes(r.module))
      throw new Error("This record is not a supported communication.");
    const { data: view } = await context.supabase.rpc("command_can", {
      _module: r.module,
      _action: "view",
    });
    const { data: can } = await context.supabase.rpc("command_can", {
      _module: r.module,
      _action: "send",
    });
    if (!can || !view) throw new Error("You do not have permission to send.");
    const { data: health } = await context.supabase
      .from("command_config")
      .select("payload")
      .eq("module", "health")
      .eq("state", "Published")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (
      health?.payload &&
      typeof health.payload === "object" &&
      !Array.isArray(health.payload) &&
      health.payload["paused"] === true
    )
      return {
        ready: false,
        error: "Future outreach paused — review before resuming.",
        outcomes: [],
      };
    const all = await context.supabase
      .from("command_records")
      .select("*")
      .eq("is_demo", false)
      .limit(1000);
    if (all.error) throw new Error(all.error.message);
    const records = all.data;
    const d = detailsOf(r);
    const channel = text(d["channel"], "Email");
    const customers = r.customer_key
      ? records.filter((c) => c.module === "customers" && c.customer_key === r.customer_key)
      : segmentCustomers(
          records,
          text(d["segment"]),
          text(d["service"], ""),
          text(d["pipeline_stage"], ""),
          text(d["customer_source"], ""),
        );
    const { data: config } = await context.supabase
      .from("command_config")
      .select("payload")
      .eq("module", "sales-rules")
      .eq("state", "Published")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const rules =
      config?.payload && typeof config.payload === "object" && !Array.isArray(config.payload)
        ? config.payload
        : {};
    const outcomes = customers.map((c) => ({
      reference: c.reference,
      ...eligibility(
        c,
        records,
        channel,
        Date.now(),
        r.module === "inbox" || text(d["purpose"]).includes("Qualified"),
        { maxContacts: Number(rules["frequency_limit"] ?? 3) },
      ),
      ...personalize(text(d["content"] ?? d["draft"], ""), {
        name: c.title,
        service: text(d["service"], ""),
        company: c.company ?? "",
      }),
    }));
    if (data.testContacts && customers.some((c) => detailsOf(c)["approved_test_contact"] !== true))
      throw new Error("Only approved test contacts may receive a test.");
    if (outcomes.some((o) => !o.eligible || o.missing.length))
      return { ready: false, error: "Eligibility or personalization needs review.", outcomes };
    if (r.approval_state !== "Approved")
      return { ready: false, error: "Obtain approval before sending.", outcomes };
    return {
      ready: false,
      error: "Integration not connected. Nothing was sent or scheduled.",
      outcomes,
    };
  });
export const knowledgeFileLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ context, data }) => {
    const { data: can } = await context.supabase.rpc("command_can", {
      _module: "knowledge",
      _action: "view",
    });
    if (!can) throw new Error("You do not have permission to view this record.");
    const r = await context.supabase
      .from("command_records")
      .select("*")
      .eq("id", data.id)
      .eq("module", "knowledge")
      .single();
    if (r.error || !r.data || r.data.is_demo)
      throw new Error("You do not have permission to view this record.");
    const path = text(detailsOf(r.data)["storage_path"], "");
    if (!path || path.split("/")[1] !== r.data.id)
      throw new Error("No valid uploaded file is available.");
    const result = await context.supabase.storage
      .from("command-knowledge")
      .createSignedUrl(path, 60);
    if (result.error) throw new Error(result.error.message);
    return { url: result.data.signedUrl };
  });
const recordingUnavailable = "This recording is not available right now.";
export const readCallTranscript = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value) => z.object({ id: z.string().uuid() }).parse(value))
  .handler(async ({ context, data }) => {
    const { supabase } = context;
    const [{ data: can }, { data: record }] = await Promise.all([
      supabase.rpc("command_can", { _module: "calls", _action: "view" }),
      supabase
        .from("command_records")
        .select("id,details,status")
        .eq("id", data.id)
        .eq("module", "calls")
        .eq("source", "ElevenLabs")
        .eq("is_demo", false)
        .maybeSingle(),
    ]);
    if (!can || !record) throw new Error("You do not have permission to view this call.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (
      name: string,
      args: { _id: string },
    ) => PromiseLike<{ data: string | null; error: unknown }>;
    const result = await rpc("command_read_live_call_transcript", { _id: record.id });
    if (result.error) throw new Error("Could not load the protected transcript.");
    if (result.data) return { transcript: result.data };
    const info = record.details;
    if (!info || typeof info !== "object" || Array.isArray(info)) return { transcript: null };
    const reference = info["provider_reference"];
    const key = process.env["ELEVENLABS_API_KEY"];
    if (
      !key ||
      record.status !== "Recorded" ||
      info["direction"] !== "Inbound" ||
      info["voice_agent_role"] !== "Customer Support" ||
      typeof reference !== "string" ||
      !/^conv_[A-Za-z0-9_-]{5,120}$/.test(reference)
    ) {
      return { transcript: null };
    }
    const response = await fetch(`https://api.elevenlabs.io/v1/convai/conversations/${reference}`, {
      headers: { "xi-api-key": key },
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("ElevenLabs could not return this protected transcript.");
    const call = await response.json();
    if (
      call?.conversation_id !== reference ||
      call?.agent_id !== "agent_6101m86x65nqfrbbgqta2dkb94hh" ||
      !Array.isArray(call.transcript)
    )
      return { transcript: null };
    const lines: string[] = [];
    let length = 0;
    for (const turn of call.transcript) {
      if ((turn?.role !== "user" && turn?.role !== "agent") || typeof turn.message !== "string")
        continue;
      const spoken = turn.message.trim().slice(0, 12000);
      if (!spoken) continue;
      const line = `${turn.role === "user" ? "Caller" : "Meera"}: ${spoken}`;
      if (length + line.length + 2 > 120000) break;
      lines.push(line);
      length += line.length + 2;
    }
    return { transcript: lines.join("\n\n") || null };
  });
export const callRecordingLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ context, data }): Promise<{ url: string | null; error: string | null }> => {
    const { data: can } = await context.supabase.rpc("command_can", {
      _module: "calls",
      _action: "view",
    });
    if (!can) return { url: null, error: "You do not have permission to play this recording." };
    const r = await context.supabase
      .from("command_records")
      .select("*")
      .eq("id", data.id)
      .eq("module", "calls")
      .maybeSingle();
    const rec = r.data;
    if (r.error || !rec) return { url: null, error: recordingUnavailable };
    const d = detailsOf(rec);
    const eligible =
      rec.module === "calls" &&
      rec.environment === "Test" &&
      rec.is_demo === false &&
      rec.source === "ElevenLabs" &&
      rec.status === "Recorded" &&
      d["provider"] === "ElevenLabs" &&
      d["provider_event_type"] === "post_call_transcription" &&
      d["recording_available"] === true &&
      /^EL-T-[a-f0-9]{64}$/.test(rec.reference ?? "");
    if (!eligible) return { url: null, error: recordingUnavailable };
    const result = await context.supabase.storage
      .from("command-test-call-recordings")
      .createSignedUrl(`${rec.reference}.mp3`, 120);
    if (result.error || !result.data?.signedUrl) return { url: null, error: recordingUnavailable };
    return { url: result.data.signedUrl, error: null };
  });
export const attachKnowledgeFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v) =>
    z
      .object({
        id: z.string().uuid(),
        path: z.string().min(1).max(500),
        mime: z.string().max(100),
        name: z.string().max(250),
      })
      .parse(v),
  )
  .handler(async ({ context, data }) => {
    const { data: can } = await context.supabase.rpc("command_can", {
      _module: "knowledge",
      _action: "edit",
    });
    if (!can || !data.path.startsWith(`${context.userId}/${data.id}/`) || data.path.includes(".."))
      throw new Error("Invalid upload.");
    const r = await context.supabase
      .from("command_records")
      .select("*")
      .eq("id", data.id)
      .eq("module", "knowledge")
      .single();
    if (r.error || !r.data || r.data.is_demo)
      throw new Error("You do not have permission to view this record.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const folder = data.path.slice(0, data.path.lastIndexOf("/"));
    const listed = await supabaseAdmin.storage.from("command-knowledge").list(folder);
    if (listed.error || !listed.data.some((f) => `${folder}/${f.name}` === data.path))
      throw new Error("Upload could not be verified.");
    const updated = await context.supabase
      .from("command_records")
      .update({
        status: "Submitted",
        details: JSON.parse(
          JSON.stringify({
            ...detailsOf(r.data),
            storage_path: data.path,
            file_type: data.mime,
            file_name: data.name,
            extracted_content: "",
            processing_status: "Ready to extract",
          }),
        ) as NonNullable<Json>,
      })
      .eq("id", r.data.id);
    if (updated.error) throw new Error(updated.error.message);
    return { ok: true };
  });

export const processKnowledgeSource = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({id: z.string().uuid()}))
  .handler(async ({context: {supabase}, data}) => {
    const {data: allowed} = await supabase.rpc("command_can", {_module: "knowledge", _action: "edit"});
    if (!allowed) throw new Error("You do not have permission to process this source.");
    const {data: record, error} = await supabase.from("command_records").select("*")
      .eq("id", data.id).eq("module", "knowledge").eq("is_demo", false).maybeSingle();
    if (error || !record) throw new Error("Knowledge source is unavailable.");
    if (!["Submitted", "Draft"].includes(record.status))
      throw new Error("Only submitted or draft sources can be processed.");
    const d = detailsOf(record);
    if (d["private_customer_data"] === true || record.customer_key)
      throw new Error("External extraction is unavailable for customer-linked or private sources.");
    const key = process.env["OPENAI_API_KEY"];
    if (!key) throw new Error("Knowledge extraction requires the server’s OpenAI connection.");
    const {extractKnowledge} = await import("./knowledge-extraction.server");
    let extracted: string;
    if (d["source_type"] === "Website" || d["source_type"] === "Landing page") {
      extracted = await extractKnowledge({url: String(d["source"] ?? "")}, key);
    } else {
      const path = d["storage_path"];
      const name = d["file_name"];
      if (typeof path !== "string" || typeof name !== "string" || path.split("/")[1] !== record.id)
        throw new Error("Attach a source file before processing.");
      const {data: file, error: downloadError} = await supabase.storage.from("command-knowledge").download(path);
      if (downloadError || !file) throw new Error("The original source file could not be opened.");
      extracted = await extractKnowledge({file, name}, key);
    }
    const {data: updated, error: updateError} = await supabase.from("command_records").update({
      details: {...d, extracted_content: extracted, processing_status: "Extracted · ready for review"} as NonNullable<Json>,
    }).eq("id", record.id).eq("updated_at", record.updated_at).select("*").maybeSingle();
    if (updateError || !updated) throw new Error("The source changed while processing. Reopen it and retry.");
    return updated;
  });
