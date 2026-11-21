import { useState } from "react";
import { Facebook, Instagram, Twitter, Linkedin, Youtube, Heart, MessageCircle, Share2, Bookmark, MoreHorizontal, ThumbsUp, Repeat2, Send, Globe, MapPin, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Channel, Account, Media } from "@/lib/social-model";

export const platformIcons = { Facebook, Instagram, Twitter, LinkedIn: Linkedin, YouTube: Youtube, "Google Business": MapPin };
export function SocialPreview({ channel, account, caption, media }: { channel: Channel; account: Account | undefined; caption: string; media: Media[] }) {
  const [expanded, setExpanded] = useState(false);
  const [slide, setSlide] = useState(0);
  const Icon = platformIcons[channel];
  const name = account?.name || "No demo account";
  const handle = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const instagram = channel === "Instagram";
  const youtube = channel === "YouTube";
  const twitter = channel === "Twitter";
  const gbp = channel === "Google Business";
  const limit = instagram ? 125 : channel === "LinkedIn" ? 210 : youtube ? 180 : twitter ? 280 : 500;
  const asset = media[Math.min(slide, media.length - 1)];
  const body = <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{!expanded && caption.length > limit ? `${caption.slice(0, limit)}…` : caption || "No caption yet"}{caption.length > limit && <Button variant="ghost" size="sm" onClick={() => setExpanded(v => !v)}>{expanded ? "Show less" : "more"}</Button>}</p>;
  const image = asset ? <div className="relative overflow-hidden bg-secondary">
    {asset.kind === "video" ? <video className={`w-full object-contain ${youtube ? "aspect-video" : "aspect-[4/5] max-h-96"}`} src={asset.url} poster={asset.cover} controls preload="metadata" aria-label={asset.name}/> : <img className={`w-full object-contain ${youtube ? "aspect-video" : instagram ? "aspect-square" : "max-h-96"}`} src={asset.url} alt={asset.name}/>}
    {media.length > 1 && <div className="flex items-center justify-between gap-2 p-2"><Button size="sm" variant="outline" disabled={slide === 0} onClick={() => setSlide(v => v - 1)}>Previous</Button><span className="text-xs">{slide + 1}/{media.length}</span><Button size="sm" variant="outline" disabled={slide >= media.length - 1} onClick={() => setSlide(v => v + 1)}>Next</Button></div>}
  </div> : youtube || instagram ? <div className={`${youtube ? "aspect-video" : "aspect-square"} flex items-center justify-center bg-secondary text-sm text-muted-foreground`}>{youtube ? "Attach a video to preview" : "Attach a photo or video to preview"}</div> : null;
  const actions = instagram ? [[Heart, "Like"], [MessageCircle, "Comment"], [Send, "Share"], [Bookmark, "Save"]] as const : gbp ? [[Phone, "Call"], [MapPin, "Directions"], [Share2, "Share"]] as const : twitter ? [[MessageCircle, "Reply"], [Repeat2, "Repost"], [Heart, "Like"], [Share2, "Share"]] as const : [[ThumbsUp, "Like"], [MessageCircle, "Comment"], [Share2, "Share"]] as const;
  return <article aria-label={`${channel} post preview`} className="min-w-0 overflow-hidden rounded-lg border bg-card">
    <p className="border-b px-4 py-3 text-xs text-muted-foreground">{channel === "Twitter" ? "X / Twitter" : channel} layout preview, not sent</p>
    {youtube && image}
    <div className="flex min-w-0 items-start gap-3 p-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-primary"><Icon size={21}/></span>
      <div className="min-w-0 flex-1"><h3 className="break-words text-sm font-semibold">{youtube ? caption.split("\n")[0] || "Video title" : name}</h3><p className="mt-1 break-words text-xs text-muted-foreground">{instagram || twitter ? `@${handle}` : youtube ? `${name}, preview` : gbp ? "Business Profile update on Google Search and Maps" : channel === "LinkedIn" ? "Company page, just now" : "Just now"}{channel === "Facebook" && <Globe className="ml-2 inline" size={12}/>}</p></div><MoreHorizontal aria-label="Post menu" size={18}/>
    </div>
    {!instagram && !youtube && <div className="px-4 pb-4">{body}</div>}
    {!youtube && image}
    <div className="p-4">
      <div className="mb-3 flex items-center justify-between gap-3 border-b pb-3 text-muted-foreground">{actions.map(([Action, label]) => <span key={label} className="flex items-center gap-1 text-xs"><Action size={19}/>{!instagram && !twitter && label}</span>)}</div>
      {instagram && <><span className="mb-2 block text-sm font-semibold">{name}</span>{body}</>}
      {youtube && <div className="rounded-lg bg-secondary p-3">{body}</div>}
      {twitter && caption.length > 280 && <p role="status" className="mt-3 text-xs text-warning">{caption.length}/280 characters. Shorten this version for a standard X post.</p>}
      <p className="mt-3 text-xs text-muted-foreground">No engagement figures yet. Final platform rendering may vary.</p>
    </div>
  </article>;
}