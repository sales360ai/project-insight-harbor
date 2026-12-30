import { useEffect, useState } from "react";
import {
  MessageSquare,
  Mail,
  Phone,
  Search,
  Send,
  Sparkles,
  ShieldCheck,
  UserRound,
  Pause,
  Play,
  StickyNote,
  Plus,
  ArrowUpRight,
  Inbox,
  MessageCircle,
  Globe,
  MessageSquareText,
  Facebook,
  Instagram,
  Linkedin,
  type LucideIcon,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { type CommandRecord } from "@/lib/command-model";
import { detailsOf, text } from "@/lib/sales-model";
import {
  saveEngagement,
  requestEngagementApproval,
  checkCommunication,
} from "@/lib/engagement.functions";
import { type EngagementSeed } from "./engagement-form";
import { type SalesFormSeed } from "./sales-form";
import { useWorkspace } from "./workspace";
import { toast } from "sonner";
import { useEngagementAi } from "./use-engagement-ai";
import { VirtualList } from "./admin-common";
import { useDebounced } from "./use-debounced";
import {
  inboxTakenOver,
  isVerifiedWhatsApp,
  isWhatsApp,
  visibleInboxRecord,
  whatsappThreads,
} from "@/lib/whatsapp-inbox-model";
import { WhatsAppChat } from "./whatsapp-chat";
const inboxChannels = [
  "WhatsApp",
  "Email",
  "Website chat",
  "SMS replies",
  "Facebook",
  "Instagram",
  "LinkedIn",
];
const channelIcons: Record<string, LucideIcon> = {
  "All channels": Inbox,
  WhatsApp: MessageCircle,
  Email: Mail,
  "Website chat": Globe,
  "SMS replies": MessageSquareText,
  Facebook,
  Instagram,
  LinkedIn: Linkedin,
};
export function EngagementInbox({
  records,
  test,
  q = "",
  onForm,
  onSales,
  onRefresh,
}: {
  records: CommandRecord[];
  test: boolean;
  q?: string;
  onForm: (s: EngagementSeed) => void;
  onSales: (s: SalesFormSeed) => void;
  onRefresh: () => Promise<void>;
}) {
  const { workspace } = useWorkspace();
  const can = (a: string) =>
    test || workspace?.permissions.some((p) => p.module === "inbox" && p.actions.includes(a));
  const inbox = records.filter(
    (r) => visibleInboxRecord(r, test) && inboxChannels.includes(text(detailsOf(r)["channel"])),
  );
  const threads = whatsappThreads(inbox, records);
  const all = threads.map((thread) => thread.head);
  const initialConversation = inbox.find((r) => r.reference === q) ?? all[0];
  const [selected, setSelected] = useState(initialConversation?.id ?? "");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search);
  const [channel, setChannel] = useState("All channels");
  const [filter, setFilter] = useState("All");
  const [draft, setDraft] = useState(
    text(initialConversation ? detailsOf(initialConversation)["draft"] : "", ""),
  );
  const ai = useEngagementAi(test);
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const save = useServerFn(saveEngagement);
  const request = useServerFn(requestEngagementApproval);
  const check = useServerFn(checkCommunication);
  const inChannel = (row: CommandRecord) =>
    channel === "All channels" || detailsOf(row)["channel"] === channel;
  const selectedThread =
    threads.find(
      (thread) => inChannel(thread.head) && thread.members.some((row) => row.id === selected),
    ) ??
    threads.find(
      (thread) => inChannel(thread.head) && q && thread.members.some((row) => row.reference === q),
    ) ??
    threads.find((thread) => inChannel(thread.head));
  const conversation = selectedThread?.head;
  const chatAnchor = selectedThread?.members.find((row) => row.id === selected) ?? conversation;
  const anchorId = chatAnchor?.id;
  useEffect(() => {
    if (anchorId && anchorId !== selected) setSelected(anchorId);
  }, [anchorId, selected]);
  const whatsapp = conversation ? isWhatsApp(conversation) : channel === "WhatsApp";
  const d = conversation ? detailsOf(conversation) : {};
  const ChannelIcon = channelIcons[text(d["channel"])] ?? Inbox;
  const customer = records.find(
    (r) => r.module === "customers" && r.customer_key === conversation?.customer_key,
  );
  const rows = threads.filter((thread) => {
    const r = thread.head;
    const x = detailsOf(r);
    const has = (field: string) => thread.members.some((row) => detailsOf(row)[field] === true);
    return (
      [
        thread.name,
        thread.phone,
        r.title,
        r.company,
        ...thread.members.map((row) => detailsOf(row)["latest_message"]),
      ]
        .join(" ")
        .toLowerCase()
        .includes(debouncedSearch.toLowerCase()) &&
      (channel === "All channels" || x["channel"] === channel) &&
      (filter === "All" ||
        (filter === "Unread" && has("unread")) ||
        (filter === "Needs attention" && has("human_attention")) ||
        (filter === "Human" && thread.members.some(inboxTakenOver)))
    );
  });
  const mutate = async (patch: Record<string, unknown>) => {
    if (!conversation) return;
    if (test) {
      setNotice("Test records are read-only. Sign in to save notes or switch automation.");
      return false;
    }
    setBusy(true);
    try {
      await save({
        data: {
          id: conversation.id,
          module: "inbox",
          title: conversation.title,
          customer_key: conversation.customer_key,
          related_record_id: conversation.related_record_id,
          assigned_to: conversation.assigned_to,
          status: conversation.status,
          details: patch,
        },
      });
      await onRefresh();
      setNotice("Record updated — nothing sent.");
      return true;
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not update conversation.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = async (approval = false) => {
    if (!conversation) return;
    if (test) {
      setNotice("Test activity — not sent to a customer.");
      return;
    }
    if (draft !== text(d["draft"], "")) {
      setNotice("Save the edited draft before requesting approval or sending.");
      return;
    }
    setBusy(true);
    try {
      if (approval) {
        await request({ data: { id: conversation.id } });
        await onRefresh();
        setNotice("Approval requested — not yet sent.");
      } else {
        const result = await check({ data: { id: conversation.id, testContacts: false } });
        setNotice(result.error);
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Unable to proceed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div role="tablist" aria-label="Inbox channel" className="mb-4 flex flex-wrap gap-2">
        {["All channels", ...inboxChannels].map((c) => {
          const count =
            c === "All channels"
              ? all.length
              : all.filter((r) => detailsOf(r)["channel"] === c).length;
          const Icon = channelIcons[c] ?? Inbox;
          return (
            <button
              type="button"
              key={c}
              role="tab"
              aria-selected={channel === c}
              data-channel={c}
              className="channel-tab"
              onClick={() => {
                setChannel(c);
                const first = all.find(
                  (r) => c === "All channels" || detailsOf(r)["channel"] === c,
                );
                if (first && (c === "All channels" ? !conversation : true)) {
                  setSelected(first.id);
                  setDraft(text(detailsOf(first)["draft"], ""));
                  setNotice("");
                }
              }}
            >
              <Icon size={16} />
              {c === "All channels" ? "All" : c} <span className="count">{count}</span>
            </button>
          );
        })}
      </div>
      <div
        className={`grid min-h-[680px] overflow-hidden rounded-md border lg:grid-cols-[280px_minmax(0,1fr)] ${whatsapp ? "" : "xl:grid-cols-[280px_minmax(0,1fr)_230px]"}`}
      >
        <aside className="border-b bg-muted/40 lg:border-r lg:border-b-0">
          <div className="space-y-3 border-b p-4">
            <label className="flex items-center gap-2">
              <Search size={14} />
              <input
                aria-label="Search conversations"
                className="min-w-0 flex-1 bg-transparent text-xs outline-none"
                placeholder="Search conversations…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <div className="flex flex-wrap gap-1">
              {["All", "Unread", "Needs attention", "Human"].map((f) => (
                <Button
                  key={f}
                  size="sm"
                  variant={filter === f ? "secondary" : "ghost"}
                  className="h-7 px-2 text-xs"
                  onClick={() => setFilter(f)}
                >
                  {f}
                </Button>
              ))}
            </div>
          </div>
          <div className="max-h-96 overflow-y-auto lg:max-h-[720px]">
            <VirtualList
              items={rows}
              estimate={160}
              render={(thread) => {
                const r = thread.head;
                const x = detailsOf(r);
                return (
                  <Button
                    key={r.id}
                    variant="ghost"
                    className={`h-auto w-full justify-start rounded-none border-b px-4 py-5 text-left ${selectedThread === thread ? "bg-accent" : ""}`}
                    onClick={() => {
                      setSelected(r.id);
                      setDraft(text(x["draft"], ""));
                      setNotice("");
                    }}
                  >
                    <div className="min-w-0 w-full">
                      <div className="mb-2 flex items-center gap-2">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs text-primary">
                          {thread.name
                            .split(" ")
                            .map((w) => w[0])
                            .slice(0, 2)
                            .join("")}
                        </span>
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold">
                            {thread.name}
                          </span>
                          {isWhatsApp(r) && thread.phone && (
                            <span className="block truncate text-xs text-muted-foreground">
                              {thread.phone}
                            </span>
                          )}
                        </div>
                        {thread.members.some((row) => detailsOf(row)["unread"] === true) && (
                          <span className="ml-auto size-2 rounded-full bg-primary" />
                        )}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {text(x["latest_message"], "Delivery status unavailable.")}
                      </p>
                      <div className="mt-3 flex justify-between gap-2 text-xs text-muted-foreground">
                        <span
                          className="flex items-center gap-1.5"
                          data-channel={text(x["channel"])}
                        >
                          <span className="channel-dot" />
                          {text(x["channel"])}
                        </span>
                        <time>
                          {new Date(text(x["last_activity"], r.updated_at)).toLocaleTimeString(
                            "en-IN",
                            { hour: "2-digit", minute: "2-digit" },
                          )}
                        </time>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        <span className="status-badge">{r.status}</span>
                        {x["human_attention"] === true && (
                          <span className="status-badge ai">Needs human</span>
                        )}
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">{r.owner_name}</p>
                    </div>
                  </Button>
                );
              }}
            />
            {!rows.length && (
              <p className="p-8 text-xs text-muted-foreground">No enquiries match these filters.</p>
            )}
          </div>
        </aside>
        {whatsapp &&
        chatAnchor &&
        selectedThread &&
        (channel === "All channels" || text(d["channel"]) === channel) ? (
          <WhatsAppChat
            key={chatAnchor.id}
            id={chatAnchor.id}
            name={selectedThread.name}
            phone={selectedThread.phone}
            members={selectedThread.members}
            connected={!test && isVerifiedWhatsApp(chatAnchor)}
            canEdit={Boolean(can("edit"))}
            canSend={Boolean(can("send"))}
            onTakeover={onRefresh}
          />
        ) : conversation && (channel === "All channels" || text(d["channel"]) === channel) ? (
          <>
            <section className="flex min-w-0 flex-col" data-channel={text(d["channel"])}>
              <header className="chat-head flex flex-wrap items-center justify-between gap-3 border-b p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="chat-avatar">
                    <ChannelIcon size={18} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold [overflow-wrap:anywhere]">
                      {conversation.title}
                    </h2>
                    <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                      {text(d["channel"])} chat · {conversation.owner_name} ·{" "}
                      {conversation.reference}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="status-badge ai">
                    {d["human_takeover"] === true
                      ? "Switched to human, automation paused"
                      : "Automation not connected"}
                  </span>
                  {can("assign") && (
                    <Button
                      size="icon"
                      variant="outline"
                      aria-label="Assign conversation"
                      title="Assign conversation"
                      onClick={() => onForm({ module: "inbox", record: conversation })}
                    >
                      <UserRound />
                    </Button>
                  )}
                  {can("edit") && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void mutate({ human_takeover: d["human_takeover"] !== true })}
                    >
                      {d["human_takeover"] === true ? <Play /> : <Pause />}
                      {d["human_takeover"] === true ? "Resume automation" : "Take Over from AI"}
                    </Button>
                  )}
                </div>
              </header>
              <div className="chat-wall min-h-72 flex-1 space-y-4 overflow-y-auto p-5">
                {Array.isArray(d["messages"]) ? (
                  d["messages"].map((value, i) => {
                    const m =
                      value && typeof value === "object" ? (value as Record<string, unknown>) : {};
                    const outbound = m["direction"] === "Outbound";
                    return (
                      <div
                        key={String(m["id"] ?? i)}
                        className={`flex ${outbound ? "justify-end" : "justify-start"}`}
                      >
                        <article
                          className={`chat-bubble max-w-[90%] sm:max-w-[80%] ${outbound ? "out" : "in"}`}
                        >
                          <p className="mb-2 text-xs font-semibold text-muted-foreground">
                            {outbound ? (test ? "Staff / outbound, Test sample" : "Staff / outbound") : "Customer / inbound"}
                          </p>
                          <p className="whitespace-pre-wrap break-words text-xs leading-6">
                            {text(m["text"])}
                          </p>
                          <time className="mt-3 block text-xs text-muted-foreground">
                            {new Date(text(m["timestamp"], conversation.created_at)).toLocaleString(
                              "en-IN",
                            )}
                          </time>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {text(m["delivery"], "Delivery status unavailable.")}
                          </p>
                          {Array.isArray(m["attachments"]) && (
                            <p className="mt-2 text-xs">
                              Attachments require authorized channel access.
                            </p>
                          )}
                        </article>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-xs text-muted-foreground">Delivery status unavailable.</p>
                )}
                {text(d["notes"], "") && (
                  <div className="chat-note px-4 py-3">
                    <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                      <StickyNote size={12} />
                      INTERNAL NOTE, NEVER SENT
                    </p>
                    <p className="whitespace-pre-wrap text-xs">{text(d["notes"])}</p>
                  </div>
                )}
              </div>
              <footer className="space-y-3 border-t p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold">
                    Customer reply draft, {conversation.approval_state}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={ai.busy}
                    onClick={() => {
                      void ai
                        .run(
                          conversation.id,
                          "draft",
                          "Prepare a customer reply draft for the latest conversation. Flag missing information and make no commercial commitments.",
                        )
                        .then((r) => {
                          if (r) setDraft(r.text);
                        });
                    }}
                  >
                    <Sparkles />
                    AI-suggested response
                  </Button>
                </div>
                <textarea
                  aria-label="Customer reply draft"
                  className="form-input min-h-24"
                  placeholder="Prepare a draft for review…"
                  maxLength={20000}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || !draft.trim() || !can("edit")}
                    onClick={() => void mutate({ draft })}
                  >
                    Save draft
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || !draft.trim() || !can("edit")}
                    onClick={() => void send(true)}
                  >
                    <ShieldCheck />
                    Request approval
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy || !draft.trim() || !can("send")}
                    onClick={() => void send()}
                  >
                    <Send />
                    Check & send
                  </Button>
                </div>
                <div className="flex gap-2 border-t pt-3">
                  <input
                    aria-label="Internal note"
                    className="form-input min-w-0"
                    placeholder="Internal note — never a customer reply"
                    value={note}
                    maxLength={5000}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label="Add internal note"
                    disabled={!note.trim() || busy || !can("edit")}
                    onClick={() => {
                      void mutate({
                        notes: `${text(d["notes"], "")}\n${new Date().toISOString()}, ${note}`,
                      }).then((ok) => {
                        if (ok) setNote("");
                      });
                    }}
                  >
                    <StickyNote />
                  </Button>
                </div>
                {ai.error && (
                  <p role="alert" className="text-xs text-destructive">
                    {ai.error}
                  </p>
                )}
                {notice && (
                  <p role="status" className="text-xs text-primary">
                    {notice}
                  </p>
                )}
              </footer>
            </section>
            <aside className="border-t bg-muted/30 p-4 xl:border-t-0 xl:border-l">
              <h3 className="mb-4 text-xs font-semibold">Customer summary</h3>
              {customer && (
                <>
                  <div className="mb-5">
                    <p className="text-sm font-semibold">{customer.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{customer.company}</p>
                    <p className="mt-1 text-xs text-primary">{customer.reference}</p>
                  </div>
                  <dl className="space-y-4 text-xs">
                    {[
                      ["Phone", detailsOf(customer)["phone"]],
                      ["Email", detailsOf(customer)["email"]],
                      ["Contact permission", detailsOf(customer)["contact_permission"]],
                    ].map(([k, v]) => (
                      <div key={String(k)}>
                        <dt className="text-xs text-muted-foreground">{String(k)}</dt>
                        <dd className="mt-1 break-words">{text(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
              <h4 className="mt-6 text-xs font-semibold">Related records</h4>
              {records
                .filter(
                  (r) =>
                    r.customer_key === conversation.customer_key &&
                    ["leads", "pipeline"].includes(r.module),
                )
                .map((r) => (
                  <Button
                    key={r.id}
                    variant="link"
                    className="mt-2 h-auto w-full justify-start whitespace-normal p-0 text-left text-xs"
                    onClick={() => onSales({ module: r.module, record: r })}
                  >
                    {r.reference}, {r.title}
                    <ArrowUpRight size={10} />
                  </Button>
                ))}
              <div className="mt-6 flex flex-col gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onSales({
                      module: "tasks",
                      ...(customer ? { customer } : {}),
                      related: conversation,
                    })
                  }
                >
                  <Plus />
                  Create task
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onForm({ module: "support", customer, related: conversation })}
                >
                  <Plus />
                  Create support case
                </Button>
              </div>
              <p className="mt-5 text-xs text-muted-foreground">
                {test
                  ? "Synthetic timestamps and message history, no live provider activity"
                  : "Delivery status unavailable."}
              </p>
            </aside>
          </>
        ) : (
          <p className="p-10 text-sm text-muted-foreground">
            {channel === "All channels" || rows.length
              ? "Select a conversation."
              : `No ${channel} conversations yet.`}
          </p>
        )}
      </div>
    </>
  );
}
