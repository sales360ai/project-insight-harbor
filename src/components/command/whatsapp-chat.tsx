import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  getWhatsAppTemplateDelivery,
  scheduleWhatsAppFollowUp,
} from "@/lib/whatsapp-template-delivery.functions";
import { useServerFn } from "@tanstack/react-start";
import { FileText, Mic, Paperclip, Pause, Play, Send, Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { subscribeInboxChanges } from "./subscribe-inbox-changes";
import type { CommandRecord } from "@/lib/command-model";
import { listProviderTemplates } from "@/lib/message-templates.functions";
import { renderTemplate, type ProviderTemplate } from "@/lib/message-templates-model";
import { orderedWhatsAppMessages, type InboxMessage } from "@/lib/whatsapp-inbox-model";
import {
  readWhatsAppThread,
  sendWhatsAppInboxMessage,
  takeOverWhatsApp,
} from "@/lib/whatsapp-inbox.functions";

export function WhatsAppChat({
  id,
  name,
  phone,
  members,
  connected,
  canEdit,
  canSend,
  onTakeover,
}: {
  id: string;
  name: string;
  phone: string;
  members: CommandRecord[];
  connected: boolean;
  canEdit: boolean;
  canSend: boolean;
  onTakeover: () => Promise<void>;
}) {
  const read = useServerFn(readWhatsAppThread);
  const takeover = useServerFn(takeOverWhatsApp);
  const send = useServerFn(sendWhatsAppInboxMessage);
  const list = useServerFn(listProviderTemplates);
  const schedule = useServerFn(scheduleWhatsAppFollowUp);
  const readDelivery = useServerFn(getWhatsAppTemplateDelivery);
  const [followUpAt, setFollowUpAt] = useState("");
  const recent = [...new Set([id, ...members.map((record) => record.id)])].slice(0, 200);
  const delivery = useQuery({
    queryKey: ["whatsapp-follow-up-delivery", recent],
    queryFn: () => readDelivery({ data: { ids: recent } }),
    enabled: connected,
    refetchInterval: 15000,
    retry: false,
  });
  const [thread, setThread] = useState<Awaited<ReturnType<typeof read>>>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [attachment, setAttachment] = useState<{ file: File; voice: boolean } | null>(null);
  const [templates, setTemplates] = useState<ProviderTemplate[] | null>(null);
  const [template, setTemplate] = useState<ProviderTemplate | null>(null);
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [recording, setRecording] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const chat = useRef<HTMLDivElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const readRef = useRef(read);
  readRef.current = read;

  useEffect(() => {
    if (!connected) return;
    let active = true;
    let loading = false;
    let refreshPending = false;
    const refresh = async () => {
      if (!active || document.hidden) return;
      if (loading) {
        refreshPending = true;
        return;
      }
      loading = true;
      try {
        const result = await readRef.current({ data: { id } });
        if (active) {
          setThread(result);
          setError(result ? "" : "This sender could not be verified.");
        }
      } catch (cause) {
        if (active)
          setError(cause instanceof Error ? cause.message : "Could not load WhatsApp history.");
      } finally {
        loading = false;
        if (refreshPending) {
          refreshPending = false;
          void refresh();
        }
      }
    };
    void refresh();
    const unsubscribe = subscribeInboxChanges("whatsapp-thread", refresh);
    const poll = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 12000);
    return () => {
      active = false;
      unsubscribe();
      window.clearInterval(poll);
      const current = recorder.current;
      if (current?.state === "recording") {
        current.onstop = null;
        current.stop();
        current.stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [connected, id]);

  const scheduled: InboxMessage[] = (delivery.data ?? []).map((job) => ({
    id: job.id,
    direction: "Outbound",
    text: job.body,
    timestamp: job.due_at,
    delivery: job.status,
    author: "Scheduled follow-up",
  }));
  const messages = [
    ...(thread?.messages ?? orderedWhatsAppMessages(members, [])),
    ...scheduled,
  ].sort((first, second) => Date.parse(first.timestamp) - Date.parse(second.timestamp));
  const last = messages.at(-1)?.id;
  useEffect(() => {
    if (chat.current) chat.current.scrollTop = chat.current.scrollHeight;
  }, [last]);

  const paused = thread?.paused === true;
  const ready = Boolean(thread && paused && canSend && !busy && !recording);
  const windowOpen = thread?.windowOpen === true;
  const preview = template ? renderTemplate(template, variables) : null;

  async function execute(action: () => Promise<void>) {
    setBusy(true);
    setNotice("");
    try {
      await action();
    } catch (cause) {
      setNotice(
        cause instanceof Error ? cause.message : "WhatsApp could not complete this action.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function sendCurrent() {
    const form = new FormData();
    form.set("id", id);
    form.set("request", crypto.randomUUID());
    form.set("text", template ? "" : message);
    form.set("values", JSON.stringify(variables));
    if (template) form.set("template", template.id);
    if (attachment && !template) {
      form.set("file", attachment.file);
      if (attachment.voice) form.set("voice", "true");
    }
    const result = await send({ data: form });
    if (result.state === "accepted") {
      setMessage("");
      setAttachment(null);
      setTemplate(null);
      setTemplates(null);
      setVariables({});
    }
    setNotice(
      {
        accepted: "Accepted by WhatsApp.",
        rejected: "WhatsApp refused the message or attachment.",
        unconfirmed: "Delivery is unconfirmed. Check the recipient before sending again.",
        duplicate: "This send request was already recorded.",
      }[result.state],
    );
    setThread(await read({ data: { id } }));
  }

  async function scheduleCurrent() {
    if (!template?.language || !followUpAt || !preview || preview.missing.length) return;
    const time = new Date(followUpAt);
    const result = await schedule({
      data: {
        id,
        request: crypto.randomUUID(),
        name: template.name,
        language: template.language,
        due: time.toISOString(),
        values: variables,
      },
    });
    setNotice(
      result.queued
        ? "Follow-up scheduled. Its delivery status will appear in this chat."
        : "This follow-up was already scheduled.",
    );
    setFollowUpAt("");
    await delivery.refetch();
  }

  async function startRecording() {
    const type = ["audio/ogg;codecs=opus", "audio/mp4"].find(
      (candidate) =>
        typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(candidate),
    );
    if (!type)
      throw new Error(
        "This browser cannot record a WhatsApp-compatible audio file. Attach a recorded audio file.",
      );
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    try {
      const current = new MediaRecorder(stream, { mimeType: type });
      const chunks: Blob[] = [];
      current.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      current.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const voice = type.startsWith("audio/ogg");
        const file = new File(chunks, voice ? "voice-message.ogg" : "voice-message.m4a", { type });
        if (file.size) setAttachment({ file, voice });
        setRecording(false);
      };
      recorder.current = current;
      current.start();
      setRecording(true);
    } catch (cause) {
      stream.getTracks().forEach((track) => track.stop());
      throw cause;
    }
  }

  return (
    <section className="flex min-w-0 flex-col" data-channel="WhatsApp">
      <header className="chat-head flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <div className="min-w-0">
          <h2 className="break-words text-sm font-semibold">{name}</h2>
          <p className="mt-1 text-xs">{thread?.recipient || phone || "WhatsApp"}</p>
        </div>
        {connected && (
          <Button
            size="sm"
            variant="outline"
            disabled={!thread || !canEdit || busy || recording}
            onClick={() =>
              void execute(async () => {
                const result = await takeover({ data: { id, paused: !paused } });
                setThread((previous) => previous && { ...previous, paused: result.paused });
                setNotice(
                  result.paused
                    ? "You’re handling this chat. AI replies are paused."
                    : "AI replies resumed.",
                );
                await onTakeover();
              })
            }
          >
            {paused ? <Play /> : <Pause />}
            {paused ? "Resume AI" : "Take Over from AI"}
          </Button>
        )}
      </header>
      <div
        ref={chat}
        className="chat-wall h-[clamp(20rem,56vh,44rem)] space-y-3 overflow-y-auto p-4"
      >
        {!messages.length && <p className="text-sm text-muted-foreground">No messages yet.</p>}
        {messages.map((entry) => {
          const out = entry.direction === "Outbound";
          return (
            <div className={`flex ${out ? "justify-end" : "justify-start"}`} key={entry.id}>
              <article className={`chat-bubble max-w-[85%] ${out ? "out" : "in"}`}>
                {out && entry.author && (
                  <p className="mb-1 text-xs font-semibold">{entry.author}</p>
                )}
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm">{entry.text}</p>
                <p className="mt-2 text-xs text-muted-foreground">
                  <time dateTime={entry.timestamp}>
                    {new Date(entry.timestamp).toLocaleString("en-IN")}
                  </time>
                  {out && entry.delivery ? ` · ${entry.delivery}` : ""}
                </p>
              </article>
            </div>
          );
        })}
      </div>
      {connected && (
        <footer className="space-y-3 border-t p-4">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {thread && !paused && (
            <p className="text-sm text-muted-foreground">Take over from AI to reply manually.</p>
          )}
          {thread && paused && !windowOpen && (
            <p className="text-sm text-muted-foreground">
              The 24-hour reply window has closed. Choose an approved template.
            </p>
          )}
          {templates && (
            <div className="space-y-2">
              <label className="block text-sm font-medium" htmlFor="whatsapp-template">
                Approved WhatsApp template
              </label>
              <select
                id="whatsapp-template"
                className="form-input"
                value={template?.id ?? ""}
                onChange={(event) => {
                  setTemplate(templates.find((item) => item.id === event.target.value) ?? null);
                  setVariables({});
                }}
              >
                <option value="">Select a template</option>
                {templates.map((item) => (
                  <option
                    key={item.id}
                    value={item.id}
                    disabled={
                      Boolean(item.unsupported) ||
                      item.variables.some((variable) => !/^\d+$/.test(variable))
                    }
                  >
                    {item.name} ({item.language})
                    {item.unsupported ? " · unsupported components" : ""}
                  </option>
                ))}
              </select>
              {template?.variables.map((variable) => (
                <label className="block space-y-1 text-sm" key={variable}>
                  <span>Variable {variable}</span>
                  <input
                    className="form-input"
                    maxLength={1024}
                    value={variables[variable] ?? ""}
                    onChange={(event) =>
                      setVariables({ ...variables, [variable]: event.target.value })
                    }
                  />
                </label>
              ))}
              {preview && (
                <p className="whitespace-pre-wrap rounded-md bg-muted p-3 text-sm">
                  {preview.preview}
                </p>
              )}
            </div>
          )}
          {!templates && (
            <textarea
              aria-label="WhatsApp message"
              placeholder={attachment ? "Add a caption…" : "Type a message…"}
              className="form-input min-h-16"
              disabled={!ready || !windowOpen}
              maxLength={attachment ? 1024 : 4096}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
          )}
          {attachment && !templates && (
            <div className="flex items-center gap-2 text-sm">
              <span className="min-w-0 break-all">{attachment.file.name}</span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Remove attachment"
                onClick={() => setAttachment(null)}
              >
                <X />
              </Button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInput}
              type="file"
              hidden
              accept="image/jpeg,image/png,.pdf,.doc,.docx,.xlsx,.ogg,.mp3,.m4a"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) {
                  setAttachment({ file, voice: false });
                  if (file.type.startsWith("audio/")) setMessage("");
                }
                event.target.value = "";
              }}
            />
            {!templates && (
              <>
                <Button
                  size="icon"
                  variant="outline"
                  aria-label="Attach photo or document"
                  title="Attach photo or document"
                  disabled={!ready || !windowOpen}
                  onClick={() => fileInput.current?.click()}
                >
                  <Paperclip />
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  aria-label={recording ? "Stop recording" : "Record a voice message"}
                  title={recording ? "Stop recording" : "Record a voice message"}
                  disabled={!recording && (!ready || !windowOpen)}
                  onClick={() => {
                    if (recording) recorder.current?.stop();
                    else
                      void execute(async () => {
                        await startRecording();
                        setMessage("");
                      });
                  }}
                >
                  {recording ? <Square /> : <Mic />}
                </Button>
              </>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={busy || (!templates && !ready)}
              onClick={() => {
                if (templates) {
                  setTemplates(null);
                  setTemplate(null);
                  setVariables({});
                  return;
                }
                void execute(async () => {
                  const catalogue = await list({ data: { channel: "WhatsApp" } });
                  if (catalogue.error) throw new Error(catalogue.error);
                  setTemplates(catalogue.templates);
                });
              }}
            >
              <FileText />
              {templates ? "Back to message" : "Templates"}
            </Button>
            <Button
              size="sm"
              disabled={
                !ready ||
                (templates
                  ? !template || !preview || preview.missing.length > 0
                  : !windowOpen || (!message.trim() && !attachment))
              }
              onClick={() => void execute(sendCurrent)}
            >
              <Send />
              {busy ? "Please wait…" : "Send"}
            </Button>
          </div>
          {template && paused && canSend && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-sm">
                Send later
                <input
                  className="ml-2 rounded-md border bg-background p-2"
                  type="datetime-local"
                  value={followUpAt}
                  onChange={(event) => setFollowUpAt(event.target.value)}
                />
              </label>
              <Button
                size="sm"
                variant="outline"
                disabled={!ready || !followUpAt || !preview || preview.missing.length > 0}
                onClick={() => void execute(scheduleCurrent)}
              >
                Schedule follow-up
              </Button>
            </div>
          )}
          {notice && (
            <p role="status" className="text-sm">
              {notice}
            </p>
          )}
        </footer>
      )}
    </section>
  );
}
