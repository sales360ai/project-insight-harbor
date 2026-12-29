import { useState } from "react";
import {
  Activity,
  Bot,
  CalendarDays,
  CheckCircle2,
  CirclePlay,
  Plus,
  TrendingUp,
  Users,
  Video,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWorkspace } from "../workspace";
import { CommandShell } from "../shell";
import { AgentWizard, AvatarPhoto, Field, MeetingWizard, Section } from "./forms";
import { Assignment, LiveMeeting, MeetingDetails, Modal, Profile, Timeline } from "./details";
import {
  assignmentIssue,
  availability,
  defaults,
  mockData,
  newAgent,
  newMeeting,
  terminal,
  upcoming,
  when,
  zonedParts,
  type Agent,
  type Meeting,
  type Settings,
} from "./model";
import { Agents, Appointments, Empty, History, Pill, Preferences, UpcomingRow } from "./views";

type Surface =
  | { kind: "agent-form"; agent: Agent }
  | { kind: "meeting-form"; meeting: Meeting }
  | { kind: "meeting"; id: string; section?: string | undefined }
  | { kind: "profile" | "avatar" | "delete" | "agent-assign"; id: string }
  | { kind: "assignment" | "live" | "cancel"; id: string }
  | { kind: "integration"; name: string }
  | null;

const tabs = ["Overview", "Appointments", "AI Agents", "Meeting History", "Settings"];
const timeLabel = (line: string) => {
  const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" }).format(
    Date.now(),
  );
  return time + " · " + line;
};
const newId = (type: "AG" | "MTG") => type + "-" + crypto.randomUUID().slice(0, 8).toUpperCase();

export function AiSalesAgentPage() {
  const { workspace } = useWorkspace();
  const [{ agents: initialAgents, meetings: initialMeetings }] = useState(() => mockData());
  const [agents, setAgents] = useState<Agent[]>(initialAgents);
  const [meetings, setMeetings] = useState<Meeting[]>(initialMeetings);
  const [settings, setSettings] = useState(defaults);
  const [tab, setTab] = useState("Overview");
  const [surface, setSurface] = useState<Surface>(null);
  const [note, setNote] = useState("");
  const [activity, setActivity] = useState([
    "Arjun Mehta completed the Kinfolk Home pilot review · Converted",
    "Ananya Sen was assigned the Northstar Health consultation",
    "The Harbour & Finch retail demo was moved to the morning",
  ]);

  const roster = agents.filter((a) => !a.archived);
  const active = roster.filter((a) => a.active && !a.draft);
  const queued = meetings
    .filter(upcoming)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const complete = meetings.filter((m) => m.status === "Completed");
  const inProgress = meetings.filter((m) => m.status === "In Progress");
  const converted = complete.filter((m) => m.history?.outcome === "Converted").length;
  const staffAgents = roster.filter((a) => !a.draft);
  const close = () => setSurface(null);
  const findAgent = (id: string) => agents.find((a) => a.id === id);
  function notify(text: string) {
    setActivity((list) => [timeLabel(text), ...list].slice(0, 24));
    toast.success(text);
  }
  function meetingDetails(m: Meeting, section?: string | undefined) {
    setSurface({ kind: "meeting", id: m.id, section });
  }
  function meetingForm(agentId = "", instant = false) {
    const value = newMeeting(settings, agentId, instant);
    const selected = findAgent(agentId);
    setSurface({
      kind: "meeting-form",
      meeting: selected
        ? { ...value, language: selected.language, duration: selected.duration }
        : value,
    });
  }
  function updateMeeting(id: string, patch: Partial<Meeting>, message: string) {
    setMeetings((list) =>
      list.map((m) =>
        m.id === id ? { ...m, ...patch, activity: [timeLabel(message), ...m.activity] } : m,
      ),
    );
    notify(message);
  }
  function start(meeting: Meeting) {
    const agent = findAgent(meeting.agentId);
    if (meeting.status === "In Progress") {
      setSurface({ kind: "live", id: meeting.id });
      return;
    }
    if (!agent) {
      toast.error("Assign an AI agent before starting this meeting.");
      setSurface({ kind: "assignment", id: meeting.id });
      return;
    }
    const issue = assignmentIssue({ ...meeting, mode: "Instant" }, agent, meetings);
    if (issue) {
      toast.error(issue);
      return;
    }
    updateMeeting(
      meeting.id,
      { status: "In Progress", startedAt: Date.now() },
      "Meeting simulation started.",
    );
    setSurface({ kind: "live", id: meeting.id });
  }
  function saveMeeting(value: Meeting, draft: boolean) {
    const now = Date.now();
    const instant = value.mode === "Instant" && !draft;
    const parts = instant ? zonedParts(now, value.zone) : null;
    const previous = meetings.find((m) => m.id === value.id);
    const changedTime =
      previous?.date &&
      (previous.date !== value.date ||
        previous.time !== value.time ||
        previous.zone !== value.zone);
    const status = draft
      ? "Draft"
      : instant
        ? "In Progress"
        : !value.agentId
          ? "Unassigned"
          : changedTime
            ? "Rescheduled"
            : "Scheduled";
    const message = draft
      ? "Meeting draft saved."
      : instant
        ? "Meeting simulation started."
        : changedTime
          ? "Meeting rescheduled."
          : "Meeting added to the schedule.";
    const saved: Meeting = {
      ...value,
      id: value.id || newId("MTG"),
      status,
      startedAt: instant ? now : undefined,
      date: parts?.date ?? value.date,
      time: parts?.time ?? value.time,
      title: value.title.trim(),
      agenda: value.agenda.map((a) => a.trim()).filter(Boolean),
      activity: [timeLabel(message), ...value.activity],
    };
    setMeetings((list) =>
      value.id ? list.map((m) => (m.id === value.id ? saved : m)) : [saved, ...list],
    );
    setTab("Appointments");
    notify(message);
    setSurface(instant ? { kind: "live", id: saved.id } : null);
  }
  function saveAgent(value: Agent, draft: boolean) {
    const message = draft
      ? "Agent draft saved."
      : value.id
        ? "Agent profile saved."
        : "AI agent created.";
    const next: Agent = {
      ...value,
      id: value.id || newId("AG"),
      name: value.name.trim(),
      draft,
      activity: [timeLabel(message), ...value.activity],
    };
    setAgents((list) =>
      value.id ? list.map((a) => (a.id === value.id ? next : a)) : [next, ...list],
    );
    setTab("AI Agents");
    notify(message);
    close();
  }
  function toggleAgent(agent: Agent) {
    if (
      agent.active &&
      meetings.some((m) => m.agentId === agent.id && m.status === "In Progress")
    ) {
      toast.error("Complete the active meeting before deactivating its agent.");
      return;
    }
    const message = (agent.name || "Agent") + (agent.active ? " deactivated." : " activated.");
    setAgents((list) =>
      list.map((a) =>
        a.id === agent.id
          ? { ...a, active: !a.active, activity: [timeLabel(message), ...a.activity] }
          : a,
      ),
    );
    notify(message);
  }
  function deleteAgent(agent: Agent) {
    if (meetings.some((m) => m.agentId === agent.id && m.status === "In Progress")) {
      toast.error("Complete the active meeting before deleting its agent.");
      return;
    }
    setMeetings((list) =>
      list.map((m) =>
        m.agentId === agent.id && !terminal(m.status)
          ? { ...m, agentId: "", status: m.status === "Draft" ? "Draft" : "Unassigned" }
          : m,
      ),
    );
    setAgents((list) =>
      list.map((a) => (a.id === agent.id ? { ...a, archived: true, active: false } : a)),
    );
    close();
    notify("AI agent deleted.");
  }
  const meetingActions = (m: Meeting) => [
    { label: "View details", run: () => meetingDetails(m) },
    ...(m.status === "In Progress"
      ? [{ label: "Open meeting monitor", run: () => start(m) }]
      : terminal(m.status)
        ? []
        : [
            {
              label: m.agentId ? "Reassign AI agent" : "Assign AI agent",
              run: () => setSurface({ kind: "assignment", id: m.id }),
            },
            {
              label: "Configure meeting",
              run: () => setSurface({ kind: "meeting-form", meeting: m }),
            },
            {
              label: "Edit appointment",
              run: () => setSurface({ kind: "meeting-form", meeting: m }),
            },
            ...(m.status === "Draft"
              ? []
              : [
                  { label: "Start meeting", run: () => start(m) },
                  {
                    label: "Reschedule",
                    run: () =>
                      setSurface({ kind: "meeting-form", meeting: { ...m, mode: "Scheduled" } }),
                  },
                  {
                    label: "Cancel meeting",
                    run: () => setSurface({ kind: "cancel", id: m.id }),
                    danger: true,
                  },
                ]),
          ]),
  ];
  const agentActions = (a: Agent) => [
    { label: "View agent profile", run: () => setSurface({ kind: "profile", id: a.id }) },
    { label: "Edit agent", run: () => setSurface({ kind: "agent-form", agent: a }) },
    ...(a.active && !a.draft
      ? [{ label: "Assign meeting", run: () => setSurface({ kind: "agent-assign", id: a.id }) }]
      : []),
    { label: "Preview avatar", run: () => setSurface({ kind: "avatar", id: a.id }) },
    {
      label: "Duplicate agent",
      run: () => {
        setAgents((list) => [
          {
            ...a,
            id: newId("AG"),
            name: (a.name || "Agent") + " copy",
            draft: true,
            activity: ["Profile duplicated as a draft."],
          },
          ...list,
        ]);
        notify("Agent duplicated as a draft.");
      },
    },
    ...(!a.draft
      ? [{ label: a.active ? "Deactivate agent" : "Activate agent", run: () => toggleAgent(a) }]
      : []),
    { label: "Delete agent", run: () => setSurface({ kind: "delete", id: a.id }), danger: true },
  ];
  const metricList = [
    { title: "Total AI agents", value: staffAgents.length, icon: Users },
    { title: "Active AI agents", value: active.length, icon: Bot },
    { title: "Upcoming meetings", value: queued.length, icon: CalendarDays },
    { title: "Meetings completed", value: complete.length, icon: CheckCircle2 },
    { title: "Meetings in progress", value: inProgress.length, icon: Video },
    {
      title: "AI agent conversion rate",
      value: complete.length ? Math.round((converted / complete.length) * 100) + "%" : "—",
      icon: TrendingUp,
    },
  ];
  const dialogMeeting =
    surface && ["meeting", "assignment", "live", "cancel"].includes(surface.kind) && "id" in surface
      ? meetings.find((m) => m.id === surface.id)
      : undefined;
  const dialogAgent =
    surface &&
    ["profile", "avatar", "delete", "agent-assign"].includes(surface.kind) &&
    "id" in surface
      ? findAgent(surface.id)
      : undefined;

  return (
    <CommandShell test={!workspace} records={workspace?.records ?? []}>
      <div className="space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs text-muted-foreground">AI &amp; Business Knowledge</p>
            <h1 className="command-title">AI Sales Agent</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Manage your AI sales team, appointments, and meeting outcomes.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => meetingForm("", true)}>
              <Zap /> Start instant meeting
            </Button>
            <Button
              variant="outline"
              onClick={() => setSurface({ kind: "agent-form", agent: newAgent() })}
            >
              <Plus /> Create AI agent
            </Button>
            <Button onClick={() => meetingForm()}>
              <CalendarDays /> Schedule AI meeting
            </Button>
          </div>
        </header>
        <div
          role="note"
          className="flex items-center gap-2 rounded-xl border border-primary/15 bg-primary/5 px-4 py-3 text-sm"
        >
          <Bot className="size-4 shrink-0 text-primary" />
          <span>
            <strong>Simulation</strong> · Changes stay in this page session. Meetings, recordings
            and integrations are previews.
          </span>
        </div>
        <Tabs value={tab} onValueChange={setTab} className="min-w-0">
        <div className="pb-1">
          <TabsList className="h-auto max-w-full flex-wrap justify-start gap-1 rounded-xl bg-card p-1">
              {tabs.map((label) => (
                <TabsTrigger
                  value={label}
                  key={label}
                  className="px-4 py-2 data-[state=active]:bg-primary/10 data-[state=active]:text-primary"
                >
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          <TabsContent value="Overview" className="mt-4 space-y-5">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
              {metricList.map(({ title, value, icon: Icon }) => (
                <article className="metric p-4 sm:p-5" key={title}>
                  <div className="flex min-h-9 items-start justify-between gap-2 text-xs font-medium text-muted-foreground">
                    <span>{title}</span>
                    <Icon className="size-4 shrink-0 text-primary" />
                  </div>
                  <p className="metric-number mt-2 text-3xl font-bold">{value}</p>
                </article>
              ))}
            </div>
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <section className="panel p-4 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold">Upcoming AI meetings</h2>
                  <Button size="sm" variant="ghost" onClick={() => setTab("Appointments")}>
                    View appointments
                  </Button>
                </div>
                {queued.length || inProgress.length ? (
                  <div className="mt-2 divide-y">
                    {inProgress
                      .concat(queued)
                      .slice(0, 5)
                      .map((m) => (
                        <UpcomingRow
                          key={m.id}
                          meeting={m}
                          agent={findAgent(m.agentId)}
                          open={() => meetingDetails(m)}
                          actions={meetingActions(m)}
                        />
                      ))}
                  </div>
                ) : (
                  <Empty
                    title="No upcoming meetings"
                    description="Schedule a meeting to see it here."
                  />
                )}
              </section>
              <div className="space-y-5">
                <section className="panel p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold">AI agent availability</h2>
                    <Button size="sm" variant="ghost" onClick={() => setTab("AI Agents")}>
                      View agents
                    </Button>
                  </div>
                  <div className="mt-2 divide-y">
                    {staffAgents.length ? (
                      staffAgents.map((a) => {
                        const next = queued.find((m) => m.agentId === a.id);
                        const count = queued.filter((m) => m.agentId === a.id).length;
                        return (
                          <div className="flex flex-wrap items-center gap-3 py-3" key={a.id}>
                            <AvatarPhoto avatar={a.avatar} />
                            <div className="min-w-0 flex-1">
                              <button
                                className="text-left font-semibold hover:text-primary"
                                onClick={() => setSurface({ kind: "profile", id: a.id })}
                              >
                                {a.name}
                              </button>
                              <p className="text-xs text-muted-foreground">{a.designation}</p>
                            </div>
                            <Pill>{availability(a, meetings)}</Pill>
                            <p className="basis-full text-xs text-muted-foreground sm:pl-14">
                              {count} upcoming{next ? " · Next " + when(next) : ""}
                            </p>
                          </div>
                        );
                      })
                    ) : (
                      <Empty
                        title="No AI agents"
                        description="Create an agent to see the team’s availability."
                      />
                    )}
                  </div>
                </section>
                <section className="panel p-4 sm:p-6">
                  <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
                    <Activity className="size-4 text-primary" />
                    Recent activity
                  </h2>
                  <Timeline items={activity.slice(0, 5)} />
                </section>
              </div>
            </div>
          </TabsContent>
          <TabsContent className="mt-4" value="Appointments">
            <Appointments
              meetings={meetings}
              agents={agents}
              open={meetingDetails}
              actions={meetingActions}
            />
          </TabsContent>
          <TabsContent className="mt-4" value="AI Agents">
            <Agents
              agents={roster}
              meetings={meetings}
              open={(a) => setSurface({ kind: "profile", id: a.id })}
              actions={agentActions}
            />
          </TabsContent>
          <TabsContent className="mt-4" value="Meeting History">
            <History meetings={meetings} agents={agents} open={meetingDetails} />
          </TabsContent>
          <TabsContent className="mt-4" value="Settings">
            <Preferences
              settings={settings}
              save={(v: Settings) => {
                setSettings(v);
                notify("Simulation preferences saved.");
              }}
              configure={(name) => {
                setNote(settings.integrationNotes[name] ?? "");
                setSurface({ kind: "integration", name });
              }}
            />
          </TabsContent>
        </Tabs>
      </div>
      {surface?.kind === "agent-form" && (
        <AgentWizard initial={surface.agent} close={close} save={saveAgent} />
      )}
      {surface?.kind === "meeting-form" && (
        <MeetingWizard
          initial={surface.meeting}
          agents={roster}
          meetings={meetings}
          close={close}
          save={saveMeeting}
        />
      )}
      {surface?.kind === "meeting" && dialogMeeting && (
        <MeetingDetails
          meeting={dialogMeeting}
          agent={findAgent(dialogMeeting.agentId)}
          section={surface.section}
          close={close}
        />
      )}
      {surface?.kind === "profile" && dialogAgent && (
        <Profile
          agent={dialogAgent}
          meetings={meetings}
          close={close}
          edit={() => setSurface({ kind: "agent-form", agent: dialogAgent })}
          assign={() => setSurface({ kind: "agent-assign", id: dialogAgent.id })}
          start={() => meetingForm(dialogAgent.id, true)}
          openMeeting={meetingDetails}
        />
      )}
      {surface?.kind === "agent-assign" && dialogAgent && (
        <Modal title="Assign a meeting" description={dialogAgent.name} close={close}>
          <Button onClick={() => meetingForm(dialogAgent.id)}>Schedule a new meeting</Button>
          {queued
            .filter((m) => m.agentId !== dialogAgent.id)
            .map((m) => {
              const issue = assignmentIssue(m, dialogAgent, meetings);
              return (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"
                >
                  <div>
                    <p className="text-sm font-semibold">{m.title}</p>
                    <p className="text-xs text-muted-foreground">{issue || when(m)}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!issue}
                    onClick={() => {
                      updateMeeting(
                        m.id,
                        { agentId: dialogAgent.id, status: "Assigned" },
                        dialogAgent.name + " assigned to " + m.title + ".",
                      );
                      close();
                    }}
                  >
                    Assign
                  </Button>
                </div>
              );
            })}
        </Modal>
      )}
      {surface?.kind === "avatar" && dialogAgent && (
        <Modal
          title={dialogAgent.avatar?.name ?? "Avatar preview"}
          description={dialogAgent.avatar?.description ?? "No avatar selected"}
          close={close}
        >
          <AvatarPhoto avatar={dialogAgent.avatar} className="mx-auto size-40" />
        </Modal>
      )}
      {surface?.kind === "assignment" && dialogMeeting && (
        <Assignment
          meeting={dialogMeeting}
          agents={agents}
          meetings={meetings}
          rule={settings.rule}
          close={close}
          assign={(agent) => {
            updateMeeting(
              dialogMeeting.id,
              {
                agentId: agent.id,
                status: dialogMeeting.status === "Draft" ? "Draft" : "Assigned",
              },
              agent.name + " assigned to " + (dialogMeeting.title || dialogMeeting.id) + ".",
            );
            close();
          }}
        />
      )}
      {surface?.kind === "live" && dialogMeeting && (
        <LiveMeeting
          meeting={dialogMeeting}
          agent={findAgent(dialogMeeting.agentId)}
          close={close}
          update={(monitor) => {
            setMeetings((list) =>
              list.map((m) => (m.id === dialogMeeting.id ? { ...m, monitor } : m)),
            );
          }}
          end={(history, human) => {
            const message = "Meeting completed · " + history.outcome;
            const notes = human ? [timeLabel("Human took over the simulated meeting.")] : [];
            updateMeeting(dialogMeeting.id, { status: "Completed", history }, message);
            if (notes.length)
              setMeetings((list) =>
                list.map((m) =>
                  m.id === dialogMeeting.id
                    ? {
                        ...m,
                        activity: [...m.activity.slice(0, 1), ...notes, ...m.activity.slice(1)],
                      }
                    : m,
                ),
              );
            setTab("Meeting History");
            close();
          }}
        />
      )}
      {surface?.kind === "cancel" && dialogMeeting && (
        <Modal
          title="Cancel meeting?"
          description={dialogMeeting.title || dialogMeeting.id}
          close={close}
        >
          <p className="text-sm text-muted-foreground">
            The appointment will move to meeting history and release the agent’s time slot.
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={close}>
              Keep meeting
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                updateMeeting(dialogMeeting.id, { status: "Cancelled" }, "Meeting cancelled.");
                close();
              }}
            >
              Cancel meeting
            </Button>
          </div>
        </Modal>
      )}
      {surface?.kind === "delete" && dialogAgent && (
        <Modal
          title="Delete AI agent?"
          description={dialogAgent.name || "Untitled agent"}
          close={close}
        >
          <p className="text-sm text-muted-foreground">
            Upcoming assignments will become unassigned. Completed meetings will retain the agent’s
            name.
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={close}>
              Keep agent
            </Button>
            <Button variant="destructive" onClick={() => deleteAgent(dialogAgent)}>
              Delete agent
            </Button>
          </div>
        </Modal>
      )}
      {surface?.kind === "integration" && (
        <Modal title={surface.name} description="Future integration · Disconnected" close={close}>
          <Section title="Planning notes">
            <Field label="Intended use" value={note} rows={4} onChange={setNote} />
          </Section>
          <Button
            onClick={() => {
              const name = surface.name;
              setSettings((v) => ({
                ...v,
                integrationNotes: { ...v.integrationNotes, [name]: note },
              }));
              notify("Integration notes saved for this session.");
              close();
            }}
          >
            Save notes
          </Button>
        </Modal>
      )}
    </CommandShell>
  );
}
