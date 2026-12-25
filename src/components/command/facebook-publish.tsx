import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { publishFacebookFromCommandCentre } from "@/lib/social-connect.functions";

export function FacebookPublish({ page, caption, hasMedia }: { page: string; caption: string; hasMedia: boolean }) {
  const publish = useServerFn(publishFacebookFromCommandCentre);
  const [review, setReview] = useState<{ page: string; content: string } | null>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof publish>> | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const content = caption.trim();

  async function submit() {
    if (!review || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      setResult(await publish({ data: review }));
    } catch {
      setResult({ state: "unconfirmed" });
    } finally {
      submitting.current = false;
      setBusy(false);
      setReview(null);
    }
  }

  return (
    <div className="space-y-3 border-t pt-4">
      <p className="text-sm">Facebook Page: <strong>{page}</strong></p>
      {hasMedia && <p className="text-sm">Live Facebook publishing supports text. Detach media to publish this caption.</p>}
      <Button disabled={hasMedia || !content || content.length > 5000 || busy} onClick={() => {
        setResult(null);
        setReview({ page, content });
      }}>Publish to Facebook</Button>
      {result && (
        <p role="status" className="text-sm">
          {result.state === "published" ? (
            <>Published on Facebook. <a href={result.url} target="_blank" rel="noreferrer" className="underline">Open Facebook post</a></>
          ) : result.state === "unconfirmed" || result.state === "duplicate" ? (
            "A new post was not confirmed. Check the Facebook Page before retrying."
          ) : result.state === "denied" ? (
            "Sign in as a Super Admin with two-step verification to publish."
          ) : result.state === "unavailable" ? (
            "Zernio could not verify this Facebook Page. Refresh the connection before publishing."
          ) : "Zernio rejected the publish request. Check the Page’s publishing permission in Zernio."}
        </p>
      )}
      <Dialog open={!!review} onOpenChange={(open) => { if (!open && !busy) setReview(null); }}>
        <DialogContent>
          <DialogTitle>Publish a public Facebook post</DialogTitle>
          <DialogDescription>Send this text to {review?.page} through Zernio.</DialogDescription>
          <p className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words text-sm">{review?.content}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setReview(null)}>Cancel</Button>
            <Button disabled={busy} onClick={() => void submit()}>{busy ? "Publishing…" : "Publish now"}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
