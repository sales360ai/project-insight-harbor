export const channels = ["Facebook", "Instagram", "Twitter", "LinkedIn", "YouTube", "Google Business"] as const;
export type Channel = (typeof channels)[number];
export const socialTabs = [
  "Create Content",
  "Media Studio",
  "Posting",
  "Scheduling",
  "Reports & Analysis",
  "Channels",
  "Trending",
  "Networking",
] as const;
export type SocialTab = (typeof socialTabs)[number];
export type Brief = {
  topic: string;
  audience: string;
  type: "Text post" | "Poster" | "Short video";
  tone: string;
  language: string;
  cta: string;
};
export type Draft = {
  id: string;
  title: string;
  hook: string;
  captions: Record<Channel, string>;
  cta: string;
  hashtags: string;
  posterCopy: string;
  thumbnail: string;
  imagePrompt: string;
  script: string;
  shots: string;
  videoPrompt: string;
  source: "Sample content" | "AI-generated content" | "Your own content";
  revision: number;
};
export type Media = {
  id: string;
  name: string;
  kind: "image" | "video";
  url: string;
  source: "Sample media" | "Uploaded media" | "AI generated";
  cover?: string;
};
export type Account = { name: string; url: string };
export type DemoPost = {
  id: string;
  draftId: string;
  revision: number;
  channel: Channel;
  account: Account;
  title: string;
  caption: string;
  media: Media[];
  status: "Scheduled in demo" | "Published in demo" | "Cancelled in demo";
  scheduledAt: string | null;
  createdAt: string;
  metrics: "Awaiting metrics";
};
export const initialBrief: Brief = {
  topic: "Ecommerce Sales Cloud",
  audience: "Growing ecommerce businesses and online store owners",
  type: "Poster",
  tone: "Confident and helpful",
  language: "English",
  cta: "Book a walkthrough",
};
export const sampleMedia: Media[] = [
  {
    id: "sample-poster",
    name: "Ecommerce Sales Cloud poster",
    kind: "image",
    url: "/social-demo/ecommerce-poster.jpg",
    source: "Sample media",
  },
  {
    id: "sample-video",
    name: "Ecommerce Sales Cloud short video",
    kind: "video",
    url: "/social-demo/ecommerce-video.mp4",
    cover: "/social-demo/ecommerce-cover.jpg",
    source: "Sample media",
  },
];
export const sampleAccounts: Record<Channel, Account> = {
  Facebook: { name: "Ecommerce Sales Cloud", url: "https://www.facebook.com/" },
  Instagram: { name: "Ecommerce Sales Cloud", url: "https://www.instagram.com/" },
  Twitter: { name: "Ecommerce Sales Cloud", url: "https://x.com/" },
  LinkedIn: { name: "Ecommerce Sales Cloud", url: "https://www.linkedin.com/" },
  YouTube: { name: "Ecommerce Sales Cloud", url: "https://www.youtube.com/" },
  "Google Business": { name: "Ecommerce Sales Cloud", url: "https://business.google.com/" },
};
export function sampleDraft(brief: Brief, id: string): Draft {
  const topic = brief.topic.trim() || initialBrief.topic;
  return {
    id,
    title: topic,
    hook: `${topic}: bring your next sale into focus.`,
    captions: {
      Facebook: `${topic} brings conversations, follow-ups and sales visibility into one workspace. Built for ${brief.audience || initialBrief.audience}. Explore a clearer way to manage your customer journey.`,
      Instagram: `From first hello to the next order — make every conversation count with ${topic}. A fresh perspective for ${brief.audience || initialBrief.audience}.`,
      Twitter: `${topic}: clearer conversations, timely follow-ups, better sales visibility. See your customer journey in one workspace.`,
      LinkedIn: `Growing teams need a clear view of customer conversations and follow-ups. Explore how ${topic} supports ${brief.audience || initialBrief.audience} with connected sales operations.`,
      "Google Business": `Visit or contact us to see ${topic} in action. We help ${brief.audience || initialBrief.audience} manage conversations, follow-ups and sales in one place.`,
      YouTube: `Inside ${topic}: a walkthrough of customer conversations, follow-ups and sales visibility for ${brief.audience || initialBrief.audience}.`,
    },
    cta: brief.cta || "Book a walkthrough",
    hashtags: "#Ecommerce #SalesOperations #CustomerExperience",
    posterCopy: "Conversations. Follow-ups. Sales clarity.",
    thumbnail: "Your next sale, in focus",
    imagePrompt: `Create a clean editorial poster for ${topic}, showing a clear ecommerce operations workspace, vivid blue accents and readable product framing. Audience: ${brief.audience}.`,
    script: `Opening: Your store is growing.\nMiddle: Bring conversations and follow-ups into one clear workspace with ${topic}.\nClosing: ${brief.cta || "Book a walkthrough"}.`,
    shots:
      "1. Online store and incoming conversation, 0–3s\n2. Sales workspace and follow-up list, 3–8s\n3. Product title and call to action, 8–12s",
    videoPrompt: `A 12-second product walkthrough for ${topic}, showing an online store, a customer conversation and a follow-up workspace. Clear transitions, readable framing, confident tone.`,
    source: "Sample content",
    revision: 1,
  };
}
export function postCaption(draft: Draft, channel: Channel) {
  return [draft.captions[channel], draft.cta, draft.hashtags].filter(Boolean).join("\n\n");
}
export function scheduleInstant(local: string, now = Date.now()): string {
  const date = new Date(`${local}:00+05:30`);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) ||
    !Number.isFinite(date.getTime()) ||
    date.getTime() <= now
  )
    throw new Error("Choose a future date and time in Asia/Kolkata.");
  return date.toISOString();
}
export function demoPosts(
  existing: DemoPost[],
  draft: Draft,
  selected: Channel[],
  accounts: Partial<Record<Channel, Account>>,
  media: Media[],
  scheduledAt: string | null,
  now = new Date().toISOString(),
): DemoPost[] {
  if (!selected.length) throw new Error("Select at least one channel.");
  for (const c of selected)
    if (!accounts[c])
      throw new Error(`Connect a ${c} demo account in Channels. Your draft is preserved.`);
  const added: DemoPost[] = [];
  for (const channel of selected) {
    const account = accounts[channel];
    if (!account) continue;
    const id = `${draft.id}:${draft.revision}:${channel}`;
    if (existing.some((p) => p.id === id)) continue;
    added.push({
      id,
      draftId: draft.id,
      revision: draft.revision,
      channel,
      account: { ...account },
      title: draft.title,
      caption: postCaption(draft, channel),
      media: media.map((m) => ({ ...m })),
      status: scheduledAt ? "Scheduled in demo" : "Published in demo",
      scheduledAt,
      createdAt: now,
      metrics: "Awaiting metrics",
    });
  }
  return [...added, ...existing];
}
export function updateDemoPost(
  posts: DemoPost[],
  id: string,
  action: "run" | "cancel" | "reschedule",
  time?: string,
): DemoPost[] {
  return posts.map((p) =>
    p.id !== id || p.status !== "Scheduled in demo"
      ? p
      : {
          ...p,
          status:
            action === "run"
              ? "Published in demo"
              : action === "cancel"
                ? "Cancelled in demo"
                : p.status,
          scheduledAt: action === "reschedule" && time ? time : p.scheduledAt,
        },
  );
}
export function safeProfileUrl(value: string) {
  try {
    const u = new URL(value);
    return ["http:", "https:"].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}
export const samplePerformance = [
  {
    id: "report-1",
    title: "One workspace, clearer follow-ups",
    channel: "Facebook" as Channel,
    date: "2026-11-16",
    reach: 4820,
    engagement: 286,
    clicks: 94,
    observation: "94 clicks from 4,820 reached accounts; click rate was 1.95%.",
  },
  {
    id: "report-2",
    title: "Your next sale, in focus",
    channel: "Instagram" as Channel,
    date: "2026-11-15",
    reach: 6350,
    engagement: 514,
    clicks: 62,
    observation: "514 engagements from 6,350 reached accounts; engagement rate was 8.09%.",
  },
  {
    id: "report-3",
    title: "A customer journey worth following",
    channel: "Facebook" as Channel,
    date: "2026-11-13",
    reach: 3210,
    engagement: 167,
    clicks: 48,
    observation: "48 clicks were recorded; attribution to sales is unavailable.",
  },
  {
    id: "report-4",
    title: "Conversations that count",
    channel: "Instagram" as Channel,
    date: "2026-11-11",
    reach: 5280,
    engagement: 408,
    clicks: 55,
    observation: "408 engagements were recorded; no revenue attribution is included.",
  },
];
export function filteredPerformance(channel: string, from: string, to: string) {
  return samplePerformance.filter(
    (p) =>
      (channel === "All channels" || p.channel === channel) &&
      (!from || p.date >= from) &&
      (!to || p.date <= to),
  );
}
export const indiaTime = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
