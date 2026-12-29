export const platforms = ["Google Meet", "Zoom", "Microsoft Teams", "Custom Meeting Link"] as const;
export const statuses = [
  "Draft",
  "Unassigned",
  "Assigned",
  "Scheduled",
  "Ready",
  "In Progress",
  "Completed",
  "Rescheduled",
  "Cancelled",
  "No Show",
  "Failed",
] as const;
export const outcomes = [
  "Qualified",
  "Interested",
  "Follow-up Required",
  "Proposal Requested",
  "Negotiation Pending",
  "Converted",
  "Not Interested",
  "Inconclusive",
] as const;
export const specialties = [
  "General Sales Executive",
  "Business Development Executive",
  "Sales Consultant",
  "Product Demo Specialist",
  "Negotiation Specialist",
  "Sales Closer",
  "Customer Relationship Executive",
  "Industry-Specific Specialist",
];
export const meetingTypes = [
  "Discovery Call",
  "Sales Consultation",
  "Product Demonstration",
  "Service Presentation",
  "Pricing Discussion",
  "Negotiation",
  "Follow-up Meeting",
  "Closing Meeting",
  "Customer Onboarding",
  "Custom Meeting",
];
export const languages = [
  "English",
  "Hindi",
  "Bengali",
  "Tamil",
  "Telugu",
  "Marathi",
  "Kannada",
  "Spanish",
];
export const zones = ["Asia/Kolkata", "Asia/Dubai", "Europe/London", "America/New_York", "UTC"];
export const resourceKinds = [
  "Product Brochure",
  "Service Document",
  "Pricing Document",
  "Sales Presentation",
  "Customer Proposal",
  "FAQ",
  "Reference Material",
];
export const knowledgeKinds = [
  "Company Information",
  "Product Knowledge",
  "Service Knowledge",
  "Pricing Information",
  "Frequently Asked Questions",
  "Sales Scripts",
  "Competitor Information",
  "Case Studies",
  "Custom Knowledge Documents",
];
export const mockDocuments = [
  "Sales360 service catalogue",
  "Product demo guide",
  "Pricing and approval policy",
  "Discovery call playbook",
];
export const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const eventTypes = [
  "Appointment Created",
  "Appointment Updated",
  "Agent Assigned",
  "Meeting Scheduled",
  "Meeting Started",
  "Meeting Completed",
  "Meeting Failed",
  "Human Takeover Requested",
];
export const integrations = [
  ["Google Meet", "Join customer meetings"],
  ["Zoom", "Join scheduled demonstrations"],
  ["Microsoft Teams", "Join enterprise meetings"],
  ["Google Calendar", "Sync appointments"],
  ["AI Avatar Provider", "Render an agent’s video"],
  ["AI Voice Provider", "Generate the agent’s speech"],
  ["AI Language Model", "Power agent conversations"],
  ["CRM", "Sync leads and outcomes"],
  ["Workflow Automation", "Trigger follow-up workflows"],
  ["Webhooks", "Deliver meeting events"],
];

export type Platform = (typeof platforms)[number];
export type Status = (typeof statuses)[number];
export type Outcome = (typeof outcomes)[number];
export type Resource = { id: string; name: string; size: number; type: string; category: string };
export type Customer = {
  name: string;
  company: string;
  designation: string;
  email: string;
  phone: string;
  industry: string;
  source: string;
  requirements: string;
  notes: string;
};
export type Avatar = {
  name: string;
  description: string;
  group: "Female" | "Male" | "Custom";
  image?: string;
  videoName?: string | undefined;
};
export type Agent = {
  id: string;
  name: string;
  designation: string;
  department: string;
  avatarPreference: string;
  specialization: string;
  experience: string;
  description: string;
  avatar: Avatar | null;
  voice: string;
  language: string;
  additionalLanguages: string[];
  accent: string;
  speed: string;
  tone: string;
  behavior: Record<string, string>;
  knowledge: Record<string, string>;
  documents: string[];
  files: Resource[];
  permissions: {
    pricing: boolean;
    discounts: boolean;
    maxDiscount: number;
    negotiate: boolean;
    followUp: boolean;
    proposals: boolean;
    closingApproval: boolean;
    disclosure: boolean;
    transfer: string;
  };
  days: string[];
  opens: string;
  closes: string;
  zone: string;
  maxPerDay: number;
  concurrency: number;
  duration: number;
  gap: number;
  auto: boolean;
  active: boolean;
  draft: boolean;
  archived?: boolean;
  activity: string[];
};
export type Meeting = {
  id: string;
  customer: Customer;
  title: string;
  type: string;
  agenda: string[];
  objective: string;
  discussion: string;
  expected: string;
  products: string;
  instructions: string;
  context: string;
  agentId: string;
  language: string;
  override: boolean;
  behavior: Record<string, string>;
  mode: "Scheduled" | "Instant";
  date: string;
  time: string;
  duration: number;
  zone: string;
  platform: Platform;
  linkMode: "Existing link" | "Generate in future";
  link: string;
  joinEarly: number;
  files: Resource[];
  status: Status;
  history?: {
    outcome: Outcome;
    lead: string;
    followUp: boolean;
    duration: number;
    summary: string;
    sentiment: string;
    qualification: string;
    objections: string;
    questions: string;
    negotiation: string;
    next: string;
  };
  activity: string[];
  startedAt?: number | undefined;
  monitor?: {
    status: "Waiting" | "Presenting" | "Paused" | "Human in control";
    human: boolean;
    agenda: number;
  };
};
export type Settings = {
  platform: Platform;
  duration: number;
  zone: string;
  autoJoin: boolean;
  joinEarly: number;
  reminder: string;
  rule: "Manual" | "Automatic" | "Round-robin" | "Availability" | "Specialization";
  notifications: string[];
  events: string[];
  integrationNotes: Record<string, string>;
};
export const defaults: Settings = {
  platform: "Google Meet",
  duration: 30,
  zone: "Asia/Kolkata",
  autoJoin: false,
  joinEarly: 5,
  reminder: "30 minutes before",
  rule: "Specialization",
  notifications: ["Upcoming meeting", "Human intervention"],
  events: [],
  integrationNotes: {},
};
export const avatars: Avatar[] = [
  {
    name: "Ananya",
    description: "Charcoal blazer · neutral studio",
    group: "Female",
    image: "/ai-sales-agent/ananya.jpg",
  },
  {
    name: "Arjun",
    description: "Navy jacket · soft daylight",
    group: "Male",
    image: "/ai-sales-agent/arjun.jpg",
  },
  {
    name: "Maya",
    description: "Light grey blazer · neutral studio",
    group: "Female",
    image: "/ai-sales-agent/maya.jpg",
  },
  {
    name: "Daniel",
    description: "Slate blazer · cool studio tones",
    group: "Male",
    image: "/ai-sales-agent/daniel.jpg",
  },
];
export const customers: Customer[] = [
  {
    name: "Nisha Patel",
    company: "Harbour & Finch",
    designation: "Retail Director",
    email: "nisha@harbourfinch.example",
    phone: "+91 90000 10001",
    industry: "Retail",
    source: "Website",
    requirements: "Demonstrate a multichannel enquiry workflow for three stores.",
    notes: "Currently tracking inbound enquiries in a shared spreadsheet.",
  },
  {
    name: "Karan Shah",
    company: "Northstar Health",
    designation: "Operations Lead",
    email: "karan@northstar.example",
    phone: "+91 90000 10002",
    industry: "Healthcare",
    source: "Referral",
    requirements: "Scope patient enquiry routing and appointment reminders.",
    notes: "Needs custom reporting for two locations.",
  },
  {
    name: "Tara Rao",
    company: "Fieldwork Studios",
    designation: "Founder",
    email: "tara@fieldwork.example",
    phone: "+91 90000 10003",
    industry: "Professional services",
    source: "WhatsApp",
    requirements: "Review rollout and pricing for a five-person sales team.",
    notes: "Requested a phased implementation.",
  },
  {
    name: "Dev Khanna",
    company: "Kinfolk Home",
    designation: "E-commerce Manager",
    email: "dev@kinfolk.example",
    phone: "+91 90000 10004",
    industry: "E-commerce",
    source: "Email",
    requirements: "See how AI can qualify incoming product enquiries.",
    notes: "Wants a pilot before the next product launch.",
  },
];
const emptyCustomer: Customer = {
  name: "",
  company: "",
  designation: "",
  email: "",
  phone: "",
  industry: "",
  source: "",
  requirements: "",
  notes: "",
};
export function newAgent(): Agent {
  return {
    id: "",
    name: "",
    designation: "",
    department: "Sales",
    avatarPreference: "Any",
    specialization: specialties[0]!,
    experience: "",
    description: "",
    avatar: null,
    voice: "Anika · Female",
    language: "English",
    additionalLanguages: [],
    accent: "Indian English",
    speed: "1.0",
    tone: "Consultative",
    behavior: {},
    knowledge: {},
    documents: [],
    files: [],
    permissions: {
      pricing: false,
      discounts: false,
      maxDiscount: 0,
      negotiate: false,
      followUp: true,
      proposals: false,
      closingApproval: true,
      disclosure: true,
      transfer: "",
    },
    days: weekdays.slice(0, 5),
    opens: "09:00",
    closes: "18:00",
    zone: defaults.zone,
    maxPerDay: 5,
    concurrency: 1,
    duration: 30,
    gap: 15,
    auto: true,
    active: true,
    draft: false,
    activity: [],
  };
}
export function newMeeting(settings: Settings, agentId = "", instant = false): Meeting {
  return {
    id: "",
    customer: { ...emptyCustomer },
    title: "",
    type: meetingTypes[0]!,
    agenda: [""],
    objective: "",
    discussion: "",
    expected: "",
    products: "",
    instructions: "",
    context: "",
    agentId,
    language: "English",
    override: false,
    behavior: {},
    mode: instant ? "Instant" : "Scheduled",
    date: "",
    time: "10:00",
    duration: settings.duration,
    zone: settings.zone,
    platform: settings.platform,
    linkMode: "Existing link",
    link: "",
    joinEarly: settings.joinEarly,
    files: [],
    status: "Draft",
    activity: [],
  };
}
export function zonedParts(epoch: number, zone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    })
      .formatToParts(epoch)
      .map(({ type, value }) => [type, value]),
  );
  return {
    date: [parts["year"], parts["month"], parts["day"]].join("-"),
    time: [parts["hour"], parts["minute"]].join(":"),
    weekday: parts["weekday"] ?? "",
  };
}
export function meetingStart(meeting: Meeting) {
  if (!meeting.date || !meeting.time) return Number.NaN;
  const wall = Date.parse(meeting.date + "T" + meeting.time + ":00Z");
  if (!Number.isFinite(wall)) return Number.NaN;
  let candidate = wall;
  for (let i = 0; i < 3; i += 1) {
    const { date, time } = zonedParts(candidate, meeting.zone);
    const delta = wall - Date.parse(date + "T" + time + ":00Z");
    if (!delta) return candidate;
    candidate += delta;
  }
  return Number.NaN;
}
export const terminal = (status: Status) =>
  ["Completed", "Cancelled", "No Show", "Failed"].includes(status);
export const upcoming = (meeting: Meeting) =>
  !terminal(meeting.status) && !["Draft", "In Progress"].includes(meeting.status);
export const when = (meeting: Meeting) =>
  meeting.date
    ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(
        Date.parse(meeting.date + "T00:00:00Z"),
      ) +
      " · " +
      meeting.time
    : "Unscheduled";
export function availability(agent: Agent, meetings: Meeting[]) {
  if (!agent.active || agent.draft) return "Inactive";
  if (meetings.some((m) => m.agentId === agent.id && m.status === "In Progress"))
    return "In Meeting";
  return meetings.some((m) => m.agentId === agent.id && upcoming(m)) ? "Scheduled" : "Available";
}
export function assignmentIssue(
  meeting: Meeting,
  agent: Agent,
  meetings: Meeting[],
  now = Date.now(),
) {
  if (!agent.active || agent.draft) return "This agent is inactive.";
  if (![agent.language, ...agent.additionalLanguages].includes(meeting.language))
    return "This agent does not support the meeting language.";
  const start = meeting.mode === "Instant" ? now : meetingStart(meeting);
  const other = meetings.filter(
    (m) =>
      m.id !== meeting.id && m.agentId === agent.id && (upcoming(m) || m.status === "In Progress"),
  );
  if (!Number.isFinite(start)) return "";
  const end = start + meeting.duration * 60000;
  const local = zonedParts(start, agent.zone);
  if (
    meeting.mode !== "Instant" &&
    (!agent.days.includes(local.weekday) ||
      local.time < agent.opens ||
      zonedParts(end, agent.zone).date !== local.date ||
      zonedParts(end, agent.zone).time > agent.closes)
  )
    return "The meeting falls outside this agent’s working hours.";
  const intervals = other.map((m) => {
    const startAt = m.status === "In Progress" ? (m.startedAt ?? now) : meetingStart(m);
    const estimatedEnd = startAt + m.duration * 60000;
    return [
      startAt,
      m.status === "In Progress" ? Math.max(now + 60000, estimatedEnd) : estimatedEnd,
    ] as const;
  });
  if (
    intervals.filter(([a]) => Number.isFinite(a) && zonedParts(a, agent.zone).date === local.date)
      .length >= agent.maxPerDay
  )
    return "This agent reached the daily meeting limit.";
  const gap = agent.gap * 60000;
  const overlapping = intervals.filter(([a, b]) => start < b + gap && end + gap > a);
  const checkpoints = [
    start,
    ...overlapping.map(([a]) => a - gap).filter((a) => a > start && a < end),
  ];
  if (
    checkpoints.some(
      (t) =>
        overlapping.filter(([a, b]) => t >= a - gap && t < b + gap).length >= agent.concurrency,
    )
  )
    return "This time overlaps another assignment or its required break.";
  return "";
}

export function mockData(now = Date.now()) {
  const date = (offset: number) => zonedParts(now + offset * 86400000, defaults.zone).date;
  const agents = [
    {
      ...newAgent(),
      id: "AG-01",
      name: "Ananya Sen",
      designation: "Senior Sales Consultant",
      specialization: "Sales Consultant",
      avatar: avatars[0]!,
      additionalLanguages: ["Hindi", "Bengali"],
      days: [...weekdays],
      activity: ["Activated for sales consultations."],
    },
    {
      ...newAgent(),
      id: "AG-02",
      name: "Arjun Mehta",
      designation: "Product Demo Specialist",
      specialization: "Product Demo Specialist",
      avatar: avatars[1]!,
      voice: "Avi · Male",
      additionalLanguages: ["Hindi"],
      days: [...weekdays],
      activity: ["Product demo playbook assigned."],
    },
    {
      ...newAgent(),
      id: "AG-03",
      name: "Maya Brooks",
      designation: "Business Development Executive",
      specialization: "Business Development Executive",
      avatar: avatars[2]!,
      accent: "US English",
      days: [...weekdays],
      activity: ["Discovery call playbook assigned."],
    },
    {
      ...newAgent(),
      id: "AG-04",
      name: "Daniel Park",
      designation: "Negotiation Specialist",
      specialization: "Negotiation Specialist",
      avatar: avatars[3]!,
      voice: "Leo · Male",
      active: false,
      activity: ["Availability paused."],
    },
  ];
  const sample = (
    id: number,
    title: string,
    customer: number,
    agentId: string,
    offset: number,
    time: string,
    status: Status,
    type: string,
    platform: Platform = "Google Meet",
  ): Meeting => ({
    ...newMeeting(defaults, agentId),
    id: "MTG-" + (1040 + id),
    title,
    customer: customers[customer]!,
    date: date(offset),
    time,
    status,
    type,
    platform,
    agenda: [
      "Confirm priorities and success criteria",
      "Walk through the proposed workflow",
      "Agree on next steps",
    ],
    objective: customers[customer]!.requirements,
    activity: ["Sample appointment added to the schedule."],
  });
  const closed = (
    outcome: Outcome,
    lead: string,
    followUp: boolean,
  ): NonNullable<Meeting["history"]> => ({
    outcome,
    lead,
    followUp,
    duration: 27,
    summary:
      "The customer described their current workflow and agreed on success criteria for a pilot.",
    sentiment: "Positive",
    qualification: "Decision-maker involved. Implementation scope and budget under review.",
    objections: "Concern about staff onboarding time.",
    questions: "Can we pilot the workflow with a single team?",
    negotiation: "Commercial terms remain subject to staff approval.",
    next: "Share the pilot scope and confirm the next meeting.",
  });
  return {
    agents,
    meetings: [
      sample(
        8,
        "Retail sales workflow demo",
        0,
        "AG-02",
        1,
        "10:30",
        "Ready",
        "Product Demonstration",
      ),
      sample(
        9,
        "Patient enquiry consultation",
        1,
        "AG-01",
        2,
        "14:00",
        "Scheduled",
        "Sales Consultation",
        "Microsoft Teams",
      ),
      sample(
        10,
        "Rollout and pricing discussion",
        2,
        "",
        4,
        "11:00",
        "Unassigned",
        "Pricing Discussion",
        "Zoom",
      ),
      sample(
        11,
        "Inbound qualification discovery",
        3,
        "AG-03",
        5,
        "14:30",
        "Assigned",
        "Discovery Call",
      ),
      {
        ...sample(
          4,
          "Q1 e-commerce pilot review",
          3,
          "AG-02",
          -2,
          "11:30",
          "Completed",
          "Product Demonstration",
        ),
        history: closed("Converted", "Won", false),
      },
      {
        ...sample(
          2,
          "Fieldwork sales discovery",
          2,
          "AG-01",
          -5,
          "14:00",
          "Completed",
          "Discovery Call",
          "Zoom",
        ),
        history: closed("Proposal Requested", "Qualified", true),
      },
      {
        ...sample(
          1,
          "Retail platform fit review",
          0,
          "AG-03",
          -8,
          "10:00",
          "Completed",
          "Sales Consultation",
        ),
        history: closed("Qualified", "Qualified", true),
      },
    ],
  };
}
