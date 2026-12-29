import { useEffect, useState, type ReactNode } from "react";
import { AudioLines, Bot, Clock3, Hand, Pause, Play, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AgentConfiguration, AvatarPhoto, Facts, Field, MeetingSummary, Section } from "./forms";
import {
  assignmentIssue,
  availability,
  outcomes,
  upcoming,
  when,
  type Agent,
  type Meeting,
  type Settings,
} from "./model";
import { Empty, Pill } from "./views";

export function Modal({
  title,
  description,
  close,
  children,
  wide,
}: {
  title: string;
  description: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className={`max-h-[92dvh] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 ${wide ? "max-w-4xl" : "max-w-xl"}`}
      >
        <header className="border-b py-5 pl-5 pr-14 sm:pl-7">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="mt-2">{description}</DialogDescription>
        </header>
        <div className="min-h-0 space-y-5 overflow-y-auto p-5 sm:p-7">{children}</div>
      </DialogContent>
    </Dialog>
  );
}
export function Timeline({ items }: { items: string[] }) {
  return items.length ? (
    <ol className="space-y-3 border-l border-primary/25 pl-4">
      {items.map((item, i) => (
        <li
          className="relative text-sm before:absolute before:-left-[20px] before:top-1.5 before:size-2 before:rounded-full before:bg-primary"
          key={item + i}
        >
          {item}
        </li>
      ))}
    </ol>
  ) : (
    <p className="text-sm text-muted-foreground">No activity yet.</p>
  );
}

export function MeetingDetails({
  meeting,
  agent,
  close,
  section = "Overview",
}: {
  meeting: Meeting;
  agent?: Agent | undefined;
  close: () => void;
  section?: string | undefined;
}) {
  const [group, setGroup] = useState(section);
  const history = meeting.history;
  const tabs = history ? ["Overview", "Summary", "Transcript", "Recording"] : ["Overview"];
  return (
    <Modal
      title={meeting.title || "Untitled meeting"}
      description={meeting.id + " · " + when(meeting)}
      close={close}
      wide
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {tabs.map((label) => (
            <Button
              size="sm"
              key={label}
              variant={group === label ? "secondary" : "ghost"}
              aria-pressed={group === label}
              onClick={() => setGroup(label)}
            >
              {label}
            </Button>
          ))}
        </div>
        <Pill>{meeting.status}</Pill>
      </div>
      {group === "Overview" && (
        <>
          <MeetingSummary value={meeting} agent={agent} />
          <Section title="Activity timeline">
            <Timeline items={meeting.activity} />
          </Section>
        </>
      )}
      {group === "Summary" && history && (
        <Facts
          entries={[
            ["Meeting summary", history.summary],
            ["Outcome", history.outcome],
            ["Customer sentiment", history.sentiment],
            ["Lead qualification", history.qualification],
            ["Customer objections", history.objections],
            ["Questions asked", history.questions],
            ["Negotiation outcome", history.negotiation],
            [
              "Follow-up actions",
              history.followUp
                ? "A staff member should send a follow-up."
                : "No follow-up requested.",
            ],
            ["Recommended next steps", history.next],
          ]}
        />
      )}
      {group === "Transcript" && <Transcript agent={agent} meeting={meeting} />}
      {group === "Recording" && (
        <Empty
          title="Recording placeholder"
          description="A connected recording would appear here after a meeting."
        />
      )}
    </Modal>
  );
}
function Transcript({ agent, meeting }: { agent?: Agent | undefined; meeting: Meeting }) {
  return (
    <div className="space-y-3 rounded-xl bg-secondary/60 p-4 text-sm">
      <p className="text-xs font-semibold text-muted-foreground">Sample transcript</p>
      <p>
        <strong>{agent?.name ?? "AI agent"}</strong>
        <br />
        Thanks for joining. What would make this meeting useful for you?
      </p>
      <p>
        <strong>{meeting.customer.name}</strong>
        <br />
        {meeting.customer.requirements ||
          "I’d like to understand the implementation timeline and next steps."}
      </p>
      <p>
        <strong>{agent?.name ?? "AI agent"}</strong>
        <br />
        Let’s review your current process and agree on what to include in the pilot.
      </p>
    </div>
  );
}
export function Profile({
  agent,
  meetings,
  close,
  edit,
  assign,
  start,
  openMeeting,
}: {
  agent: Agent;
  meetings: Meeting[];
  close: () => void;
  edit: () => void;
  assign: () => void;
  start: () => void;
  openMeeting: (m: Meeting) => void;
}) {
  const assigned = meetings.filter((m) => m.agentId === agent.id);
  const completed = assigned.filter((m) => m.status === "Completed");
  const meetingsList = (rows: Meeting[]) =>
    rows.length ? (
      <ul className="divide-y">
        {rows.map((m) => (
          <li key={m.id}>
            <button
              className="flex w-full flex-wrap justify-between gap-2 py-2 text-left text-sm hover:text-primary"
              onClick={() => openMeeting(m)}
            >
              <span className="font-medium">{m.title}</span>
              <span>{when(m)}</span>
            </button>
          </li>
        ))}
      </ul>
    ) : (
      <p className="text-sm text-muted-foreground">No meetings to display.</p>
    );
  return (
    <Modal
      title={agent.name || "Untitled agent"}
      description={agent.designation || "Agent profile"}
      close={close}
      wide
    >
      <div className="flex flex-wrap items-center gap-4">
        <AvatarPhoto avatar={agent.avatar} className="size-24" />
        <div className="flex-1">
          <p className="text-base font-semibold">{agent.specialization}</p>
          <p className="my-1 text-sm text-muted-foreground">
            {agent.language} · {agent.voice}
          </p>
          <Pill>{agent.draft ? "Draft" : availability(agent, meetings)}</Pill>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={edit}>
          Edit agent
        </Button>
        <Button variant="outline" disabled={!agent.active || agent.draft} onClick={assign}>
          Assign meeting
        </Button>
        <Button disabled={!agent.active || agent.draft} onClick={start}>
          <Play /> Start meeting
        </Button>
      </div>
      <Section title="Performance">
        <Facts
          entries={[
            ["Assigned meetings", assigned.length],
            ["Completed meetings", completed.length],
            ["Conversions", completed.filter((m) => m.history?.outcome === "Converted").length],
          ]}
        />
      </Section>
      <Section title="Upcoming assignments">{meetingsList(assigned.filter(upcoming))}</Section>
      <Section title="Completed meetings">{meetingsList(completed)}</Section>
      <AgentConfiguration agent={agent} />
      <Section title="Activity timeline">
        <Timeline items={agent.activity} />
      </Section>
    </Modal>
  );
}
export function Assignment({
  meeting,
  agents,
  meetings,
  rule,
  close,
  assign,
}: {
  meeting: Meeting;
  agents: Agent[];
  meetings: Meeting[];
  rule: Settings["rule"];
  close: () => void;
  assign: (agent: Agent) => void;
}) {
  const [error, setError] = useState("");
  const choices = agents
    .filter((a) => !a.draft && a.active)
    .map((agent) => ({
      agent,
      issue: assignmentIssue(meeting, agent, meetings),
      load: meetings.filter((m) => m.agentId === agent.id && upcoming(m)).length,
    }));
  function automaticallyAssign() {
    const eligible = choices.filter((a) => a.agent.auto && !a.issue);
    const specialization =
      (
        {
          "Product Demonstration": "Product Demo Specialist",
          Negotiation: "Negotiation Specialist",
          "Closing Meeting": "Sales Closer",
          "Discovery Call": "Business Development Executive",
        } as Record<string, string>
      )[meeting.type] ?? "Sales Consultant";
    if (rule === "Round-robin") {
      const last = [...meetings].reverse().find((m) => m.id !== meeting.id && m.agentId)?.agentId;
      const i = eligible.findIndex((a) => a.agent.id === last);
      const next = eligible[(i + 1) % eligible.length];
      if (next) {
        assign(next.agent);
        return;
      }
    }
    const best = [...eligible].sort(
      (a, b) =>
        (rule === "Availability" || rule === "Automatic"
          ? 0
          : Number(b.agent.specialization === specialization) -
            Number(a.agent.specialization === specialization)) || a.load - b.load,
    )[0];
    if (best) assign(best.agent);
    else setError("No eligible agent is available for this slot and language.");
  }
  return (
    <Modal
      title={meeting.agentId ? "Reassign AI agent" : "Assign AI agent"}
      description={meeting.title || meeting.id}
      close={close}
      wide
    >
      <Button onClick={automaticallyAssign}>
        <Bot /> Assign automatically
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!choices.length && (
        <Empty
          title="No active agents"
          description="Create or activate an agent before assigning the meeting."
        />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {choices.map(({ agent, issue, load }) => (
          <div className="space-y-3 rounded-xl border p-4" key={agent.id}>
            <div className="flex items-center gap-3">
              <AvatarPhoto avatar={agent.avatar} />
              <div>
                <p className="font-semibold">{agent.name}</p>
                <p className="text-sm text-muted-foreground">{agent.designation}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Pill>{availability(agent, meetings)}</Pill>
              <span className="text-sm text-muted-foreground">{load} upcoming</span>
            </div>
            <p className="text-sm">
              {agent.specialization} · {[agent.language, ...agent.additionalLanguages].join(", ")}
            </p>
            <Button variant="outline" size="sm" disabled={!!issue} onClick={() => assign(agent)}>
              Assign {agent.name.split(" ")[0]}
            </Button>
            {issue && <p className="text-xs text-muted-foreground">{issue}</p>}
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function LiveMeeting({
  meeting,
  agent,
  close,
  end,
  update,
}: {
  meeting: Meeting;
  agent?: Agent | undefined;
  close: () => void;
  end: (outcome: NonNullable<Meeting["history"]>, human: boolean) => void;
  update: (monitor: NonNullable<Meeting["monitor"]>) => void;
}) {
  const [now, setNow] = useState(Date.now);
  const monitor = meeting.monitor ?? { status: "Waiting", human: false, agenda: 0 };
  const { status, human, agenda } = monitor;
  const setStatus = (next: NonNullable<Meeting["monitor"]>["status"]) =>
    update({ ...monitor, status: next, human: human || next === "Human in control" });
  const [finish, setFinish] = useState(false);
  const [outcome, setOutcome] =
    useState<NonNullable<Meeting["history"]>["outcome"]>("Follow-up Required");
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - (meeting.startedAt ?? now)) / 1000));
  const time = [Math.floor(seconds / 60), seconds % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
  const items = meeting.agenda.filter(Boolean);
  return (
    <Modal
      title={meeting.title || "Live meeting"}
      description="Simulated meeting monitor"
      close={close}
      wide
    >
      <div className="flex flex-wrap gap-3">
        <Pill>In Progress</Pill>
        <Pill>{status}</Pill>
        <span className="inline-flex items-center gap-1.5 text-sm font-mono">
          <Clock3 className="size-4" />
          {time}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid min-h-44 place-content-center justify-items-center gap-3 rounded-2xl bg-primary/10 p-4">
          <AvatarPhoto avatar={agent?.avatar} className="size-20" />
          <p className="font-semibold">
            {agent?.name ?? "AI agent"} · {status}
          </p>
        </div>
        <div className="grid min-h-44 place-content-center justify-items-center gap-3 rounded-2xl bg-secondary p-4">
          <AvatarPhoto className="size-20" />
          <p className="font-semibold">{meeting.customer.name} · Participant preview</p>
        </div>
      </div>
      <Facts
        entries={[
          ["Customer", meeting.customer.name + " · " + meeting.customer.company],
          ["Objectives", meeting.objective],
          ["Current agenda item", items[agenda] || "Open discussion"],
          ["Platform", meeting.platform],
        ]}
      />
      <div className="flex flex-wrap gap-2">
        {status === "Waiting" && (
          <Button onClick={() => setStatus("Presenting")}>
            <Video />
            Join meeting
          </Button>
        )}
        {status === "Presenting" && (
          <Button variant="outline" onClick={() => setStatus("Paused")}>
            <Pause />
            Pause agent
          </Button>
        )}
        {(status === "Paused" || status === "Human in control") && (
          <Button variant="outline" onClick={() => setStatus("Presenting")}>
            <Play />
            Resume agent
          </Button>
        )}
        {status !== "Waiting" && status !== "Human in control" && (
          <Button variant="outline" onClick={() => setStatus("Human in control")}>
            <Hand />
            Human takeover
          </Button>
        )}
        <Button
          variant="outline"
          disabled={status !== "Presenting" || agenda + 1 >= items.length}
          onClick={() => update({ ...monitor, agenda: agenda + 1 })}
        >
          Next agenda item
        </Button>
        <Button variant="destructive" onClick={() => setFinish(true)}>
          End meeting
        </Button>
      </div>
      {finish && (
        <Section title="Confirm meeting outcome">
          <Field
            label="Outcome"
            value={outcome}
            options={outcomes}
            onChange={(v) => setOutcome(v as typeof outcome)}
          />
          <Button
            onClick={() =>
              end(
                {
                  outcome,
                  lead:
                    outcome === "Converted"
                      ? "Won"
                      : outcome === "Qualified"
                        ? "Qualified"
                        : "Review",
                  followUp: !["Converted", "Not Interested"].includes(outcome),
                  duration: Math.ceil(seconds / 60),
                  summary: "Staff completed the meeting simulation.",
                  sentiment: "Not assessed",
                  qualification: "Review meeting outcome",
                  objections: "None captured",
                  questions: "See the sample transcript",
                  negotiation: "No real terms negotiated",
                  next: "Review the simulated outcome and decide on next steps.",
                },
                human,
              )
            }
          >
            Complete meeting
          </Button>
        </Section>
      )}
      <Section title="Live transcript preview">
        {status === "Waiting" ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <AudioLines className="size-4" />
            Join the simulation to see a sample transcript.
          </p>
        ) : (
          <Transcript agent={agent} meeting={meeting} />
        )}
      </Section>
    </Modal>
  );
}
