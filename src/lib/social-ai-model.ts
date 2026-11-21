import { z } from "zod";
import { channels } from "./social-model";

export const socialBriefSchema = z.object({
  topic: z.string().trim().min(1).max(300),
  audience: z.string().trim().min(1).max(600),
  type: z.enum(["Text post", "Poster", "Short video"]),
  tone: z.string().max(120), language: z.string().max(80), cta: z.string().max(300),
}).strict();
export const generationSchema = z.object({ brief: socialBriefSchema, channels: z.array(z.enum(channels)).min(1).max(5) }).strict();
export const contentSchema = z.object({
  title: z.string(), hook: z.string(),
  captions: z.object({ Facebook: z.string(), Instagram: z.string(), Twitter: z.string(), LinkedIn: z.string(), YouTube: z.string(), "Google Business": z.string() }).strict(),
  cta: z.string(), hashtags: z.string(), posterCopy: z.string(), thumbnail: z.string(),
  imagePrompt: z.string(), script: z.string(), shots: z.string(), videoPrompt: z.string(),
}).strict();
export const trendInputSchema = z.object({ services: z.string().trim().min(3).max(1000) }).strict();
export const trendSchema = z.object({ topics: z.array(z.object({
  title: z.string(), summary: z.string(), relevance: z.string(), contentAngle: z.string(),
  sourceUrl: z.string(), sourceTitle: z.string(), publishedAt: z.string().nullable(),
}).strict()) }).strict();
export type TrendTopic = z.infer<typeof trendSchema>["topics"][number];
export function socialStaffAllowed(active: boolean, roles: string[], aal: unknown) {
  return active && roles.length > 0 && (!roles.includes("Super Admin") || aal === "aal2");
}
export function verifiedTrends(topics: TrendTopic[], sourceUrls: string[], now: number) {
  const cutoff = now - 30 * 86400000;
  return topics.filter(t => {
    const date = t.publishedAt ? Date.parse(t.publishedAt) : NaN;
    return t.sourceUrl.startsWith("https://") && sourceUrls.includes(t.sourceUrl) && Number.isFinite(date) && date >= cutoff && date <= now;
  }).slice(0, 6);
}export const posterInputSchema = z.object({
  prompt: z.string().trim().min(1).max(4000),
  topic: z.string().trim().min(1).max(300),
  headline: z.string().max(300),
}).strict();
