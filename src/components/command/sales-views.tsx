import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Sparkles,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { type CommandRecord } from "@/lib/command-model";
import { detailsOf, statuses, text } from "@/lib/sales-model";
import { dayKey, monthGrid, openingMonth } from "@/lib/calendar-model";

const initials = (s: string) =>
  s
    .split(/\s+/)
    .filter((w) => /[a-z0-9]/i.test(w[0] ?? ""))
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "–";
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const tone = (status: string) =>
  ["Confirmed", "Completed"].includes(status)
    ? "good"
    : ["Cancelled", "No-show", "Overdue"].includes(status)
      ? "bad"
      : "wait";

export function AppointmentCalendar({
  rows,
  onOpen,
  onCustomer,
}: {
  rows: CommandRecord[];
  onOpen: (r: CommandRecord) => void;
  onCustomer: (r: CommandRecord) => void;
}) {
  const [view, setView] = useState(() =>
    openingMonth(
      rows.map((r) => r.due_at),
      new Date(),
    ),
  );
  const [day, setDay] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const grid = useMemo(() => monthGrid(view.year, view.month), [view]);
  const byDay = useMemo(() => {
    const map = new Map<string, CommandRecord[]>();
    for (const r of rows) {
      if (!r.due_at) continue;
      const k = dayKey(new Date(r.due_at));
      map.set(k, [...(map.get(k) ?? []), r]);
    }
    for (const list of map.values())
      list.sort((a, b) => (a.due_at ?? "").localeCompare(b.due_at ?? ""));
    return map;
  }, [rows]);
  const monthRows = grid.filter((c) => c.inMonth).flatMap((c) => byDay.get(c.key) ?? []);
  const unscheduled = rows.filter((r) => !r.due_at);
  const list = day
    ? (byDay.get(day) ?? [])
    : [...rows].sort((a, b) => (a.due_at ?? "9").localeCompare(b.due_at ?? "9"));
  const current = list.find((r) => r.id === picked) ?? list[0];
  const today = dayKey(new Date());
  const label = new Date(view.year, view.month, 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
  const move = (by: number) => {
    const d = new Date(view.year, view.month + by, 1);
    setView({ year: d.getFullYear(), month: d.getMonth() });
    setDay(null);
  };
  const pick = (r: CommandRecord) => {
    setPicked(r.id);
    if (r.due_at) {
      const d = new Date(r.due_at);
      setView({ year: d.getFullYear(), month: d.getMonth() });
    }
  };
  const groups = (["good", "wait", "bad"] as const).map((t) => ({
    t,
    label: t === "good" ? "Confirmed / done" : t === "wait" ? "Awaiting" : "Cancelled / missed",
    n: monthRows.filter((r) => tone(r.status) === t).length,
  }));
  const d = current ? detailsOf(current) : {};
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,250px)_minmax(0,1fr)_minmax(0,280px)]">
      <aside className="order-2 min-w-0 xl:order-1" aria-label="Appointment list">
        <div className="mb-3 flex items-center justify-between gap-2 px-1 text-xs">
          <strong>
            {day
              ? new Date(`${day}T00:00`).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "long",
                })
              : "All appointments"}{" "}
            <span className="text-muted-foreground">({list.length})</span>
          </strong>
          {day && (
            <Button variant="link" className="h-auto p-0 text-xs" onClick={() => setDay(null)}>
              Show all
            </Button>
          )}
        </div>
        <div className="space-y-3 xl:max-h-[640px] xl:overflow-y-auto xl:pr-1">
          {list.map((r) => (
            <button
              type="button"
              key={r.id}
              aria-pressed={current?.id === r.id}
              onClick={() => pick(r)}
              className={`panel block w-full p-4 text-left transition ${current?.id === r.id ? "ring-2 ring-primary" : ""}`}
            >
              <span className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-primary">
                  {initials(r.company ?? r.title)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{r.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {r.company ?? "Customer not recorded"}
                  </span>
                </span>
              </span>
              <span className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {r.due_at ? `${longDate(r.due_at)}, ${time(r.due_at)}` : "Not scheduled"}
                </span>
              </span>
              <span className={`cal-bar ${tone(r.status)} mt-3`} aria-hidden />
              <span className="mt-2 block text-xs">{r.status}</span>
            </button>
          ))}
          {!list.length && (
            <p className="panel p-6 text-center text-xs text-muted-foreground">
              {day ? "No appointments on this day." : "No appointments match these filters."}
            </p>
          )}
        </div>
      </aside>

      <section className="panel order-1 min-w-0 p-4 sm:p-5 xl:order-2" aria-label="Month calendar">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">{label}</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {monthRows.length} appointment{monthRows.length === 1 ? "" : "s"} this month
              {unscheduled.length ? `, ${unscheduled.length} not scheduled` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const n = new Date();
                setView({ year: n.getFullYear(), month: n.getMonth() });
                setDay(today);
              }}
            >
              Today
            </Button>
            <Button
              size="icon"
              variant="outline"
              aria-label="Previous month"
              onClick={() => move(-1)}
            >
              <ChevronLeft />
            </Button>
            <Button size="icon" variant="outline" aria-label="Next month" onClick={() => move(1)}>
              <ChevronRight />
            </Button>
          </div>
        </div>
        <div className="mb-4 grid grid-cols-3 gap-2">
          {groups.map((g) => (
            <div key={g.t} className="min-w-0">
              <p className="mb-1 truncate text-xs text-muted-foreground">{g.label}</p>
              <div className={`cal-pill ${g.t}`}>{g.n}</div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground sm:gap-1.5">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w, i) => (
            <div key={w} className={`pb-1 ${i > 4 ? "text-destructive" : ""}`}>
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {grid.map((c) => {
            const items = byDay.get(c.key) ?? [];
            return (
              <button
                type="button"
                key={c.key}
                aria-label={`${new Date(`${c.key}T00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}, ${items.length} appointment${items.length === 1 ? "" : "s"}`}
                aria-pressed={day === c.key}
                onClick={() => {
                  setDay(day === c.key ? null : c.key);
                  setPicked(items[0]?.id ?? null);
                }}
                className={`cal-cell ${c.inMonth ? "" : "out"} ${c.weekend ? "weekend" : ""} ${c.key === today ? "today" : ""} ${day === c.key ? "selected" : ""}`}
              >
                <span className="cal-num">{c.day}</span>
                <span className="mt-auto hidden w-full space-y-1 sm:block">
                  {items.slice(0, 2).map((r) => (
                    <span key={r.id} title={r.title} className={`cal-chip ${tone(r.status)}`}>
                      {r.due_at ? time(r.due_at) : ""}
                      <span className="hidden 2xl:inline"> {r.title}</span>
                    </span>
                  ))}
                  {items.length > 2 && (
                    <span className="block text-left text-[11px] text-muted-foreground">
                      +{items.length - 2} more
                    </span>
                  )}
                </span>
                {items.length > 0 && (
                  <span className="mt-auto flex gap-0.5 sm:hidden">
                    {items.slice(0, 3).map((r) => (
                      <span key={r.id} className={`cal-dot ${tone(r.status)}`} />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <aside className="panel order-3 min-w-0 overflow-hidden" aria-label="Appointment details">
        {current ? (
          <>
            <div className="cal-hero px-5 pt-6 pb-5 text-center">
              <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-card text-lg font-semibold text-primary shadow-sm">
                {initials(current.company ?? current.title)}
              </span>
              <h3 className="mt-3 text-base font-semibold [overflow-wrap:anywhere]">
                {current.title}
              </h3>
              <Button
                variant="link"
                className="h-auto max-w-full whitespace-normal p-0 text-xs"
                onClick={() => onCustomer(current)}
              >
                {current.company ?? "Customer not recorded"}
              </Button>
              <p className="mt-2">
                <span className={`status-badge ${tone(current.status) === "good" ? "good" : ""}`}>
                  {current.status}
                </span>
              </p>
            </div>
            <div className="space-y-5 p-5">
              <div>
                <h4 className="mb-3 text-xs font-semibold">Schedule</h4>
                <dl className="space-y-3 text-xs">
                  {(
                    [
                      [
                        CalendarDays,
                        "Date",
                        current.due_at ? longDate(current.due_at) : "Not scheduled",
                      ],
                      [
                        Clock,
                        "Time",
                        current.due_at
                          ? `${time(current.due_at)} · ${text(d["duration"], "—")} min`
                          : "—",
                      ],
                      [MapPin, "Location", text(d["location"], "Not recorded")],
                      [UserRound, "Owner", current.owner_name],
                    ] as const
                  ).map(([Icon, k, v]) => (
                    <div key={k} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2">
                      <Icon size={14} className="mt-0.5 text-muted-foreground" />
                      <div className="flex flex-wrap justify-between gap-x-3">
                        <dt className="text-muted-foreground">{k}</dt>
                        <dd className="text-right [overflow-wrap:anywhere]">{v}</dd>
                      </div>
                    </div>
                  ))}
                </dl>
              </div>
              <div>
                <h4 className="mb-3 text-xs font-semibold">Details</h4>
                <dl className="space-y-3 text-xs">
                  {[
                    ["Type", text(d["appointment_type"], "Not recorded")],
                    ["Timezone", text(d["timezone"], "Not recorded")],
                    ["Reminders", text(d["reminder_status"], "Not recorded")],
                    ["Next action", current.next_action ?? "—"],
                  ].map(([k, v]) => (
                    <div key={k} className="flex flex-wrap justify-between gap-x-3">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="text-right [overflow-wrap:anywhere]">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <Button className="w-full" size="sm" onClick={() => onOpen(current)}>
                Open appointment
                <ArrowUpRight />
              </Button>
              <p className="truncate text-center text-[11px] text-muted-foreground">
                {current.reference}
              </p>
            </div>
          </>
        ) : (
          <p className="p-8 text-center text-xs text-muted-foreground">
            Select a date or an appointment to see its details.
          </p>
        )}
      </aside>
    </div>
  );
}

const priorityTone = (p: string) =>
  /high|urgent/i.test(p) ? "bad" : /medium/i.test(p) ? "wait" : "calm";

export function TaskBoard({
  rows,
  canMove,
  moving = {},
  onOpen,
  onMove,
}: {
  rows: CommandRecord[];
  canMove: boolean;
  moving?: Record<string, string>;
  onOpen: (r: CommandRecord) => void;
  onMove: (r: CommandRecord, status: string) => void;
}) {
  const [over, setOver] = useState("");
  const extra = [...new Set(rows.map((r) => r.status))].filter(
    (s) => !(statuses["tasks"] ?? []).includes(s),
  );
  const cols = [...extra, ...(statuses["tasks"] ?? [])];
  const now = Date.now();
  return (
    <div className="overflow-x-auto pb-4">
      <div className="task-track">
        {cols.map((status) => {
          const cards = rows.filter((r) => (moving[r.id] ?? r.status) === status);
          const droppable = canMove && (statuses["tasks"] ?? []).includes(status);
          return (
            <section
              key={status}
              aria-label={`${status} tasks`}
              data-status={status}
              className={`task-col ${over === status ? "over" : ""}`}
              onDragOver={(e) => {
                if (!droppable) return;
                e.preventDefault();
                setOver(status);
              }}
              onDragLeave={() => setOver("")}
              onDrop={(e) => {
                setOver("");
                const r = rows.find((x) => x.id === e.dataTransfer.getData("text/plain"));
                if (r && droppable && !moving[r.id] && r.status !== status) onMove(r, status);
              }}
            >
              <header className="mb-3 flex items-center gap-2 px-1">
                <span className="task-dot" />
                <h2 className="text-xs font-semibold">{status}</h2>
                <span className="ml-auto rounded-full bg-card px-2 py-0.5 text-xs text-muted-foreground">
                  {cards.length}
                </span>
              </header>
              <div className="space-y-3">
                {cards.map((r) => {
                  const d = detailsOf(r);
                  const late =
                    !!r.due_at &&
                    new Date(r.due_at).getTime() < now &&
                    !["Completed", "Cancelled"].includes(r.status);
                  const priority = text(d["priority"], "");
                  return (
                    <article
                      key={r.id}
                      draggable={canMove && !moving[r.id]}
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", r.id)}
                      className={`panel p-3.5 ${canMove ? "cursor-grab" : ""}`}
                    >
                      <div className="mb-2 flex flex-wrap items-center gap-1.5">
                        {priority && (
                          <span className={["High","Urgent","Critical"].includes(priority) ? "command-high-priority" : "task-chip "+priorityTone(priority)}>{priority}</span>
                        )}
                        {text(d["task_type"], "") && (
                          <span className="task-chip">{text(d["task_type"])}</span>
                        )}
                        {r.is_ai && (
                          <span className="task-chip ai">
                            <Sparkles size={10} />
                            AI
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="block w-full text-left text-sm font-semibold leading-5 [overflow-wrap:anywhere] hover:text-primary"
                        onClick={() => onOpen(r)}
                      >
                        {r.title}
                      </button>
                      <p className="mt-1 truncate text-xs text-muted-foreground">
                        {r.company ?? "Customer not recorded"}
                      </p>
                      {r.next_action && (
                        <p className="mt-2 line-clamp-2 text-xs">{r.next_action}</p>
                      )}
                      <div className="mt-3 flex items-center justify-between gap-2 border-t pt-2.5 text-xs text-muted-foreground">
                        <span
                          className={`flex items-center gap-1 ${late ? "text-destructive" : ""}`}
                        >
                          <Clock size={12} />
                          {r.due_at
                            ? new Date(r.due_at).toLocaleDateString("en-IN", {
                                day: "numeric",
                                month: "short",
                              })
                            : "No due date"}
                        </span>
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate">{r.owner_name}</span>
                          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-[10px] font-semibold text-primary">
                            {initials(r.owner_name)}
                          </span>
                        </span>
                      </div>
                      <p className="mt-2 truncate text-[11px] text-muted-foreground">
                        {r.reference}
                      </p>
                    </article>
                  );
                })}
                {!cards.length && (
                  <p className="rounded-xl border border-dashed px-3 py-8 text-center text-xs text-muted-foreground">
                    {droppable ? "Drop a task here" : "Nothing here"}
                  </p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
