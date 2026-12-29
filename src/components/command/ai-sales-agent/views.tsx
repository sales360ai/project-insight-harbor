import { useState, type ReactNode } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Ellipsis,
  LayoutGrid,
  List,
  Search,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AvatarPhoto, Check, Choices, Field, Section } from "./forms";
import {
  availability,
  eventTypes,
  integrations,
  outcomes,
  platforms,
  statuses,
  terminal,
  when,
  zones,
  zonedParts,
  type Agent,
  type Meeting,
  type Settings,
} from "./model";

type Action = { label: string; run: () => void; danger?: boolean };
export function Actions({ label, items }: { label: string; items: Action[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label}>
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((a) => (
          <DropdownMenuItem
            key={a.label}
            onSelect={a.run}
            className={a.danger ? "text-destructive" : undefined}
          >
            {a.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
export function Pill({ children }: { children: string }) {
  const tone = ["Available", "Active", "Completed", "Converted", "Ready"].includes(children)
    ? "bg-success/10 text-success"
    : ["Cancelled", "Failed", "No Show", "Inactive", "Disconnected"].includes(children)
      ? "bg-secondary text-muted-foreground"
      : ["Draft", "Unassigned", "Follow-up Required"].includes(children)
        ? "bg-warning/10 text-warning"
        : "bg-primary/10 text-primary";
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}
    >
      {children}
    </span>
  );
}
export function Empty({ title, description }: { title: string; description: string }) {
  return (
    <div className="grid place-items-center px-5 py-12 text-center">
      <span className="mb-3 grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
        <CalendarDays className="size-5" />
      </span>
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}
function SearchBox({
  label,
  value,
  set,
}: {
  label: string;
  value: string;
  set: (value: string) => void;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-secondary/70 px-3 py-2.5">
      <Search className="size-4 shrink-0 text-muted-foreground" />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        className="min-w-0 flex-1 bg-transparent text-sm outline-none"
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  );
}
function SelectFilter({
  label,
  value,
  change,
  children,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <select
      aria-label={label}
      className="rounded-xl bg-secondary/70 px-3 py-2.5 text-sm"
      value={value}
      onChange={(e) => change(e.target.value)}
    >
      {children}
    </select>
  );
}
function AgentCell({ agent }: { agent?: Agent | undefined }) {
  return agent ? (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <AvatarPhoto avatar={agent.avatar} className="size-7" />
      {agent.name}
    </span>
  ) : (
    <span className="text-muted-foreground">Unassigned</span>
  );
}
const meetingMatch = (m: Meeting, name: string, q: string) =>
  [
    m.id,
    m.title,
    m.customer.name,
    m.customer.company,
    m.customer.email,
    name,
    m.type,
    m.status,
    m.history?.outcome,
  ].some((v) => v?.toLowerCase().includes(q.trim().toLowerCase()));

export function Appointments({
  meetings,
  agents,
  open,
  actions,
}: {
  meetings: Meeting[];
  agents: Agent[];
  open: (meeting: Meeting) => void;
  actions: (meeting: Meeting) => Action[];
}) {
  const [view, setView] = useState("Table");
  const [q, setQ] = useState("");
  const [platform, setPlatform] = useState("");
  const [status, setStatus] = useState("");
  const [agent, setAgent] = useState("");
  const [date, setDate] = useState("");
  const [sort, setSort] = useState("Upcoming first");
  const byId = (id: string) => agents.find((a) => a.id === id);
  const filtered = meetings
    .filter(
      (m) =>
        (!platform || m.platform === platform) &&
        (!status || m.status === status) &&
        (!agent || (agent === "unassigned" ? !m.agentId : m.agentId === agent)) &&
        (!date || m.date === date) &&
        meetingMatch(m, byId(m.agentId)?.name ?? "", q),
    )
    .sort((a, b) => {
      if (sort === "Customer name") return a.customer.name.localeCompare(b.customer.name);
      return (
        (a.date || "9999").concat(a.time).localeCompare((b.date || "9999").concat(b.time)) *
        (sort === "Latest first" ? -1 : 1)
      );
    });
  return (
    <section className="panel p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Appointments</h2>
          <p className="text-sm text-muted-foreground">
            {filtered.length} {filtered.length === 1 ? "appointment" : "appointments"}
          </p>
        </div>
        <div className="flex gap-1 rounded-xl bg-secondary/60 p-1">
          {["Table", "Calendar"].map((v) => (
            <Button
              key={v}
              size="sm"
              variant={view === v ? "outline" : "ghost"}
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              {v === "Table" ? <List /> : <CalendarDays />}
              {v}
            </Button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <SearchBox label="Search appointments" value={q} set={setQ} />
        <SelectFilter label="Filter by platform" value={platform} change={setPlatform}>
          <option value="">All platforms</option>
          {platforms.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </SelectFilter>
        <SelectFilter label="Filter by status" value={status} change={setStatus}>
          <option value="">All statuses</option>
          {statuses.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </SelectFilter>
        <SelectFilter label="Filter by agent" value={agent} change={setAgent}>
          <option value="">All agents</option>
          <option value="unassigned">Unassigned</option>
          {agents.map((a) => (
            <option value={a.id} key={a.id}>
              {a.name}
            </option>
          ))}
        </SelectFilter>
        <input
          type="date"
          aria-label="Filter by meeting date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-xl bg-secondary/70 px-3 py-2.5 text-sm"
        />
        <SelectFilter label="Sort appointments" value={sort} change={setSort}>
          {["Upcoming first", "Latest first", "Customer name"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </SelectFilter>
        {(q || platform || status || agent || date) && (
          <Button
            variant="ghost"
            onClick={() => {
              setQ("");
              setPlatform("");
              setStatus("");
              setAgent("");
              setDate("");
            }}
          >
            Clear filters
          </Button>
        )}
      </div>
      {view === "Calendar" ? (
        <Calendar meetings={filtered} open={open} dateFilter={date} />
      ) : !filtered.length ? (
        <Empty
          title="No matching appointments"
          description="Clear filters or schedule a meeting."
        />
      ) : (
        <div className="overflow-x-auto" tabIndex={0} aria-label="Scrollable appointment table">
          <table className="data-table w-full text-left text-sm">
            <thead>
              <tr>
                {[
                  "Appointment ID",
                  "Customer",
                  "Company",
                  "Contact details",
                  "Agenda",
                  "Platform",
                  "Date",
                  "Time",
                  "Duration",
                  "Agent",
                  "Status",
                  "Actions",
                ].map((h) => (
                  <th key={h} scope="col" className="whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((m) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap text-muted-foreground">{m.id}</td>
                  <td>
                    <button
                      className="text-left font-semibold hover:text-primary"
                      onClick={() => open(m)}
                    >
                      {m.customer.name || "Draft customer"}
                    </button>
                  </td>
                  <td>{m.customer.company || "—"}</td>
                  <td>
                    <span className="block whitespace-nowrap">{m.customer.email || "—"}</span>
                    <span className="whitespace-nowrap text-xs text-muted-foreground">
                      {m.customer.phone}
                    </span>
                  </td>
                  <td className="min-w-44">
                    <p className="font-medium">{m.title || "Untitled draft"}</p>
                    <p className="line-clamp-2 text-xs text-muted-foreground">
                      {m.agenda.filter(Boolean).join(" · ")}
                    </p>
                  </td>
                  <td className="whitespace-nowrap">{m.platform}</td>
                  <td className="whitespace-nowrap">{m.date || "—"}</td>
                  <td className="whitespace-nowrap">
                    {m.date ? m.time : "—"}
                    <span className="block text-xs text-muted-foreground">{m.zone}</span>
                  </td>
                  <td className="whitespace-nowrap">{m.duration} min</td>
                  <td>
                    <AgentCell agent={byId(m.agentId)} />
                  </td>
                  <td>
                    <Pill>{m.status}</Pill>
                  </td>
                  <td>
                    <Actions label={`Actions for ${m.id}`} items={actions(m)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
function Calendar({
  meetings,
  open,
  dateFilter,
}: {
  meetings: Meeting[];
  open: (meeting: Meeting) => void;
  dateFilter: string;
}) {
  const [cursor, setCursor] = useState("");
  const date = new Date(
    (cursor || dateFilter || zonedParts(Date.now(), "Asia/Kolkata").date).slice(0, 7) +
      "-01T00:00:00Z",
  );
  const dateAt = (n: number, monthOffset = 0) =>
    new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + monthOffset, n));
  const first = (date.getUTCDay() + 6) % 7;
  const total = dateAt(0, 1).getUTCDate();
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-semibold">
          {new Intl.DateTimeFormat("en-IN", {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          }).format(date)}
        </h3>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCursor(zonedParts(Date.now(), "Asia/Kolkata").date)}
          >
            Today
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous month"
            onClick={() => setCursor(dateAt(1, -1).toISOString())}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next month"
            onClick={() => setCursor(dateAt(1, 1).toISOString())}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
      <div
        className="overflow-x-auto rounded-xl border"
        aria-label="Scrollable appointment calendar"
        tabIndex={0}
      >
        <div className="grid min-w-[620px] grid-cols-7 gap-px bg-border">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <div className="bg-secondary p-2 text-xs font-medium" key={d}>
              {d}
            </div>
          ))}
          {Array.from({ length: Math.ceil((first + total) / 7) * 7 }, (_, i) => {
            const day = i - first + 1;
            const iso = dateAt(day).toISOString().slice(0, 10);
            return (
              <div
                className={`min-h-24 min-w-0 p-2 ${day <= 0 || day > total ? "bg-secondary" : "bg-card"}`}
                key={iso}
              >
                <p className="mb-1 text-xs text-muted-foreground">{dateAt(day).getUTCDate()}</p>
                {meetings
                  .filter((m) => m.date === iso)
                  .map((m) => (
                    <button
                      key={m.id}
                      title={m.title}
                      className="mb-1 block w-full truncate rounded-lg bg-primary/10 px-1.5 py-1 text-left text-xs text-primary"
                      onClick={() => open(m)}
                    >
                      {m.time} {m.title || "Draft"}
                    </button>
                  ))}
              </div>
            );
          })}
        </div>
      </div>
      {!meetings.some((m) => m.date.startsWith(date.toISOString().slice(0, 7))) && (
        <p className="mt-3 text-sm text-muted-foreground">
          No appointments this month match the filters.
        </p>
      )}
    </div>
  );
}

export function Agents({
  agents,
  meetings,
  open,
  actions,
}: {
  agents: Agent[];
  meetings: Meeting[];
  open: (agent: Agent) => void;
  actions: (agent: Agent) => Action[];
}) {
  const [mode, setMode] = useState("Grid");
  const [q, setQ] = useState("");
  const filtered = agents.filter((a) =>
    [a.name, a.designation, a.specialization, a.language, ...a.additionalLanguages].some((v) =>
      v.toLowerCase().includes(q.trim().toLowerCase()),
    ),
  );
  return (
    <section className="space-y-4">
      <div className="panel flex flex-wrap items-center gap-3 p-4">
        <SearchBox label="Search AI agents" value={q} set={setQ} />
        <div className="flex gap-1 rounded-xl bg-secondary/60 p-1">
          {["Grid", "List"].map((v) => (
            <Button
              key={v}
              size="sm"
              variant={mode === v ? "outline" : "ghost"}
              aria-pressed={mode === v}
              onClick={() => setMode(v)}
            >
              {v === "Grid" ? <LayoutGrid /> : <List />}
              {v}
            </Button>
          ))}
        </div>
      </div>
      {filtered.length ? (
        <div
          className={mode === "Grid" ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-3" : "grid gap-3"}
        >
          {filtered.map((a) => {
            const assigned = meetings.filter((m) => m.agentId === a.id);
            const done = assigned.filter((m) => m.status === "Completed");
            const converted = done.filter((m) => m.history?.outcome === "Converted").length;
            return (
              <article
                className={`panel p-5 ${mode === "List" ? "lg:grid lg:grid-cols-[1fr_1fr_auto] lg:items-center lg:gap-5" : ""}`}
                key={a.id}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <AvatarPhoto avatar={a.avatar} className="size-14" />
                  <div className="min-w-0 flex-1">
                    <button
                      className="block text-left text-base font-bold hover:text-primary"
                      onClick={() => open(a)}
                    >
                      {a.name || "Untitled agent"}
                    </button>
                    <p className="text-sm text-muted-foreground">
                      {a.designation || "Draft profile"}
                    </p>
                  </div>
                  <Actions label={`Actions for ${a.name || "draft agent"}`} items={actions(a)} />
                </div>
                <div className="my-3 space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <Pill>{a.draft ? "Draft" : availability(a, meetings)}</Pill>
                    {!a.draft && a.active && <Pill>Active</Pill>}
                  </div>
                  <p className="text-sm">{a.specialization}</p>
                  <p className="text-xs text-muted-foreground">
                    {[a.language, ...a.additionalLanguages].join(" · ")}
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-secondary/60 p-3 text-xs text-muted-foreground">
                  {[
                    [done.length, "Completed"],
                    [assigned.length, "Assigned"],
                    [
                      done.length ? Math.round((100 * converted) / done.length) + "%" : "—",
                      "Conversion",
                    ],
                  ].map(([n, title]) => (
                    <div key={title}>
                      <strong className="block text-base text-foreground">{n}</strong>
                      {title}
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="panel p-4">
          <Empty
            title="No AI agents found"
            description="Try a different search or create an agent."
          />
        </div>
      )}
    </section>
  );
}

export function History({
  meetings,
  agents,
  open,
}: {
  meetings: Meeting[];
  agents: Agent[];
  open: (meeting: Meeting, section?: string | undefined) => void;
}) {
  const [q, setQ] = useState("");
  const [outcome, setOutcome] = useState("");
  const [sort, setSort] = useState("Newest first");
  const results = meetings
    .filter(
      (m) =>
        terminal(m.status) &&
        (!outcome || m.history?.outcome === outcome) &&
        meetingMatch(m, agents.find((a) => a.id === m.agentId)?.name ?? "", q),
    )
    .sort(
      (a, b) =>
        (a.date + a.time).localeCompare(b.date + b.time) * (sort === "Newest first" ? -1 : 1),
    );
  return (
    <section className="panel p-4 sm:p-6 space-y-4">
      <h2 className="text-lg font-semibold">Meeting history</h2>
      <div className="flex flex-wrap gap-2">
        <SearchBox label="Search meeting history" value={q} set={setQ} />
        <SelectFilter label="Filter by outcome" value={outcome} change={setOutcome}>
          <option value="">All outcomes</option>
          {outcomes.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </SelectFilter>
        <SelectFilter label="Sort history" value={sort} change={setSort}>
          <option>Newest first</option>
          <option>Oldest first</option>
        </SelectFilter>
      </div>
      {results.length ? (
        <div className="overflow-x-auto" tabIndex={0} aria-label="Scrollable meeting history">
          <table className="data-table w-full text-left text-sm">
            <thead>
              <tr>
                {[
                  "Meeting",
                  "Customer",
                  "Assigned agent",
                  "Date and time",
                  "Platform",
                  "Actual duration",
                  "Outcome",
                  "Lead status",
                  "Follow-up",
                  "Actions",
                ].map((label) => (
                  <th key={label} scope="col" className="whitespace-nowrap">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {results.map((m) => (
                <tr key={m.id}>
                  <td>
                    <button
                      className="text-left font-semibold hover:text-primary"
                      onClick={() => open(m)}
                    >
                      {m.title}
                    </button>
                  </td>
                  <td>{m.customer.name}</td>
                  <td>
                    <AgentCell agent={agents.find((a) => a.id === m.agentId)} />
                  </td>
                  <td className="whitespace-nowrap">{when(m)}</td>
                  <td>{m.platform}</td>
                  <td>{m.history ? m.history.duration + " min" : "—"}</td>
                  <td>
                    <Pill>{m.history?.outcome ?? m.status}</Pill>
                  </td>
                  <td>{m.history?.lead ?? "—"}</td>
                  <td>{m.history ? (m.history.followUp ? "Required" : "No") : "—"}</td>
                  <td>
                    <Actions
                      label={`History actions for ${m.id}`}
                      items={[
                        { label: "View details", run: () => open(m) },
                        ...(m.history
                          ? ["Summary", "Transcript", "Recording"].map((section) => ({
                              label: "View " + section.toLowerCase(),
                              run: () => open(m, section),
                            }))
                          : []),
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty
          title="No matching meetings"
          description="Change filters or finish a simulated meeting."
        />
      )}
    </section>
  );
}

export function Preferences({
  settings,
  save,
  configure,
}: {
  settings: Settings;
  save: (value: Settings) => void;
  configure: (name: string) => void;
}) {
  const [value, setValue] = useState(settings);
  const [error, setError] = useState("");
  const set = <K extends keyof Settings>(key: K, val: Settings[K]) =>
    setValue((v) => ({ ...v, [key]: val }));
  return (
    <div className="space-y-4">
      <section className="panel space-y-5 p-5 sm:p-6">
        <Section title="Meeting preferences">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Field
              label="Default platform"
              value={value.platform}
              options={platforms}
              onChange={(v) => set("platform", v as Settings["platform"])}
            />
            <Field
              label="Default duration (minutes)"
              value={value.duration}
              type="number"
              min={5}
              max={180}
              onChange={(v) => set("duration", Number(v))}
            />
            <Field
              label="Default time zone"
              value={value.zone}
              options={zones}
              onChange={(v) => set("zone", v)}
            />
            <Field
              label="Join before scheduled time (minutes)"
              value={value.joinEarly}
              type="number"
              min={0}
              max={30}
              onChange={(v) => set("joinEarly", Number(v))}
            />
            <Field
              label="Meeting reminders"
              value={value.reminder}
              options={[
                "Off",
                "15 minutes before",
                "30 minutes before",
                "1 hour before",
                "1 day before",
              ]}
              onChange={(v) => set("reminder", v)}
            />
            <Check
              label="Auto-join scheduled meetings in a future integration"
              value={value.autoJoin}
              onChange={(v) => set("autoJoin", v)}
            />
          </div>
        </Section>
        <Section title="Agent assignment rules">
          <Field
            label="Assignment rule"
            value={value.rule}
            options={["Manual", "Automatic", "Round-robin", "Availability", "Specialization"]}
            onChange={(v) => set("rule", v as Settings["rule"])}
          />
        </Section>
        <Section title="Notifications">
          <Choices
            labels={[
              "Upcoming meeting",
              "Meeting completed",
              "Meeting failed",
              "Customer no-show",
              "Human intervention",
            ]}
            selected={value.notifications}
            onChange={(v) => set("notifications", v)}
          />
        </Section>
        <Section title="Webhook event preferences">
          <Choices labels={eventTypes} selected={value.events} onChange={(v) => set("events", v)} />
        </Section>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button
          onClick={() => {
            if (
              value.duration < 5 ||
              value.duration > 180 ||
              value.joinEarly < 0 ||
              value.joinEarly > 30
            ) {
              setError("Set duration to 5–180 minutes and early join to 0–30 minutes.");
              return;
            }
            setError("");
            save({ ...value, integrationNotes: settings.integrationNotes });
          }}
        >
          Save preferences
        </Button>
      </section>
      <section className="panel space-y-4 p-5 sm:p-6">
        <h2 className="text-lg font-semibold">Future integrations</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {integrations.map(
            ([name, purpose]) =>
              name && (
                <article key={name} className="rounded-xl border p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">{name}</h3>
                    <Pill>Disconnected</Pill>
                  </div>
                  <p className="mb-3 text-sm text-muted-foreground">{purpose}</p>
                  <Button size="sm" variant="outline" onClick={() => configure(name)}>
                    Configure<span className="sr-only"> {name}</span>
                  </Button>
                </article>
              ),
          )}
        </div>
      </section>
    </div>
  );
}
export function UpcomingRow({
  meeting,
  agent,
  open,
  actions,
}: {
  meeting: Meeting;
  agent?: Agent | undefined;
  open: () => void;
  actions: Action[];
}) {
  return (
    <div className="grid gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
      <div className="min-w-0">
        <button onClick={open} className="text-left font-semibold hover:text-primary">
          {meeting.title}
        </button>
        <p className="mt-1 text-sm text-muted-foreground">
          {meeting.customer.name} · {meeting.customer.company}
        </p>
        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
          {meeting.agenda.filter(Boolean).join(" · ")}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <Clock3 className="size-3.5" />
            {when(meeting)}
          </span>
          <span className="flex items-center gap-1">
            <Video className="size-3.5" />
            {meeting.platform}
          </span>
          <AgentCell agent={agent} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Pill>{meeting.status}</Pill>
        <Actions label={`Actions for ${meeting.id}`} items={actions} />
      </div>
    </div>
  );
}
