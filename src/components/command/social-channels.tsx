import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { listSocialAccounts, startSocialConnect, type LiveChannels } from "@/lib/social-connect.functions";
import { channelPlatform, gateMessage } from "@/lib/social-connect-model";
import type { Channel } from "@/lib/social-model";

type Live = { phase: "idle" | "loading" | "done"; data: LiveChannels | null; checkedAt: string };
const setupText = "Server setup required: the Zernio key and profile are not configured on the server, so live status and connecting are unavailable.";

/** Live provider status for signed-in staff. Reads only when the Channels tab is open; the demo never calls it. */
export function useLiveChannels(staff: boolean, active: boolean) {
  const listFn = useServerFn(listSocialAccounts);
  const connectFn = useServerFn(startSocialConnect);
  const [live, setLive] = useState<Live>({ phase: "idle", data: null, checkedAt: "" });
  const [connecting, setConnecting] = useState<Channel | null>(null);
  const [connectError, setConnectError] = useState("");
  const run = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++run.current;
    setLive((l) => ({ ...l, phase: "loading" }));
    let data: LiveChannels;
    try { data = await listFn(); } catch { data = { state: "failed", accounts: [], gate: "admin" }; }
    if (run.current === id) setLive({ phase: "done", data, checkedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
  }, [listFn]);
  useEffect(() => {
    if (staff && active) void refresh();
    if (!staff) { run.current += 1; setLive({ phase: "idle", data: null, checkedAt: "" }); setConnectError(""); }
  }, [staff, active, refresh]);
  const connect = async (c: Channel) => {
    if (connecting) return;
    setConnecting(c); setConnectError("");
    try {
      const r = await connectFn({ data: { platform: channelPlatform[c] } });
      if (r.ok) { window.location.assign(r.url); return; }
      setConnectError(r.reason === "setup" ? setupText : r.reason === "failed" ? `Could not start the ${c} connection. Nothing was connected. Try again.` : gateMessage[r.reason]);
    } catch { setConnectError(`Could not start the ${c} connection. Nothing was connected. Try again.`); }
    setConnecting(null);
  };
  return { live, refresh, connect, connecting, connectError };
}
type LiveState = ReturnType<typeof useLiveChannels>;

export function LiveChannelsSummary({ staff, s }: { staff: boolean; s: LiveState }) {
  if (!staff) return <p className="panel p-5 text-sm text-muted-foreground">Live account status is shown to signed-in staff. This demo makes no provider calls; the links below are reference information only.</p>;
  const d = s.live.data;
  const connected = d?.accounts.filter((a) => a.state === "Connected").length ?? 0;
  return (
    <section className="panel space-y-3 p-5" aria-label="Live account connection">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold">Live account connection (Zernio)</h2>
        <Button variant="outline" disabled={s.live.phase === "loading"} onClick={() => void s.refresh()}><RefreshCw /> {s.live.phase === "loading" ? "Checking…" : "Refresh"}</Button>
      </div>
      {s.live.phase !== "done" && <p role="status" className="text-sm text-muted-foreground">Checking live account status…</p>}
      {s.live.phase === "done" && d?.state === "ready" && <p role="status" className="text-sm">{d.accounts.length ? `Read from Zernio at ${s.live.checkedAt}: ${connected} connected, ${d.accounts.length - connected} needing reconnection.` : `Read from Zernio at ${s.live.checkedAt}: no accounts are connected to this profile.`}</p>}
      {s.live.phase === "done" && d?.state === "setup_required" && <p role="status" className="rounded-md border bg-warning-soft p-3 text-sm text-warning">{setupText}</p>}
      {s.live.phase === "done" && d?.state === "failed" && <p role="alert" className="rounded-md border border-danger/30 bg-danger-soft p-3 text-sm text-danger">Could not read live account status from Zernio. This is a failed read, not an empty account list. Refresh to try again.</p>}
      {s.live.phase === "done" && d?.state === "denied" && <p role="alert" className="rounded-md border border-danger/30 bg-danger-soft p-3 text-sm text-danger">You do not have permission to view live channel status.</p>}
      {s.live.phase === "done" && d && d.state !== "denied" && d.gate !== "ok" && <p className="text-xs text-muted-foreground">{gateMessage[d.gate]}</p>}
      {s.connectError && <p role="alert" className="text-sm text-danger">{s.connectError}</p>}
      <p className="text-xs text-muted-foreground">Connecting opens the platform's sign-in. The Posting tab supports live Facebook text posts when a single connected Page is available.</p>
    </section>
  );
}

export function LiveChannelStatus({ channel, s }: { channel: Channel; s: LiveState }) {
  const d = s.live.phase === "done" ? s.live.data : null;
  const mine = d?.state === "ready" ? d.accounts.filter((a) => a.platform === channelPlatform[channel]) : [];
  const usable = d?.state === "ready" && d.gate === "ok";
  return (
    <div className="mb-5 rounded-md border bg-secondary p-4">
      <p className="text-xs font-semibold uppercase text-muted-foreground">Live connection</p>
      {!d && <p className="mt-2 text-sm text-muted-foreground">Checking…</p>}
      {d && d.state !== "ready" && <p className="mt-2 text-sm text-muted-foreground">Status unavailable</p>}
      {d?.state === "ready" && !mine.length && <p className="mt-2 text-sm">Not connected</p>}
      {mine.map((a, i) => (
        <p key={i} className="mt-2 flex flex-wrap items-center gap-2 text-sm"><span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{a.label}</span><span className="status-chip bg-background">{a.state}</span></p>
      ))}
      <Button className="mt-3" size="sm" disabled={!usable || s.connecting !== null} onClick={() => void s.connect(channel)}>
        {s.connecting === channel ? "Opening sign-in…" : mine.length ? `Reconnect ${channel}` : `Connect ${channel}`}
      </Button>
    </div>
  );
}
