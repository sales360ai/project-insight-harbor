import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  Check,
  Copy,
  ExternalLink,
  ImagePlus,
  Instagram,
  Facebook,
  Play,
  Plus,
  Save,
  Trash2,
  ArrowRight,
  Upload,
  FileText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Tabs } from "./admin-common";
import { CommandShell } from "./shell";
import { useWorkspace } from "./workspace";
import {
  channels,
  socialTabs,
  initialBrief,
  sampleDraft,
  sampleMedia,
  sampleAccounts,
  postCaption,
  demoPosts,
  scheduleInstant,
  updateDemoPost,
  filteredPerformance,
  indiaTime,
  safeProfileUrl,
  type Channel,
  type SocialTab,
  type Brief,
  type Draft,
  type Media,
  type DemoPost,
  type Account,
} from "@/lib/social-model";

function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
}) {
  return (
    <label className="block min-w-0 text-xs font-medium">
      {label}
      {type === "textarea" ? (
        <textarea
          aria-label={label}
          className="form-input mt-2 min-h-24"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          aria-label={label}
          className="form-input mt-2"
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}
function AssetPreview({ asset }: { asset: Media }) {
  return asset.kind === "video" ? (
    <video
      className="aspect-[4/5] max-h-80 w-full rounded-lg bg-secondary object-contain"
      src={asset.url}
      poster={asset.cover}
      controls
      preload="metadata"
      aria-label={asset.name}
    />
  ) : (
    <img
      className="aspect-[4/5] max-h-80 w-full rounded-lg bg-secondary object-contain"
      src={asset.url}
      alt={asset.name}
    />
  );
}
function Preview({
  channel,
  account,
  caption,
  media,
}: {
  channel: Channel;
  account: Account | undefined;
  caption: string;
  media: Media[];
}) {
  const Icon = channel === "Facebook" ? Facebook : Instagram;
  return (
    <article className="min-w-0 rounded-lg border bg-card p-5">
      <div className="mb-4 flex items-center gap-3">
        <Icon className="text-primary" size={22} />
        <div className="min-w-0">
          <h3 className="break-words text-sm font-semibold">
            {account?.name || "No demo account"}
          </h3>
          <p className="text-xs text-muted-foreground">{channel} preview, not sent</p>
        </div>
      </div>
      {media.map(asset => <div key={asset.id} className="mt-3"><AssetPreview asset={asset}/></div>)}
      <p className="mt-4 whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]">
        {caption || "No caption yet"}
      </p>
      {media.length > 1 && (
        <p className="mt-3 text-xs text-muted-foreground">{media.length} attachments</p>
      )}
    </article>
  );
}
export function SocialMediaPage() {
  const { workspace, user } = useWorkspace();
  const [tab, setTab] = useState<SocialTab>("Create Content");
  const [brief, setBrief] = useState<Brief>(initialBrief);
  const [draft, setDraft] = useState<Draft>(() => sampleDraft(initialBrief, "walkthrough-draft"));
  const [selected, setSelected] = useState<Channel[]>(["Facebook", "Instagram"]);
  const [previewChannel, setPreviewChannel] = useState<Channel>("Facebook");
  const [accounts, setAccounts] = useState<Partial<Record<Channel, Account>>>({
    ...sampleAccounts,
  });
  const [media, setMedia] = useState<Media[]>(sampleMedia);
  const [attached, setAttached] = useState<string[]>([]);
  const [posts, setPosts] = useState<DemoPost[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleTime, setScheduleTime] = useState("");
  const [rescheduling, setRescheduling] = useState<string | null>(null);
  const [accountChannel, setAccountChannel] = useState<Channel | null>(null);
  const [accountName, setAccountName] = useState("");
  const [accountUrl, setAccountUrl] = useState("");
  const [report, setReport] = useState<string | null>(null);
  const [reportChannel, setReportChannel] = useState("All channels");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [weekOffset, setWeekOffset] = useState(0);
  const [calendarView, setCalendarView] = useState<"Week" | "List">("Week");
  const upload = useRef<HTMLInputElement>(null);
  const coverUpload = useRef<HTMLInputElement>(null);
  const coverTarget = useRef<string | null>(null);
  const replaceTarget = useRef<string | null>(null);
  const urls = useRef<string[]>([]);
  const previousUser = useRef(user?.id);
  useEffect(
    () => () => {
      urls.current.forEach((url) => URL.revokeObjectURL(url));
    },
    [],
  );
  useEffect(() => {
    if (previousUser.current !== user?.id) {
      setDraft(sampleDraft(initialBrief, "walkthrough-draft"));
      setPosts([]);
      setMedia(sampleMedia);
      setAttached([]);
      setAccounts({ ...sampleAccounts });
      setBrief(initialBrief);
      setNotice("");
      setConfirm(false);
      setScheduleOpen(false);
      urls.current.forEach((url) => URL.revokeObjectURL(url));
      urls.current = [];
      previousUser.current = user?.id;
    }
  }, [user?.id]);
  const attachments = media.filter((m) => attached.includes(m.id));
  const edit = (key: keyof Draft, value: string) =>
    setDraft((d) => ({ ...d, [key]: value, revision: d.revision + 1 }));
  const captionEdit = (c: Channel, value: string) =>
    setDraft((d) => ({ ...d, captions: { ...d.captions, [c]: value }, revision: d.revision + 1 }));
  const briefEdit = (key: keyof Brief, value: string) => setBrief((b) => ({ ...b, [key]: value }));
  const toggleChannel = (c: Channel) =>
    setSelected((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]));
  const loadSample = () => {
    if (!brief.topic.trim() || !brief.audience.trim()) {
      setError("Enter a topic and target audience.");
      return;
    }
    if (brief.topic.length > 300 || brief.audience.length > 600) {
      setError("Keep the topic within 300 characters and audience within 600 characters.");
      return;
    }
    setDraft(sampleDraft(brief, crypto.randomUUID()));
    setError("");
    setNotice("Sample content loaded. Not AI-generated.");
  };
  const save = () => setNotice("Draft saved in this demo session — not published.");
  const validateChannels = () => {
    setError("");
    if (!selected.length) {
      setError("Select at least one channel.");
      return false;
    }
    const missing = selected.find((c) => !accounts[c]);
    if (missing) {
      setError(`Connect a ${missing} demo account in Channels. Your draft is preserved.`);
      setTab("Channels");
      return false;
    }
    return true;
  };
  const publish = () => {
    try {
      setPosts((p) => demoPosts(p, draft, selected, accounts, attachments, null));
      setNotice("Published in demo only. No social account received a post.");
      setConfirm(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Demo publishing could not be completed.");
    }
  };
  const schedule = () => {
    try {
      const instant = scheduleInstant(scheduleTime);
      if (rescheduling) setPosts((p) => updateDemoPost(p, rescheduling, "reschedule", instant));
      else setPosts((p) => demoPosts(p, draft, selected, accounts, attachments, instant));
      setScheduleOpen(false);
      setRescheduling(null);
      setNotice("Scheduled in demo. No background publishing is enabled.");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Choose a future time.");
    }
  };
  const uploadFiles = (files: FileList | null, cover = false) => {
    if (!files) return;
    setError("");
    for (const file of Array.from(files)) {
      if (
        !(file.type.startsWith("image/") || (!cover && file.type === "video/mp4")) ||
        file.size > 50 * 1024 * 1024
      ) {
        setError("Choose an image or MP4 up to 50 MB. Video covers must be images.");
        continue;
      }
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      if (cover) {
        const id = coverTarget.current;
        setMedia((m) => m.map((a) => (a.id === id ? { ...a, cover: url } : a)));
        continue;
      }
      const replacing = replaceTarget.current;
      const id = replacing || crypto.randomUUID();
      const asset: Media = {
        id,
        name: file.name,
        kind: file.type.startsWith("image/") ? "image" : "video",
        url,
        source: "Uploaded media",
      };
      setMedia((m) =>
        replacing ? m.map((a) => (a.id === id ? asset : a)) : [...m, asset],
      );
      setAttached((a) => (a.includes(id) ? a : [...a, id]));
    }
    replaceTarget.current = null;
    if (upload.current) upload.current.value = "";
    if (coverUpload.current) coverUpload.current.value = "";
  };
  const activity = (
    <div className="mt-6 border-t pt-5">
      <h2 className="mb-4 font-display text-xl font-bold">Demo activity</h2>
      {!posts.length ? (
        <p className="text-sm text-muted-foreground">No demo posts yet.</p>
      ) : (
        <div className="space-y-3">
          {posts.map((p) => (
            <div
              key={p.id}
              className="flex min-w-0 flex-wrap items-center gap-3 rounded-lg border bg-card p-4"
            >
              <div className="min-w-0 flex-1">
                <h3 className="break-words text-sm font-semibold">{p.title}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {p.channel}, {p.scheduledAt ? indiaTime(p.scheduledAt) : indiaTime(p.createdAt)}
                </p>
              </div>
              <span className="rounded-md bg-secondary px-3 py-2 text-xs">{p.status}</span>
              <span className="text-xs text-muted-foreground">Awaiting metrics</span>
              {p.status === "Scheduled in demo" && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setPosts((x) => updateDemoPost(x, p.id, "run"));
                      setNotice("Published in demo. Metrics are still awaiting evidence.");
                    }}
                  >
                    <Play size={14} />
                    Run scheduled demo
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setRescheduling(p.id);
                      setScheduleTime("");
                      setScheduleOpen(true);
                    }}
                  >
                    Reschedule
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setPosts((x) => updateDemoPost(x, p.id, "cancel"))}
                  >
                    Cancel
                  </Button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
  const rows = filteredPerformance(reportChannel, from, to);
  const totals = rows.reduce(
    (a, r) => ({
      reach: a.reach + r.reach,
      engagement: a.engagement + r.engagement,
      clicks: a.clicks + r.clicks,
    }),
    { reach: 0, engagement: 0, clicks: 0 },
  );
  const nowIndia = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const base = new Date(`${nowIndia}T12:00:00+05:30`);
  const weekday = (base.getUTCDay() + 6) % 7;
  base.setUTCDate(base.getUTCDate() - weekday + weekOffset * 7);
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(base);
    day.setUTCDate(day.getUTCDate() + i);
    return day;
  });
  const scheduled = posts.filter((p) => p.status === "Scheduled in demo");
  return (
    <CommandShell test={!workspace} records={workspace?.records ?? []}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="command-title">Social Media</h1>
          <p className="mt-2 text-sm text-muted-foreground">Ecommerce Sales Cloud</p>
        </div>
        <span className="rounded-md border bg-warning-soft px-4 py-2 text-sm font-semibold text-warning">
          Demo workspace
        </span>
      </div>
      <Tabs
        tabs={socialTabs}
        active={tab}
        onChange={(s) => {
          setTab(s as SocialTab);
          setError("");
        }}
      />
      {notice && (
        <p role="status" className="mb-5 rounded-md border bg-secondary p-4 text-sm">
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="mb-5 rounded-md border border-danger/30 bg-danger-soft p-4 text-sm text-danger"
        >
          {error}
        </p>
      )}
      <input
        ref={upload}
        type="file"
        className="hidden"
        aria-label="Upload local media"
        accept="image/*,video/mp4"
        multiple
        onChange={(e) => uploadFiles(e.target.files)}
      />
      <input
        ref={coverUpload}
        type="file"
        className="hidden"
        aria-label="Upload video cover"
        accept="image/*"
        onChange={(e) => uploadFiles(e.target.files, true)}
      />
      {tab === "Create Content" && (
        <div className="grid min-w-0 gap-7 xl:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.4fr)]">
          <section className="min-w-0 space-y-5">
            <h2 className="font-display text-xl font-bold">Content brief</h2>
            <Field label="Topic" value={brief.topic} onChange={(v) => briefEdit("topic", v)} />
            <Field
              label="Target audience"
              value={brief.audience}
              onChange={(v) => briefEdit("audience", v)}
              type="textarea"
            />
            <label className="block text-xs">
              Content type
              <select
                className="form-input mt-2"
                value={brief.type}
                onChange={(e) => briefEdit("type", e.target.value)}
              >
                {["Text post", "Poster", "Short video"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <details className="border-y py-4">
              <summary className="cursor-pointer text-sm font-semibold">More options</summary>
              <div className="mt-5 space-y-4">
                <Field label="Tone" value={brief.tone} onChange={(v) => briefEdit("tone", v)} />
                <Field
                  label="Language"
                  value={brief.language}
                  onChange={(v) => briefEdit("language", v)}
                />
                <Field
                  label="Call to action"
                  value={brief.cta}
                  onChange={(v) => briefEdit("cta", v)}
                />
                <p className="text-xs font-semibold">Preferred platforms</p>
                <div className="flex flex-wrap gap-4">
                  {channels.map((c) => (
                    <label key={c} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        aria-label={c}
                        checked={selected.includes(c)}
                        onChange={() => toggleChannel(c)}
                      />
                      {c}
                    </label>
                  ))}
                </div>
              </div>
            </details>
            <Button disabled className="w-full">
              Generate content
            </Button>
            <p className="text-xs text-muted-foreground">
              Live text generation unavailable: no configured OpenAI connection.
            </p>
            <Button onClick={loadSample} variant="outline" className="w-full">
              <FileText size={16} />
              Use sample draft
            </Button>
          </section>
          <section className="min-w-0 space-y-5 border-t pt-6 xl:border-l xl:border-t-0 xl:pl-7 xl:pt-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-bold">Editable draft</h2>
              <span className="rounded-md bg-ai-soft px-3 py-1.5 text-xs text-ai">
                Sample content
              </span>
            </div>
            <Field label="Hook / headline" value={draft.hook} onChange={(v) => edit("hook", v)} />
            {channels
              .filter((c) => selected.includes(c))
              .map((c) => (
                <Field
                  key={c}
                  label={`${c} caption`}
                  value={draft.captions[c]}
                  onChange={(v) => captionEdit(c, v)}
                  type="textarea"
                />
              ))}
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Call to action" value={draft.cta} onChange={(v) => edit("cta", v)} />
              <Field
                label="Hashtags"
                value={draft.hashtags}
                onChange={(v) => edit("hashtags", v)}
              />
            </div>
            {brief.type === "Poster" && (
              <>
                <Field
                  label="Poster copy"
                  value={draft.posterCopy}
                  onChange={(v) => edit("posterCopy", v)}
                />
                <Field
                  label="Thumbnail text"
                  value={draft.thumbnail}
                  onChange={(v) => edit("thumbnail", v)}
                />
                <Field
                  label="Image prompt"
                  value={draft.imagePrompt}
                  onChange={(v) => edit("imagePrompt", v)}
                  type="textarea"
                />
              </>
            )}
            {brief.type === "Short video" && (
              <>
                <Field
                  label="Short script"
                  value={draft.script}
                  onChange={(v) => edit("script", v)}
                  type="textarea"
                />
                <Field
                  label="Shot list"
                  value={draft.shots}
                  onChange={(v) => edit("shots", v)}
                  type="textarea"
                />
                <Field
                  label="Thumbnail text"
                  value={draft.thumbnail}
                  onChange={(v) => edit("thumbnail", v)}
                />
                <Field
                  label="Video prompt"
                  value={draft.videoPrompt}
                  onChange={(v) => edit("videoPrompt", v)}
                  type="textarea"
                />
              </>
            )}
            <p className="text-xs text-muted-foreground">{attachments.length} media attached</p>
            <div className="flex flex-wrap gap-3">
              <Button variant="outline" onClick={save}>
                <Save />
                Save draft
              </Button>
              <Button variant="outline" onClick={() => setTab("Media Studio")}>
                <ImagePlus />
                Add media
              </Button>
              <Button onClick={() => setTab("Posting")}>
                Continue to Posting
                <ArrowRight />
              </Button>
            </div>
          </section>
        </div>
      )}
      {tab === "Media Studio" && (
        <>
          <div className="mb-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto]">
            <Field
              label="Creative prompt"
              value={brief.type === "Short video" ? draft.videoPrompt : draft.imagePrompt}
              onChange={(v) =>
                edit(brief.type === "Short video" ? "videoPrompt" : "imagePrompt", v)
              }
              type="textarea"
            />
            <div className="flex flex-wrap items-end gap-3">
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      brief.type === "Short video" ? draft.videoPrompt : draft.imagePrompt,
                    );
                    setNotice("Creative prompt copied.");
                  } catch {
                    setError("Copy is unavailable. Select and copy the prompt manually.");
                  }
                }}
              >
                <Copy />
                Copy prompt
              </Button>
              <Button variant="outline" asChild>
                <a
                  href="https://labs.google/fx/tools/flow"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open Google Flow
                  <ExternalLink />
                </a>
              </Button>
            </div>
          </div>
          <div className="mb-6 flex flex-wrap gap-3">
            <Button onClick={() => upload.current?.click()}>
              <Upload />
              Upload media
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setMedia((m) => [
                  ...m,
                  ...sampleMedia.filter((s) => !m.some((a) => a.id === s.id)),
                ]);
                setAttached(sampleMedia.map((s) => s.id));
                setNotice("Sample poster and video attached.");
              }}
            >
              Use sample media
            </Button>
            <Button variant="outline" onClick={() => setTab("Posting")}>
              Continue to Posting
              <ArrowRight />
            </Button>
          </div>
          <p className="mb-5 text-xs text-muted-foreground">
            Google Flow generation uses its own interface and credits. Files here remain local to
            this demo session.
          </p>
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {media.map((asset) => (
              <article key={asset.id} className="min-w-0 rounded-lg border bg-card p-5">
                <AssetPreview asset={asset} />
                <h3 className="mt-4 break-words text-sm font-semibold">{asset.name}</h3>
                <p className="mt-2 text-xs text-muted-foreground">{asset.source}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant={attached.includes(asset.id) ? "default" : "outline"}
                    onClick={() =>
                      setAttached((a) =>
                        a.includes(asset.id) ? a.filter((x) => x !== asset.id) : [...a, asset.id],
                      )
                    }
                  >
                    {attached.includes(asset.id) ? <Check size={14} /> : <Plus size={14} />}{" "}
                    {attached.includes(asset.id) ? "Attached" : "Attach"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      replaceTarget.current = asset.id;
                      upload.current?.click();
                    }}
                  >
                    Replace
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${asset.name}`}
                    onClick={() => {
                      setMedia((m) => m.filter((a) => a.id !== asset.id));
                      setAttached((a) => a.filter((id) => id !== asset.id));
                    }}
                  >
                    <Trash2 size={14} />
                  </Button>
                  {asset.kind === "video" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        coverTarget.current = asset.id;
                        coverUpload.current?.click();
                      }}
                    >
                      Select video cover
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      {tab === "Posting" && (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2">
            {channels.map((c) => (
              <label
                key={c}
                className={`flex cursor-pointer items-center gap-3 rounded-lg border bg-card p-5 ${selected.includes(c) ? "border-primary" : ""}`}
              >
                <input
                  type="checkbox"
                  aria-label={c}
                  checked={selected.includes(c)}
                  onChange={() => toggleChannel(c)}
                />
                {c === "Facebook" ? (
                  <Facebook className="text-primary" />
                ) : (
                  <Instagram className="text-primary" />
                )}
                <div>
                  <span className="text-sm font-semibold">{c}</span>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {accounts[c]?.name || "No demo account"}
                  </p>
                </div>
              </label>
            ))}
          </div>
          <div className="grid min-w-0 gap-7 lg:grid-cols-2">
            <section className="min-w-0 space-y-5">
              <Field label="Post title" value={draft.title} onChange={(v) => edit("title", v)} />
              {channels
                .filter((c) => selected.includes(c))
                .map((c) => (
                  <Field
                    key={c}
                    label={`${c} caption`}
                    value={draft.captions[c]}
                    onChange={(v) => captionEdit(c, v)}
                    type="textarea"
                  />
                ))}
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Call to action" value={draft.cta} onChange={(v) => edit("cta", v)} />
                <Field
                  label="Hashtags"
                  value={draft.hashtags}
                  onChange={(v) => edit("hashtags", v)}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {attachments.map((a) => (
                  <span
                    key={a.id}
                    className="flex max-w-full items-center gap-2 rounded-md border px-3 py-2 text-xs"
                  >
                    <span className="truncate">{a.name}</span>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Detach ${a.name}`}
                      onClick={() => setAttached((x) => x.filter((id) => id !== a.id))}
                    >
                      <Trash2 size={14} />
                    </Button>
                  </span>
                ))}
              </div>
              <Button variant="outline" onClick={() => setTab("Media Studio")}>
                <ImagePlus />
                Add media
              </Button>
              <div className="flex flex-wrap gap-3 border-t pt-5">
                <Button variant="outline" onClick={save}>
                  <Save />
                  Save draft
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    if (validateChannels()) {
                      setRescheduling(null);
                      setScheduleTime("");
                      setScheduleOpen(true);
                    }
                  }}
                >
                  <CalendarDays />
                  Schedule demo post
                </Button>
                <Button
                  onClick={() => {
                    if (validateChannels()) setConfirm(true);
                  }}
                >
                  Simulate publishing
                </Button>
              </div>
            </section>
            <aside className="min-w-0">
              <div className="mb-4 flex gap-2">
                {channels.map((c) => (
                  <Button
                    size="sm"
                    key={c}
                    variant={previewChannel === c ? "default" : "outline"}
                    onClick={() => setPreviewChannel(c)}
                  >
                    {c} preview
                  </Button>
                ))}
              </div>
              <Preview
                channel={previewChannel}
                account={accounts[previewChannel]}
                caption={postCaption(draft, previewChannel)}
                media={attachments}
              />
            </aside>
          </div>
          {activity}
        </>
      )}
      {tab === "Scheduling" && (
        <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold">Weekly schedule</h2>
              <p className="mt-2 text-xs text-muted-foreground">
                Workspace time zone: Asia/Kolkata (UTC+05:30)
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setWeekOffset((w) => w - 1)}>
                Previous week
              </Button>
              <Button variant="outline" size="sm" onClick={() => setWeekOffset(0)}>
                This week
              </Button>
              <Button variant="outline" size="sm" onClick={() => setWeekOffset((w) => w + 1)}>
                Next week
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCalendarView((v) => (v === "Week" ? "List" : "Week"))}
              >
                {calendarView === "Week" ? "List view" : "Week view"}
              </Button>
            </div>
          </div>
          {calendarView === "Week" && (
            <div className="hidden grid-cols-7 overflow-hidden rounded-lg border lg:grid">
              {days.map((day) => {
                const date = day.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
                return (
                  <section
                    key={date}
                    className="min-h-64 min-w-0 border-r bg-card p-3 last:border-r-0"
                  >
                    <h3 className="border-b pb-3 text-xs font-semibold">
                      {day.toLocaleDateString("en-IN", {
                        timeZone: "Asia/Kolkata",
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      })}
                    </h3>
                    {scheduled
                      .filter(
                        (p) =>
                          p.scheduledAt &&
                          new Date(p.scheduledAt).toLocaleDateString("en-CA", {
                            timeZone: "Asia/Kolkata",
                          }) === date,
                      )
                      .map((p) => (
                        <div
                          key={p.id}
                          className="mt-3 break-words rounded-md bg-primary-soft p-3 text-xs"
                        >
                          <p className="font-semibold">{p.title}</p>
                          <p className="mt-2">{p.channel}</p>
                          <p className="mt-1">{p.scheduledAt && indiaTime(p.scheduledAt)}</p>
                          <p className="mt-2 text-primary">{p.status}</p>
                        </div>
                      ))}
                  </section>
                );
              })}
            </div>
          )}
          {activity}
        </>
      )}
      {tab === "Reports & Analysis" && (
        <>
          <div className="mb-5 flex flex-wrap items-end gap-4">
            <label className="text-xs">
              Channel
              <select
                className="form-input mt-2"
                value={reportChannel}
                onChange={(e) => setReportChannel(e.target.value)}
              >
                {["All channels", ...channels].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <Field label="From" type="date" value={from} onChange={setFrom} />
            <Field label="To" type="date" value={to} onChange={setTo} />
            <span className="rounded-md bg-warning-soft px-3 py-2 text-xs text-warning">
              Sample analytics
            </span>
          </div>
          <div className="mb-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Reach", totals.reach],
              ["Engagement", totals.engagement],
              ["Clicks", totals.clicks],
              ["Posts", rows.length],
            ].map(([label, value]) => (
              <div key={label} className="metric">
                <p className="text-sm text-muted-foreground">{label}</p>
                <div className="metric-number mt-3">{Number(value).toLocaleString()}</div>
                <p className="mt-2 text-xs text-muted-foreground">Sample analytics</p>
              </div>
            ))}
          </div>
          <h2 className="mb-4 font-display text-xl font-bold">Reach trend</h2>
          <div
            className="mb-7 flex h-52 items-end gap-5 border-b px-4 pb-3"
            role="img"
            aria-label={`Sample reach trend: ${rows.map((r) => `${r.date}: ${r.reach}`).join(", ")}`}
          >
            {rows.map((r) => (
              <div
                key={r.id}
                className="flex h-full min-w-0 flex-1 flex-col justify-end text-center"
              >
                <p className="mb-2 text-xs">{r.reach.toLocaleString()}</p>
                <div
                  className="mx-auto w-full max-w-20 rounded-t-lg bg-primary"
                  style={{ height: `${(r.reach / 6500) * 140}px` }}
                />
                <p className="mt-2 text-xs">{r.date.slice(5)}</p>
              </div>
            ))}
          </div>
          <h2 className="mb-4 font-display text-xl font-bold">Sample post performance</h2>
          <div className="overflow-x-auto">
            <table className="data-table w-full">
              <thead>
                <tr>
                  {[
                    "Post",
                    "Channel / date",
                    "Reach",
                    "Engagement",
                    "Clicks",
                    "Observation",
                    "",
                  ].map((h, i) => (
                    <th key={i}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td data-label="Post">{r.title}</td>
                    <td data-label="Channel / date">
                      {r.channel}
                      <br />
                      {r.date}
                    </td>
                    <td data-label="Reach">{r.reach.toLocaleString()}</td>
                    <td data-label="Engagement">{r.engagement}</td>
                    <td data-label="Clicks">{r.clicks}</td>
                    <td data-label="Observation" className="max-w-64 whitespace-normal">
                      {r.observation}
                    </td>
                    <td>
                      <Button size="sm" variant="outline" onClick={() => setReport(r.id)}>
                        Open sample report
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && (
              <p className="py-6 text-sm text-muted-foreground">
                No sample analytics match these filters.
              </p>
            )}
          </div>
          {activity}
        </>
      )}
      {tab === "Channels" && (
        <div className="grid gap-6 md:grid-cols-2">
          {channels.map((c) => (
            <article key={c} className="min-w-0 rounded-lg border bg-card p-6">
              <div className="mb-5 flex items-center gap-3">
                {c === "Facebook" ? (
                  <Facebook size={28} className="text-primary" />
                ) : (
                  <Instagram size={28} className="text-primary" />
                )}
                <h2 className="font-display text-xl font-bold">{c}</h2>
              </div>
              <p className="text-sm font-semibold">{accounts[c]?.name || "No account selected"}</p>
              {accounts[c] && (
                <a
                  className="mt-3 block break-all text-sm text-primary"
                  href={accounts[c]?.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {accounts[c]?.url}
                </a>
              )}
              <p className="mt-4 text-xs text-muted-foreground">
                {accounts[c] ? "Connected in demo" : "Not connected in demo"}
              </p>
              <p className="mt-3 text-xs text-muted-foreground">
                Profile links are reference information only. No authorization or live publishing.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button
                  onClick={() => {
                    setAccountChannel(c);
                    setAccountName(accounts[c]?.name || "");
                    setAccountUrl(accounts[c]?.url || "");
                  }}
                >
                  {accounts[c] ? "Edit demo account" : "Connect demo account"}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setAccounts((a) => ({ ...a, [c]: { ...sampleAccounts[c] } }))}
                >
                  Use sample account
                </Button>
                {accounts[c] && (
                  <Button
                    variant="ghost"
                    onClick={() =>
                      setAccounts((a) => {
                        const next = { ...a };
                        delete next[c];
                        return next;
                      })
                    }
                  >
                    Disconnect
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="max-w-3xl">
          <DialogTitle>Confirm demo publishing</DialogTitle>
          <DialogDescription>
            No live post will be sent. These are the exact selected account previews.
          </DialogDescription>
          <div className="grid gap-4 md:grid-cols-2">
            {selected.map((c) => (
              <div key={c}>
                <Preview
                  channel={c}
                  account={accounts[c]}
                  caption={postCaption(draft, c)}
                  media={attachments}
                />
                {attachments.map((a) => (
                  <p key={a.id} className="mt-2 break-words text-xs">
                    {a.name}, {a.source}
                  </p>
                ))}
              </div>
            ))}
          </div>
          <Button onClick={publish}>Confirm simulate publishing</Button>
        </DialogContent>
      </Dialog>
      <Dialog open={scheduleOpen} onOpenChange={setScheduleOpen}>
        <DialogContent>
          <DialogTitle>{rescheduling ? "Reschedule demo post" : "Schedule demo post"}</DialogTitle>
          <DialogDescription>Asia/Kolkata (UTC+05:30). Scheduled in demo only.</DialogDescription>
          {!rescheduling && (
            <p className="text-sm">
              {selected.join(", ")}: {draft.title}
            </p>
          )}
          <Field
            label="Future date and time"
            type="datetime-local"
            value={scheduleTime}
            onChange={setScheduleTime}
          />
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <Button onClick={schedule}>Confirm demo schedule</Button>
        </DialogContent>
      </Dialog>
      <Dialog
        open={accountChannel !== null}
        onOpenChange={(open) => {
          if (!open) setAccountChannel(null);
        }}
      >
        <DialogContent>
          <DialogTitle>{accountChannel} demo account</DialogTitle>
          <DialogDescription>No social authorization is performed.</DialogDescription>
          <Field label="Display name" value={accountName} onChange={setAccountName} />
          <Field label="Profile URL" type="url" value={accountUrl} onChange={setAccountUrl} />
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <Button
            onClick={() => {
              const url = safeProfileUrl(accountUrl);
              if (!accountName.trim() || accountName.length > 120 || !url) {
                setError(
                  "Enter a display name up to 120 characters and a valid HTTP or HTTPS profile URL.",
                );
                return;
              }
              if (accountChannel)
                setAccounts((a) => ({ ...a, [accountChannel]: { name: accountName.trim(), url } }));
              setAccountChannel(null);
              setError("");
            }}
          >
            Save demo account
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              if (accountChannel)
                setAccounts((a) => ({
                  ...a,
                  [accountChannel]: { ...sampleAccounts[accountChannel] },
                }));
              setAccountChannel(null);
            }}
          >
            Use sample account
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog
        open={report !== null}
        onOpenChange={(open) => {
          if (!open) setReport(null);
        }}
      >
        <DialogContent>
          <DialogTitle>Sample report</DialogTitle>
          <DialogDescription>
            Sample analytics, unrelated to newly simulated posts.
          </DialogDescription>
          {filteredPerformance("All channels", "", "")
            .filter((r) => r.id === report)
            .map((r) => (
              <div key={r.id} className="space-y-4">
                <h3 className="font-display text-xl font-bold">{r.title}</h3>
                <p className="text-sm">
                  {r.channel}, {r.date}
                </p>
                <dl className="grid grid-cols-3 gap-3">
                  {[
                    ["Reach", r.reach],
                    ["Engagement", r.engagement],
                    ["Clicks", r.clicks],
                  ].map(([k, v]) => (
                    <div key={k} className="border-t pt-3">
                      <dt className="text-xs text-muted-foreground">{k}</dt>
                      <dd className="mt-2 text-xl font-bold">{v}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-sm">{r.observation}</p>
                <p className="text-xs text-muted-foreground">
                  No revenue or causal claims. New demo posts remain Awaiting metrics.
                </p>
              </div>
            ))}
        </DialogContent>
      </Dialog>
    </CommandShell>
  );
}
