import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { listStaffHandoffs } from "@/lib/handoff-notifications.functions";

export function HandoffNotifications({
  staffId,
  open,
  onOpen,
}: {
  staffId: string;
  open: boolean;
  onOpen: () => void;
}) {
  const key = `sales360:handoff-seen:${staffId}`;
  const { data = [] } = useQuery({
    queryKey: ["staff-handoffs", staffId],
    queryFn: () => listStaffHandoffs(),
    refetchInterval: 8000,
    staleTime: 5000,
  });
  useEffect(() => {
    if (!data.length) return;
    let seen: string[];
    try {
      seen = JSON.parse(sessionStorage.getItem(key) ?? "[]");
    } catch {
      seen = [];
    }
    const known = new Set(seen);
    const newRows = data.filter((row) => !known.has(row.id));
    sessionStorage.setItem(
      key,
      JSON.stringify([...new Set([...data.map((row) => row.id), ...seen])].slice(0, 200)),
    );
    for (const row of newRows.slice(0, 3)) toast.info(row.title);
  }, [data, key]);

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Notifications, ${data.length} open WhatsApp handoffs`}
        title="Notifications"
        onClick={onOpen}
        className="relative"
      >
        <Bell />
        {data.length > 0 && (
          <span
            aria-hidden
            className="absolute right-0 top-0 rounded-full bg-primary px-1 text-[10px] text-primary-foreground"
          >
            {data.length}
          </span>
        )}
      </Button>
      {open && data.length > 0 && (
        <div className="sr-only" aria-live="polite">
          {data.length} open WhatsApp handoffs
        </div>
      )}
    </>
  );
}

export function OpenHandoffs({ staffId, onClose }: { staffId: string; onClose: () => void }) {
  const { data = [], isError } = useQuery({
    queryKey: ["staff-handoffs", staffId],
    queryFn: () => listStaffHandoffs(),
    staleTime: 5000,
  });
  if (isError) return <p className="text-sm text-destructive">Could not load WhatsApp handoffs.</p>;
  if (!data.length) return null;
  return (
    <section aria-label="Open WhatsApp handoffs" className="space-y-2">
      {data.map((row) => (
        <Link
          key={row.id}
          to="/modules/$module"
          params={{ module: "tasks" }}
          search={{ q: row.reference }}
          onClick={onClose}
          className="block rounded-md border p-3 text-sm"
        >
          <span className="block font-semibold">{row.title}</span>
          <span className="text-xs text-muted-foreground">
            {row.owner_name} · {new Date(row.created_at).toLocaleString("en-IN")}
          </span>
        </Link>
      ))}
    </section>
  );
}
