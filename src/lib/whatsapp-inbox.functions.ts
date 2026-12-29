import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isVerifiedWhatsApp, type InboxMessage } from "./whatsapp-inbox-model";
import { renderTemplate, whatsappBodyParameters } from "./message-templates-model";
import { whatsappCatalogue } from "./message-templates.server";

const id = z.object({ id: z.string().uuid() });
type Context = { supabase: SupabaseClient<Database>; userId: string };
type ThreadInfo = {
  recipient: string;
  paused: boolean;
  windowOpen: boolean;
  messages: InboxMessage[];
};

async function visibleConversation(
  context: Context,
  recordId: string,
  action: "view" | "edit" | "send",
) {
  const [permission, record] = await Promise.all([
    context.supabase.rpc("command_can", { _module: "inbox", _action: action }),
    context.supabase.from("command_records").select("*").eq("id", recordId).maybeSingle(),
  ]);
  if (
    permission.data !== true ||
    !record.data ||
    record.data.module !== "inbox" ||
    !isVerifiedWhatsApp(record.data) ||
    !record.data.customer_key
  ) {
    throw new Error("This WhatsApp conversation is unavailable.");
  }
  return record.data;
}

// Every private lookup receives conversation IDs already checked with the staff member's RLS.
async function privateRpc<T>(name: string, args: Record<string, Json>): Promise<T | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const rpc = supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as (
    name: string,
    args: Record<string, Json>,
  ) => PromiseLike<{ data: T | null; error: { message: string } | null }>;
  const result = await rpc(name, args);
  if (result.error) {
    const publicMessages = [
      "The recipient could not be verified.",
      "Take over from AI before sending a message.",
      "This customer has opted out of WhatsApp contact.",
      "Recorded WhatsApp permission is required for this follow-up.",
      "The reply window has closed. Use an approved WhatsApp template.",
      "Customer messaging is paused.",
    ];
    throw new Error(
      publicMessages.includes(result.error.message)
        ? result.error.message
        : "WhatsApp inbox storage is unavailable.",
    );
  }
  return result.data;
}

export const readWhatsAppThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value) => id.parse(value))
  .handler(async ({ context, data }) => {
    const record = await visibleConversation(context, data.id, "view");
    const siblings = [];
    for (let offset = 0; ; offset += 200) {
      const { data: page, error } = await context.supabase
        .from("command_records")
        .select("*")
        .eq("module", "inbox")
        .eq("customer_key", record.customer_key!)
        .eq("environment", record.environment)
        .eq("source", record.source)
        .eq("is_demo", false)
        .order("created_at")
        .order("id")
        .range(offset, offset + 199);
      if (error) throw new Error("Could not load WhatsApp history.");
      siblings.push(...page.filter(isVerifiedWhatsApp));
      if (page.length < 200) break;
    }
    const info = await privateRpc<ThreadInfo>("command_whatsapp_inbox_info", {
      _ids: [
        record.id,
        ...siblings.filter((sibling) => sibling.id !== record.id).map((row) => row.id),
      ],
    });
    return info;
  });

export const takeOverWhatsApp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value) => id.extend({ paused: z.boolean() }).parse(value))
  .handler(async ({ context, data }) => {
    await visibleConversation(context, data.id, "edit");
    const saved = await privateRpc<boolean>("command_whatsapp_inbox_takeover", {
      _id: data.id,
      _paused: data.paused,
      _staff: context.userId,
    });
    if (!saved) throw new Error("This sender could not be verified.");
    return { paused: data.paused };
  });

const mediaTypes: Record<string, "image" | "document" | "audio"> = {
  "image/jpeg": "image",
  "image/png": "image",
  "application/pdf": "document",
  "application/msword": "document",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "document",
  "audio/ogg": "audio",
  "audio/mpeg": "audio",
  "audio/mp4": "audio",
};

const sendInput = id.extend({
  request: z.string().uuid(),
  text: z.string().trim().max(4096),
  template: z.string().max(64).optional(),
  values: z.record(z.string().max(1024)),
});

function readSendInput(input: unknown) {
  if (!(input instanceof FormData)) throw new Error("Invalid message.");
  const parsed = sendInput.parse({
    id: input.get("id"),
    request: input.get("request"),
    text: input.get("text"),
    template: input.get("template") ?? undefined,
    values: JSON.parse(String(input.get("values") ?? "{}")),
  });
  const file = input.get("file");
  if (typeof file === "string") throw new Error("Invalid attachment.");
  return { ...parsed, file, voice: input.get("voice") === "true" };
}

export const sendWhatsAppInboxMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(readSendInput)
  .handler(async ({ context, data }) => {
    const record = await visibleConversation(context, data.id, "send");
    const { data: health, error: healthError } = await context.supabase
      .from("command_config")
      .select("payload")
      .eq("module", "health")
      .eq("state", "Published")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (healthError) throw new Error("Could not check the sending status.");
    if (
      health?.payload &&
      typeof health.payload === "object" &&
      "paused" in health.payload &&
      health.payload["paused"] === true
    )
      throw new Error("Customer messaging is paused.");
    const gatewayKey = process.env["LOVABLE_API_KEY"];
    const connectionKey = process.env["WHATSAPP_API_KEY"];
    if (!gatewayKey || !connectionKey) throw new Error("WhatsApp Business is disconnected.");
    const headers = {
      Authorization: `Bearer ${gatewayKey}`,
      "X-Connection-Api-Key": connectionKey,
    };
    const gateway = "https://connector-gateway.lovable.dev/whatsapp";
    const { whatsappMediaTransport } = await import("./whatsapp-media.server");
    const payload: Record<string, unknown> = { type: "text", text: { body: data.text } };
    let preview = data.text;
    let marketing = false;
    let fileType: string | undefined;
    if (data.template) {
      if (data.file) throw new Error("Send the attachment separately.");
      const catalog = await whatsappCatalogue(process.env);
      const template = catalog.templates.find((item) => item.id === data.template);
      if (!template?.sendable || template.unsupported || !template.language)
        throw new Error(
          catalog.error ?? "This template is unavailable or requires unsupported components.",
        );
      const rendered = renderTemplate(template, data.values);
      if (
        rendered.missing.length ||
        template.variables.some((name) => /[\r\n\t]| {4,}/.test(data.values[name] ?? ""))
      )
        throw new Error("Fill in every template variable without line breaks or tabs.");
      const parameters = whatsappBodyParameters(template, data.values);
      if (template.variables.some((name) => !/^\d+$/.test(name)))
        throw new Error("This template uses named parameters, which this composer cannot send.");
      Object.assign(payload, {
        type: "template",
        text: undefined,
        template: {
          name: template.name,
          language: { code: template.language },
          ...(parameters.length ? { components: [{ type: "body", parameters }] } : {}),
        },
      });
      preview = rendered.preview;
      marketing = template.category !== "UTILITY";
    } else if (data.file) {
      const mime = data.file.type.split(";")[0] ?? "";
      fileType = mediaTypes[mime];
      if (
        !fileType ||
        !data.file.size ||
        data.file.size > 5 * 1024 * 1024 ||
        (data.voice && mime !== "audio/ogg")
      )
        throw new Error("Choose a supported photo, document or audio file up to 5 MB.");
      if (data.text.length > 1024 || (fileType === "audio" && data.text))
        throw new Error("Use a caption up to 1,024 characters, or send audio without a caption.");
      preview = [data.voice ? "Voice message" : data.file.name, data.text]
        .filter(Boolean)
        .join("\n");
    } else if (!data.text) {
      throw new Error("Write a message first.");
    }
    const recipient = await privateRpc<string>("command_claim_whatsapp_staff_message", {
      _id: record.id,
      _staff: context.userId,
      _request: data.request,
      _body: preview,
      _template: Boolean(data.template),
      _marketing: marketing,
    });
    if (!recipient) return { state: "duplicate" as const };
    let state: "accepted" | "rejected" | "unconfirmed" = "unconfirmed";
    let provider: string | null = null;
    try {
      if (data.file && fileType) {
        const form = new FormData();
        form.set("messaging_product", "whatsapp");
        form.set("type", data.file.type.split(";")[0] ?? "application/octet-stream");
        form.set("file", data.file.slice(0, data.file.size, data.file.type.split(";")[0]), data.file.name);
        const transport = whatsappMediaTransport(process.env, "media");
        const upload = await fetch(transport.url, {
          method: "POST",
          headers: transport.headers,
          body: form,
          redirect: "error",
          signal: AbortSignal.timeout(15000),
        });
        const uploaded: { id?: unknown } = upload.ok ? await upload.json() : {};
        if (typeof uploaded.id !== "string" || !/^\d+$/.test(uploaded.id)) {
          state = "rejected";
          console.warn("WhatsApp media upload rejected", upload.status);
          throw new Error("Attachment upload was rejected.");
        }
        Object.assign(payload, {
          type: fileType,
          text: undefined,
          [fileType]: {
            id: uploaded.id,
            ...(data.text ? { caption: data.text } : {}),
            ...(fileType === "document" ? { filename: data.file.name } : {}),
            ...(data.voice ? { voice: true } : {}),
          },
        });
      }
      const send = data.file ? whatsappMediaTransport(process.env, "messages", true) : {
        url: `${gateway}/messages`, headers: { ...headers, "Content-Type": "application/json" },
      };
      const response = await fetch(send.url, {
        method: "POST",
        headers: send.headers,
        body: JSON.stringify({ messaging_product: "whatsapp", to: recipient.slice(1), ...payload }),
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      if (response.ok) {
        const result = await response.json();
        const messageId = result?.messages?.[0]?.id;
        if (typeof messageId === "string" && /^wamid\.[\w.+=/-]{4,490}$/.test(messageId)) {
          provider = messageId;
          state = "accepted";
        }
      } else if (response.status >= 400 && response.status < 500) {
        state = "rejected";
      }
    } catch {
      // A provider timeout can happen after acceptance. Never retry automatically.
    }
    const saved = await privateRpc<boolean>("command_finish_whatsapp_staff_message", {
      _request: data.request,
      _state: state,
      _provider: provider,
    }).catch(() => false);
    return { state: saved ? state : ("unconfirmed" as const) };
  });
