import { useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  FileText,
  ImagePlus,
  Mic,
  Plus,
  Trash2,
  Upload,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  assignmentIssue,
  avatars,
  availability,
  customers,
  knowledgeKinds,
  languages,
  meetingStart,
  meetingTypes,
  mockDocuments,
  platforms,
  resourceKinds,
  specialties,
  weekdays,
  when,
  zones,
  type Agent,
  type Avatar,
  type Customer,
  type Meeting,
  type Resource,
} from "./model";

export function AvatarPhoto({
  avatar,
  className = "size-11",
}: {
  avatar?: Avatar | null | undefined;
  className?: string;
}) {
  const [broken, setBroken] = useState("");
  return (
    <div
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-primary/10 text-primary ${className}`}
    >
      {avatar?.image && avatar.image !== broken ? (
        <img
          src={avatar.image}
          alt=""
          className="size-full object-cover"
          onError={() => setBroken(avatar.image ?? "")}
        />
      ) : (
        <UserRound className="size-1/2" aria-hidden="true" />
      )}
    </div>
  );
}
export function Field({
  label,
  value,
  onChange,
  options,
  rows,
  type = "text",
  min,
  max,
  required,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  options?: readonly string[];
  rows?: number | undefined;
  type?: string;
  min?: number;
  max?: number;
  required?: boolean;
}) {
  const props = {
    value,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      onChange(e.target.value),
    className: "form-input",
    required,
  };
  return (
    <label className="block text-sm font-medium">
      {label}
      {required && <span className="ml-1 text-primary">*</span>}
      {options ? (
        <select {...props}>
          {options.map((v) => (
            <option key={v} value={v}>
              {v || "Select…"}
            </option>
          ))}
        </select>
      ) : rows ? (
        <textarea {...props} rows={rows} />
      ) : (
        <input {...props} type={type} min={min} max={max} />
      )}
    </label>
  );
}
export function Check({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex min-h-10 items-center gap-2.5 text-sm">
      <input
        className="size-4 accent-primary"
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
export function Choices({
  labels,
  selected,
  onChange,
}: {
  labels: readonly string[];
  selected: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {labels.map((label) => (
        <Check
          key={label}
          label={label}
          value={selected.includes(label)}
          onChange={(checked) =>
            onChange(checked ? [...selected, label] : selected.filter((v) => v !== label))
          }
        />
      ))}
    </div>
  );
}
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}
export function Facts({ entries }: { entries: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      {entries.map(([key, value]) => (
        <div className="min-w-0 rounded-xl bg-secondary/60 p-3 text-sm" key={key}>
          <dt className="text-xs text-muted-foreground">{key}</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words font-medium">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Resources({
  value,
  onChange,
  readOnly,
}: {
  value: Resource[];
  onChange?: (files: Resource[]) => void;
  readOnly?: boolean;
}) {
  const [category, setCategory] = useState(resourceKinds[0]!);
  return (
    <div className="space-y-3">
      {!readOnly && (
        <div className="grid items-end gap-3 sm:grid-cols-2">
          <Field
            label="Resource category"
            value={category}
            onChange={setCategory}
            options={resourceKinds}
          />
          <label className="block text-sm font-medium">
            <Upload className="mr-1 inline size-4" /> Choose reference files
            <input
              type="file"
              multiple
              className="form-input text-xs"
              onChange={(e) => {
                const selected = Array.from(e.currentTarget.files ?? []).map((file) => ({
                  id: crypto.randomUUID(),
                  name: file.name,
                  type: file.type || "File",
                  size: file.size,
                  category,
                }));
                if (selected.length) onChange?.([...value, ...selected]);
                e.currentTarget.value = "";
              }}
            />
          </label>
        </div>
      )}
      {!value.length ? (
        <p className="text-sm text-muted-foreground">No resources selected.</p>
      ) : (
        <ul className="divide-y rounded-xl border px-3">
          {value.map((file) => (
            <li key={file.id} className="flex items-center gap-3 py-2.5 text-sm">
              <FileText className="size-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="break-all font-medium">{file.name}</p>
                <p className="text-xs text-muted-foreground">
                  {file.category} · {file.type} ·{" "}
                  {file.size >= 1048576
                    ? (file.size / 1048576).toFixed(1) + " MB"
                    : Math.ceil(file.size / 1024) + " KB"}
                </p>
              </div>
              {!readOnly && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => onChange?.(value.filter((f) => f.id !== file.id))}
                >
                  <Trash2 />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Wizard({
  title,
  steps,
  openClose,
  children,
  validate,
  onSave,
  submitLabel,
  edit,
}: {
  title: string;
  steps: readonly string[];
  openClose: () => void;
  children: (step: number) => ReactNode;
  validate: (step: number) => string;
  onSave: (draft: boolean) => void;
  submitLabel: string;
  edit: boolean;
}) {
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const last = step === steps.length - 1;
  function go(next: number) {
    for (let i = 0; i < next; i += 1) {
      const problem = validate(i);
      if (problem) {
        setStep(i);
        setError(problem);
        return;
      }
    }
    setError("");
    setStep(next);
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) openClose();
      }}
    >
      <DialogContent className="max-h-[92dvh] max-w-4xl grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0">
        <div className="px-5 pb-3 pt-6 pr-14 sm:px-7">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="mt-2">
            Step {step + 1} of {steps.length} · {steps[step]}
          </DialogDescription>
        </div>
        <nav
          aria-label="Configuration steps"
          className="flex gap-1 overflow-x-auto border-y px-4 py-2 sm:px-6"
        >
          {steps.map((label, i) => (
            <Button
              key={label}
              size="sm"
              variant={step === i ? "secondary" : "ghost"}
              aria-current={step === i ? "step" : undefined}
              onClick={() => go(i)}
            >
              {label}
            </Button>
          ))}
        </nav>
        <div key={step} className="min-h-0 space-y-4 overflow-y-auto p-5 sm:p-7">
          {error && (
            <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          )}
          {children(step)}
        </div>
        <div className="flex flex-wrap justify-between gap-2 border-t px-5 py-4 sm:px-7">
          <Button variant="outline" onClick={() => (step ? go(step - 1) : openClose())}>
            {step ? (
              <>
                <ChevronLeft /> Back
              </>
            ) : (
              "Cancel"
            )}
          </Button>
          <div className="flex flex-wrap gap-2">
            {!edit && (
              <Button variant="outline" onClick={() => onSave(true)}>
                Save as draft
              </Button>
            )}
            {last ? (
              <>
                <Button variant="outline" onClick={() => go(0)}>
                  Edit configuration
                </Button>
                <Button
                  onClick={() => {
                    for (let i = 0; i < steps.length - 1; i += 1) {
                      const problem = validate(i);
                      if (problem) {
                        setStep(i);
                        setError(problem);
                        return;
                      }
                    }
                    onSave(false);
                  }}
                >
                  {submitLabel}
                </Button>
              </>
            ) : (
              <Button onClick={() => go(step + 1)}>
                Continue <ChevronRight />
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const customerFields = [
  ["name", "Customer full name"],
  ["company", "Company name"],
  ["designation", "Designation"],
  ["email", "Email address"],
  ["phone", "Phone number"],
  ["industry", "Industry"],
  ["source", "Lead source"],
  ["requirements", "Customer requirements"],
  ["notes", "Previous interaction notes"],
] as const;
const meetingFields = [
  ["title", "Meeting title"],
  ["objective", "Primary meeting objective"],
  ["discussion", "Additional discussion points"],
  ["expected", "Expected meeting outcome"],
  ["products", "Products or services to discuss"],
  ["instructions", "Internal instructions for the agent"],
  ["context", "Customer-specific context"],
] as const;
const meetingBehavior = [
  "Communication style",
  "Sales approach",
  "Negotiation authority",
  "Objection handling instructions",
  "Required questions",
  "Topics to avoid",
  "Human escalation conditions",
];
const agentBehavior = [
  "Agent role and responsibilities",
  "Agent personality",
  "Communication style",
  "Sales methodology",
  "Discovery questions",
  "Objection handling strategy",
  "Negotiation strategy",
  "Closing strategy",
  "Lead qualification criteria",
  "Default agent instructions",
];

export function MeetingSummary({ value, agent }: { value: Meeting; agent?: Agent | undefined }) {
  return (
    <div className="space-y-5">
      <Section title="Customer information">
        <Facts entries={customerFields.map(([key, label]) => [label, value.customer[key]])} />
      </Section>
      <Section title="Meeting details">
        <Facts
          entries={[
            ["Type", value.type],
            ...meetingFields.map(([key, label]): [string, string] => [label, value[key]]),
            ["Agenda", value.agenda.filter(Boolean).join("\n")],
          ]}
        />
      </Section>
      <Section title="Assigned AI agent">
        <div className="flex items-center gap-3">
          <AvatarPhoto avatar={agent?.avatar} />
          <div>
            <p className="font-medium">{agent?.name || "Unassigned"}</p>
            <p className="text-sm text-muted-foreground">
              {value.language}
              {value.override ? " · Meeting instructions override defaults" : ""}
            </p>
          </div>
        </div>
        {Object.keys(value.behavior).length > 0 && (
          <Facts entries={Object.entries(value.behavior)} />
        )}
      </Section>
      <Section title="Meeting configuration">
        <Facts
          entries={[
            ["Mode", value.mode],
            ["Date and time", dateLabel(value)],
            ["Platform", value.platform],
            ["Duration", value.duration + " min"],
            ["Join early", value.joinEarly + " min"],
            ["Meeting link", value.link || value.linkMode],
          ]}
        />
      </Section>
      <Section title="Meeting resources">
        <Resources value={value.files} readOnly />
      </Section>
    </div>
  );
}
const dateLabel = (value: Meeting) =>
  value.mode === "Instant" && !value.date ? "Start immediately" : when(value) + " · " + value.zone;
export function MeetingWizard({
  initial,
  agents,
  meetings,
  close,
  save,
}: {
  initial: Meeting;
  agents: Agent[];
  meetings: Meeting[];
  close: () => void;
  save: (meeting: Meeting, draft: boolean) => void;
}) {
  const [value, setValue] = useState(initial);
  const [crm, setCrm] = useState("");
  const change = <K extends keyof Meeting>(key: K, val: Meeting[K]) =>
    setValue((current) => ({ ...current, [key]: val }));
  const agent = agents.find((a) => a.id === value.agentId);
  const issues = (step: number) => {
    if (step === 0 && !value.customer.name.trim()) return "Enter the customer’s name.";
    if (
      step === 0 &&
      value.customer.email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.customer.email)
    )
      return "Enter a valid email address.";
    if (step === 1 && (!value.title.trim() || !value.objective.trim()))
      return "Enter a meeting title and objective.";
    if (step === 2 && !agent && value.mode === "Instant")
      return "Choose an AI agent for the instant meeting.";
    if (step === 3) {
      if (value.duration < 5 || value.duration > 180 || value.joinEarly < 0 || value.joinEarly > 30)
        return "Use a duration of 5–180 minutes and a join lead time of 0–30 minutes.";
      if (
        value.mode === "Scheduled" &&
        (!Number.isFinite(meetingStart(value)) || meetingStart(value) < Date.now())
      )
        return "Choose a valid future date and time.";
      if (value.link && !/^https:\/\/[^\s.][^\s]+$/i.test(value.link))
        return "Enter a valid HTTPS meeting link.";
      if (value.mode === "Instant" && !agent)
        return "Return to AI agent and choose who will attend.";
      if (agent) return assignmentIssue(value, agent, meetings);
    }
    return "";
  };
  function moveAgenda(i: number, direction: number) {
    const next = [...value.agenda];
    const destination = i + direction;
    if (destination < 0 || destination >= next.length) return;
    [next[i], next[destination]] = [next[destination]!, next[i]!];
    change("agenda", next);
  }
  return (
    <Wizard
      title={
        initial.id
          ? "Configure AI meeting"
          : value.mode === "Instant"
            ? "Start instant meeting"
            : "Schedule AI meeting"
      }
      steps={["Customer", "Meeting details", "AI agent", "Schedule", "Resources", "Review"]}
      openClose={close}
      validate={issues}
      submitLabel={
        value.mode === "Instant" ? "Start instant meeting" : "Confirm and schedule meeting"
      }
      onSave={(draft) => save(value, draft)}
      edit={!!initial.id && initial.status !== "Draft"}
    >
      {(step) => {
        switch (step) {
          case 0:
            return (
              <>
                <Field
                  label="Select existing lead or customer"
                  value={crm}
                  options={["", ...customers.map((c) => c.name)]}
                  onChange={(name) => {
                    setCrm(name);
                    const selected = customers.find((c) => c.name === name);
                    if (selected) change("customer", { ...selected });
                  }}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  {customerFields.map(([key, label]) => (
                    <Field
                      key={key}
                      label={label}
                      value={value.customer[key]}
                      type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
                      rows={key === "requirements" || key === "notes" ? 3 : undefined}
                      required={key === "name"}
                      onChange={(v) =>
                        change("customer", { ...value.customer, [key as keyof Customer]: v })
                      }
                    />
                  ))}
                </div>
              </>
            );
          case 1:
            return (
              <>
                <Field
                  label="Meeting type"
                  value={value.type}
                  options={meetingTypes}
                  onChange={(v) => change("type", v)}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  {meetingFields.map(([key, label]) => (
                    <Field
                      key={key}
                      label={label}
                      value={value[key]}
                      rows={key !== "title" ? 3 : undefined}
                      required={key === "title" || key === "objective"}
                      onChange={(v) => change(key, v)}
                    />
                  ))}
                </div>
                <Section title="Meeting agenda">
                  {value.agenda.map((item, i) => (
                    <div key={i} className="flex items-end gap-1">
                      <div className="min-w-0 flex-1">
                        <Field
                          label={`Agenda item ${i + 1}`}
                          value={item}
                          onChange={(v) =>
                            change(
                              "agenda",
                              value.agenda.map((a, n) => (n === i ? v : a)),
                            )
                          }
                        />
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Move agenda item up"
                        disabled={i === 0}
                        onClick={() => moveAgenda(i, -1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Move agenda item down"
                        disabled={i === value.agenda.length - 1}
                        onClick={() => moveAgenda(i, 1)}
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Remove agenda item"
                        onClick={() =>
                          change(
                            "agenda",
                            value.agenda.filter((_, n) => n !== i),
                          )
                        }
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ))}
                  <Button variant="outline" onClick={() => change("agenda", [...value.agenda, ""])}>
                    <Plus /> Add agenda item
                  </Button>
                </Section>
              </>
            );
          case 2:
            return (
              <>
                <label className="block text-sm font-medium">
                  AI sales agent
                  <select
                    className="form-input"
                    value={value.agentId}
                    onChange={(e) => {
                      const chosen = agents.find((a) => a.id === e.target.value);
                      setValue({
                        ...value,
                        agentId: e.target.value,
                        language: chosen?.language ?? value.language,
                      });
                    }}
                  >
                    <option value="">Unassigned</option>
                    {agents
                      .filter((a) => a.active || a.id === value.agentId)
                      .filter((a) => !a.draft)
                      .map((a) => (
                        <option value={a.id} key={a.id}>
                          {a.name}
                        </option>
                      ))}
                  </select>
                </label>
                {agent && (
                  <div className="flex items-center gap-3 rounded-xl border p-3">
                    <AvatarPhoto avatar={agent.avatar} />
                    <div>
                      <p className="font-semibold">{agent.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {agent.specialization} · {availability(agent, meetings)}
                      </p>
                    </div>
                  </div>
                )}
                <Field
                  label="Meeting language"
                  value={value.language}
                  options={agent ? [agent.language, ...agent.additionalLanguages] : languages}
                  onChange={(v) => change("language", v)}
                />
                <Check
                  label="Override the agent’s default instructions for this meeting"
                  value={value.override}
                  onChange={(v) => change("override", v)}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  {meetingBehavior.map((label) => (
                    <Field
                      key={label}
                      label={label}
                      value={value.behavior[label] ?? ""}
                      rows={2}
                      onChange={(v) => change("behavior", { ...value.behavior, [label]: v })}
                    />
                  ))}
                </div>
              </>
            );
          case 3:
            return (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Meeting mode"
                  value={value.mode}
                  options={["Scheduled", "Instant"]}
                  onChange={(v) => change("mode", v as Meeting["mode"])}
                />
                <Field
                  label="Meeting platform"
                  value={value.platform}
                  options={platforms}
                  onChange={(v) => change("platform", v as Meeting["platform"])}
                />
                {value.mode === "Scheduled" && (
                  <>
                    <Field
                      label="Meeting date"
                      value={value.date}
                      type="date"
                      onChange={(v) => change("date", v)}
                      required
                    />
                    <Field
                      label="Start time"
                      value={value.time}
                      type="time"
                      onChange={(v) => change("time", v)}
                      required
                    />
                  </>
                )}
                <Field
                  label="Expected duration (minutes)"
                  value={value.duration}
                  type="number"
                  min={5}
                  max={180}
                  onChange={(v) => change("duration", Number(v))}
                />
                <Field
                  label="Time zone"
                  value={value.zone}
                  options={zones}
                  onChange={(v) => change("zone", v)}
                />
                {value.mode === "Scheduled" && (
                  <Field
                    label="Agent joins early (minutes)"
                    value={value.joinEarly}
                    min={0}
                    max={30}
                    type="number"
                    onChange={(v) => change("joinEarly", Number(v))}
                  />
                )}
                <Field
                  label="Meeting link option"
                  value={value.linkMode}
                  options={["Existing link", "Generate in future"]}
                  onChange={(v) => change("linkMode", v as Meeting["linkMode"])}
                />
                {value.linkMode === "Existing link" && (
                  <Field
                    label="Existing meeting link"
                    value={value.link}
                    type="url"
                    onChange={(v) => change("link", v)}
                  />
                )}
                {value.mode === "Instant" && (
                  <p className="self-end pb-3 text-sm text-muted-foreground">
                    The meeting timer starts when you confirm the simulation.
                  </p>
                )}
              </div>
            );
          case 4:
            return <Resources value={value.files} onChange={(v) => change("files", v)} />;
          default:
            return <MeetingSummary value={value} agent={agent} />;
        }
      }}
    </Wizard>
  );
}

export const permissionOptions = [
  ["pricing", "Discuss pricing"],
  ["discounts", "Offer discounts"],
  ["negotiate", "Negotiate terms"],
  ["followUp", "Schedule follow-up meetings"],
  ["proposals", "Share proposals"],
  ["closingApproval", "Require human approval to close deals"],
  ["disclosure", "Disclose that the agent is AI"],
] as const;
export function AgentConfiguration({ agent }: { agent: Agent }) {
  return (
    <div className="space-y-5">
      <Section title="Identity and voice">
        <Facts
          entries={[
            ["Name", agent.name],
            ["Designation", agent.designation],
            ["Department", agent.department],
            ["Specialization", agent.specialization],
            ["Experience", agent.experience],
            ["Description", agent.description],
            ["Avatar", agent.avatar?.name],
            ["Voice", agent.voice],
            ["Languages", [agent.language, ...agent.additionalLanguages].join(", ")],
            ["Accent", agent.accent],
            ["Speaking speed", agent.speed],
            ["Tone", agent.tone],
          ]}
        />
      </Section>
      <Section title="Behavior">
        <Facts entries={agentBehavior.map((label) => [label, agent.behavior[label]])} />
      </Section>
      <Section title="Knowledge base">
        <Facts
          entries={[
            ...knowledgeKinds.map((label): [string, string] => [
              label,
              agent.knowledge[label] ?? "",
            ]),
            ["Existing documents", agent.documents.join(", ")],
          ]}
        />
        <Resources value={agent.files} readOnly />
      </Section>
      <Section title="Permissions">
        <Facts
          entries={[
            ...permissionOptions.map(([key, label]): [string, string] => [
              label,
              agent.permissions[key] ? "Enabled" : "Disabled",
            ]),
            [
              "Maximum discount",
              agent.permissions.discounts ? agent.permissions.maxDiscount + "%" : "No discounts",
            ],
            ["Human transfer conditions", agent.permissions.transfer],
          ]}
        />
      </Section>
      <Section title="Working hours">
        <Facts
          entries={[
            ["Days", agent.days.join(", ")],
            ["Hours", agent.opens + "–" + agent.closes + " · " + agent.zone],
            ["Meetings per day", agent.maxPerDay],
            ["Concurrent meetings", agent.concurrency],
            ["Default duration", agent.duration + " min"],
            ["Minimum gap", agent.gap + " min"],
            ["Automatic assignment", agent.auto ? "Eligible" : "Disabled"],
          ]}
        />
      </Section>
    </div>
  );
}

function AvatarLibrary({
  value,
  choose,
}: {
  value: Avatar | null;
  choose: (avatar: Avatar) => void;
}) {
  const [filter, setFilter] = useState("All avatars");
  const [preview, setPreview] = useState<Avatar | null>(null);
  const [custom, setCustom] = useState<Avatar>({ name: "", group: "Custom", description: "" });
  const [notice, setNotice] = useState("");
  const list = [...avatars, ...(value?.group === "Custom" ? [value] : [])].filter(
    (a) => filter === "All avatars" || filter.startsWith(a.group),
  );
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {["All avatars", "Female avatars", "Male avatars", "Custom avatars"].map((label) => (
          <Button
            key={label}
            aria-pressed={filter === label}
            variant={filter === label ? "secondary" : "outline"}
            size="sm"
            onClick={() => {
              setFilter(label);
              setPreview(null);
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {preview && (
        <div className="flex items-center gap-4 rounded-xl border p-4">
          <AvatarPhoto avatar={preview} className="size-24" />
          <div>
            <p className="font-semibold">{preview.name}</p>
            <p className="text-sm text-muted-foreground">
              {preview.description || "Custom avatar preview"}
            </p>
          </div>
          <Button className="ml-auto" variant="ghost" onClick={() => setPreview(null)}>
            Close preview
          </Button>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {list.map((avatar) => (
          <article
            key={avatar.group + avatar.name}
            className="flex flex-wrap items-center gap-3 rounded-xl border p-3"
          >
            <AvatarPhoto avatar={avatar} className="size-14" />
            <div className="min-w-0 flex-1">
              <h4 className="font-medium">{avatar.name}</h4>
              <p className="text-xs text-muted-foreground">{avatar.description}</p>
            </div>
            <div className="flex gap-1">
              <Button variant="ghost" size="sm" onClick={() => setPreview(avatar)}>
                Preview
              </Button>
              <Button
                variant={value?.name === avatar.name ? "secondary" : "outline"}
                size="sm"
                onClick={() => choose(avatar)}
              >
                {value?.name === avatar.name ? "Selected" : "Select"}
              </Button>
            </div>
          </article>
        ))}
      </div>
      {filter === "Custom avatars" ? (
        <Section title="Create custom avatar">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Avatar name"
              value={custom.name}
              onChange={(name) => setCustom({ ...custom, name })}
            />
            <Field
              label="Appearance description"
              value={custom.description}
              onChange={(description) => setCustom({ ...custom, description })}
            />
            <label className="block text-sm font-medium">
              Reference image
              <input
                className="form-input"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  if (!file) return;
                  if (
                    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
                    file.size > 5 * 1024 * 1024
                  ) {
                    setNotice("Choose a PNG, JPG, or WebP image under 5 MB.");
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => setCustom((v) => ({ ...v, image: String(reader.result) }));
                  reader.readAsDataURL(file);
                  setNotice("");
                }}
              />
            </label>
            <label className="block text-sm font-medium">
              Reference video
              <input
                className="form-input"
                type="file"
                accept="video/*"
                onChange={(e) =>
                  setCustom({ ...custom, videoName: e.currentTarget.files?.[0]?.name })
                }
              />
            </label>
          </div>
          {notice && (
            <p role="alert" className="text-sm text-destructive">
              {notice}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <AvatarPhoto avatar={custom} className="size-16" />
            <span className="text-sm text-muted-foreground">
              {custom.videoName || "Local avatar preview"}
            </span>
            <Button
              disabled={!custom.name.trim()}
              onClick={() => {
                choose({ ...custom, name: custom.name.trim() });
                setPreview(custom);
              }}
            >
              Use custom avatar
            </Button>
          </div>
        </Section>
      ) : (
        <Button variant="outline" onClick={() => setFilter("Custom avatars")}>
          <ImagePlus /> Create custom avatar
        </Button>
      )}
    </>
  );
}

export function AgentWizard({
  initial,
  close,
  save,
}: {
  initial: Agent;
  close: () => void;
  save: (value: Agent, draft: boolean) => void;
}) {
  const [value, setValue] = useState(initial);
  const [voicePreview, setVoicePreview] = useState(false);
  const change = <K extends keyof Agent>(key: K, val: Agent[K]) =>
    setValue((v) => ({ ...v, [key]: val }));
  const issues = (step: number) => {
    if (step === 0 && (!value.name.trim() || !value.designation.trim()))
      return "Enter a name and designation.";
    if (step === 1 && !value.avatar) return "Select or create an avatar.";
    if (step === 2 && (Number(value.speed) < 0.5 || Number(value.speed) > 2))
      return "Use a speaking speed between 0.5 and 2.";
    if (
      step === 5 &&
      value.permissions.discounts &&
      (value.permissions.maxDiscount < 0 || value.permissions.maxDiscount > 100)
    )
      return "Enter a discount between 0 and 100%.";
    if (
      step === 6 &&
      (!value.days.length ||
        !value.opens ||
        !value.closes ||
        value.opens >= value.closes ||
        value.maxPerDay < 1 ||
        value.concurrency < 1 ||
        value.concurrency > value.maxPerDay ||
        value.duration < 5 ||
        value.duration > 180 ||
        value.gap < 0)
    )
      return "Check working days, hours, meeting limits, duration and minimum gap.";
    return "";
  };
  const numbers = [
    ["maxPerDay", "Maximum meetings per day", 1],
    ["concurrency", "Maximum concurrent meetings", 1],
    ["duration", "Default meeting duration (minutes)", 5],
    ["gap", "Minimum gap between meetings (minutes)", 0],
  ] as const;
  return (
    <Wizard
      title={initial.id ? "Edit AI agent" : "Create AI agent"}
      steps={[
        "Identity",
        "Avatar",
        "Voice",
        "Behavior",
        "Knowledge",
        "Permissions",
        "Availability",
        "Review",
      ]}
      openClose={close}
      validate={issues}
      submitLabel={initial.id && !initial.draft ? "Save agent" : "Create agent"}
      onSave={(draft) => save(value, draft)}
      edit={!!initial.id && !initial.draft}
    >
      {(step) => {
        switch (step) {
          case 0:
            return (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Agent name"
                  value={value.name}
                  required
                  onChange={(v) => change("name", v)}
                />
                <Field
                  label="Designation"
                  value={value.designation}
                  required
                  onChange={(v) => change("designation", v)}
                />
                <Field
                  label="Gender or avatar preference"
                  value={value.avatarPreference}
                  options={["Any", "Female", "Male", "Custom"]}
                  onChange={(v) => change("avatarPreference", v)}
                />
                <Field
                  label="Department"
                  value={value.department}
                  onChange={(v) => change("department", v)}
                />
                <Field
                  label="Specialization"
                  value={value.specialization}
                  options={specialties}
                  onChange={(v) => change("specialization", v)}
                />
                <Field
                  label="Experience profile"
                  value={value.experience}
                  onChange={(v) => change("experience", v)}
                />
                <Field
                  label="Agent description"
                  value={value.description}
                  rows={3}
                  onChange={(v) => change("description", v)}
                />
              </div>
            );
          case 1:
            return (
              <AvatarLibrary value={value.avatar} choose={(avatar) => change("avatar", avatar)} />
            );
          case 2:
            return (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Voice"
                    value={value.voice}
                    options={["Anika · Female", "Maya · Female", "Avi · Male", "Leo · Male"]}
                    onChange={(v) => {
                      change("voice", v);
                      setVoicePreview(false);
                    }}
                  />
                  <Field
                    label="Primary language"
                    value={value.language}
                    options={languages}
                    onChange={(v) =>
                      setValue({
                        ...value,
                        language: v,
                        additionalLanguages: value.additionalLanguages.filter((l) => l !== v),
                      })
                    }
                  />
                  <Field
                    label="Accent preference"
                    value={value.accent}
                    options={["Indian English", "US English", "UK English", "Neutral"]}
                    onChange={(v) => change("accent", v)}
                  />
                  <Field
                    label="Speaking speed"
                    value={value.speed}
                    options={["0.75", "1.0", "1.25", "1.5"]}
                    onChange={(v) => change("speed", v)}
                  />
                  <Field
                    label="Voice tone"
                    value={value.tone}
                    options={[
                      "Professional",
                      "Friendly",
                      "Confident",
                      "Consultative",
                      "Energetic",
                      "Calm",
                    ]}
                    onChange={(v) => change("tone", v)}
                  />
                </div>
                <Section title="Additional languages">
                  <Choices
                    labels={languages.filter((l) => l !== value.language)}
                    selected={value.additionalLanguages}
                    onChange={(v) => change("additionalLanguages", v)}
                  />
                </Section>
                <Button variant="outline" onClick={() => setVoicePreview(!voicePreview)}>
                  <Mic /> {voicePreview ? "Close voice preview" : "Preview voice"}
                </Button>
                {voicePreview && (
                  <p role="status" className="rounded-xl bg-secondary p-3 text-sm">
                    Simulated preview · {value.voice} · {value.tone} · {value.speed}×. “Hi, I’m{" "}
                    {value.name || "your Sales360 advisor"}. How can I help you today?”
                  </p>
                )}
              </>
            );
          case 3:
            return (
              <div className="grid gap-4 sm:grid-cols-2">
                {agentBehavior.map((label) => (
                  <Field
                    key={label}
                    label={label}
                    value={value.behavior[label] ?? ""}
                    rows={3}
                    onChange={(v) => change("behavior", { ...value.behavior, [label]: v })}
                  />
                ))}
              </div>
            );
          case 4:
            return (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  {knowledgeKinds.map((label) => (
                    <Field
                      key={label}
                      label={label}
                      value={value.knowledge[label] ?? ""}
                      rows={2}
                      onChange={(v) => change("knowledge", { ...value.knowledge, [label]: v })}
                    />
                  ))}
                </div>
                <Section title="Existing documents">
                  <Choices
                    labels={mockDocuments}
                    selected={value.documents}
                    onChange={(v) => change("documents", v)}
                  />
                </Section>
                <Resources value={value.files} onChange={(v) => change("files", v)} />
              </>
            );
          case 5:
            return (
              <>
                <div className="grid gap-1 sm:grid-cols-2">
                  {permissionOptions.map(([key, label]) => (
                    <Check
                      key={key}
                      label={label}
                      value={value.permissions[key]}
                      onChange={(v) => change("permissions", { ...value.permissions, [key]: v })}
                    />
                  ))}
                </div>
                {value.permissions.discounts && (
                  <Field
                    label="Maximum authorized discount (%)"
                    type="number"
                    min={0}
                    max={100}
                    value={value.permissions.maxDiscount}
                    onChange={(v) =>
                      change("permissions", { ...value.permissions, maxDiscount: Number(v) })
                    }
                  />
                )}
                <Field
                  label="Human transfer conditions"
                  rows={3}
                  value={value.permissions.transfer}
                  onChange={(v) => change("permissions", { ...value.permissions, transfer: v })}
                />
              </>
            );
          case 6:
            return (
              <>
                <Section title="Working days">
                  <Choices
                    labels={weekdays}
                    selected={value.days}
                    onChange={(v) => change("days", v)}
                  />
                </Section>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Available from"
                    type="time"
                    value={value.opens}
                    onChange={(v) => change("opens", v)}
                  />
                  <Field
                    label="Available until"
                    type="time"
                    value={value.closes}
                    onChange={(v) => change("closes", v)}
                  />
                  <Field
                    label="Time zone"
                    options={zones}
                    value={value.zone}
                    onChange={(v) => change("zone", v)}
                  />
                  {numbers.map(([key, label, min]) => (
                    <Field
                      key={key}
                      label={label}
                      type="number"
                      min={min}
                      value={value[key]}
                      onChange={(v) => change(key, Number(v))}
                    />
                  ))}
                </div>
                <Check
                  label="Eligible for automatic assignment"
                  value={value.auto}
                  onChange={(v) => change("auto", v)}
                />
              </>
            );
          default:
            return (
              <>
                <AvatarPhoto avatar={value.avatar} className="size-20" />
                <AgentConfiguration agent={value} />
              </>
            );
        }
      }}
    </Wizard>
  );
}
