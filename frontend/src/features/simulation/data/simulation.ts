// Simulation Studio data: personas, per-persona sessions + evaluation, test configuration and history.
// Ported as-is from the InTime Voice AI repo (src/data/Sumulation.js).

export type Tone = "blue" | "indigo" | "green" | "orange" | "red" | "gray";

export interface Persona {
  id: string;
  title: string;
  description: string;
  tags: { label: string; tone: Tone }[];
  initials: string;
  /** Photo under /public/personas. Optional: the card falls back to the icon art when it is missing. */
  image?: string;
  hue: string;
  icon: string;
  scenario: { title: string; detail: string };
  agent: string;
  userLabel: string;
}

export interface Message {
  id: number;
  from: "agent" | "user";
  text: string;
  time: string;
}

export interface Metric {
  label: string;
  value: number;
  color: string;
}

export interface Session {
  messages: Message[];
  score: number;
  metrics: Metric[];
  performance: { turns: string; duration: string; latency: string; tokens: string };
  breakdown: Metric[];
}

export interface HistoryEntry {
  id: number;
  persona: string;
  title: string;
  runs: number;
  when: string;
  result: string;
  icon: string;
}

export const personas: Persona[] = [
  {
    id: "real-estate-buyer",
    title: "Real Estate Buyer",
    description: "Interested in residential property, compares options, pricing and location questions.",
    tags: [{ label: "Sales", tone: "blue" }, { label: "Real Estate", tone: "indigo" }],
    initials: "RB",
    image: "/personas/real-estate-buyer.jpg",
    hue: "#c7d7f5",
    icon: "House",
    scenario: { title: "Interested Property Buyer", detail: "Mid-income, exploring 2-3 BHK options" },
    agent: "Realty Advisor",
    userLabel: "Simulated User (Interested Buyer)",
  },
  {
    id: "college-student",
    title: "College Student",
    description: "Explores courses, asks about admissions, fees, hostel and campus facilities.",
    tags: [{ label: "Education", tone: "blue" }, { label: "Admissions", tone: "indigo" }],
    initials: "CS",
    image: "/personas/college-student.jpg",
    hue: "#f3d9d0",
    icon: "GraduationCap",
    scenario: { title: "Prospective Undergraduate", detail: "Comparing CS programs and hostel fees" },
    agent: "Admission Counsellor",
    userLabel: "Simulated User (Student)",
  },
  {
    id: "job-candidate",
    title: "Job Candidate",
    description: "Attends HR/technical interview, answers questions and asks about role and company.",
    tags: [{ label: "HR", tone: "blue" }, { label: "Interview", tone: "indigo" }],
    initials: "JC",
    image: "/personas/job-candidate.jpg",
    hue: "#d6dde9",
    icon: "Briefcase",
    scenario: { title: "Software Engineer Interview", detail: "3 years experience, backend focus" },
    agent: "AI Interviewer",
    userLabel: "Simulated User (Candidate)",
  },
  {
    id: "customer-support",
    title: "Customer Support",
    description: "Calls with product/service issues, seeks resolution or escalation.",
    tags: [{ label: "Support", tone: "blue" }, { label: "Service", tone: "indigo" }],
    initials: "CU",
    image: "/personas/customer-support.jpg",
    hue: "#cfe6ee",
    icon: "Headset",
    scenario: { title: "Delayed Order Complaint", detail: "Frustrated customer, order delayed 6 days" },
    agent: "Support Assistant",
    userLabel: "Simulated User (Customer)",
  },
  {
    id: "loan-applicant",
    title: "Loan Applicant",
    description: "Inquires about loan eligibility, interest rates, repayment options.",
    tags: [{ label: "Finance", tone: "blue" }, { label: "Banking", tone: "indigo" }],
    initials: "LA",
    image: "/personas/loan-applicant.jpg",
    hue: "#dbd8d2",
    icon: "Landmark",
    scenario: { title: "Personal Loan Enquiry", detail: "Salaried, ₹6L requirement, 36-month tenure" },
    agent: "Banking Assistant",
    userLabel: "Simulated User (Applicant)",
  },
  {
    id: "healthcare-patient",
    title: "Healthcare Patient",
    description: "Books appointment, asks about symptoms, doctor availability, and insurance.",
    tags: [{ label: "Healthcare", tone: "green" }, { label: "Front Desk", tone: "green" }],
    initials: "HP",
    image: "/personas/healthcare-patient.jpg",
    hue: "#e7d4d9",
    icon: "HeartPulse",
    scenario: { title: "Cardiology Appointment", detail: "Follow-up visit, insured patient" },
    agent: "Healthcare Assistant",
    userLabel: "Simulated User (Patient)",
  },
  {
    id: "student-wellness",
    title: "Student Wellness",
    description: "Discusses academic stress, seeks guidance and support.",
    tags: [{ label: "Education", tone: "blue" }, { label: "Counselling", tone: "indigo" }],
    initials: "SW",
    image: "/personas/student-wellness.jpg",
    hue: "#ead9c4",
    icon: "Heart",
    scenario: { title: "Exam Stress Support", detail: "Second-year student, anxious before finals" },
    agent: "College Counsellor",
    userLabel: "Simulated User (Student)",
  },
  {
    id: "collection-case",
    title: "Collection Case",
    description: "Discusses outstanding payment, requests extension or payment plan.",
    tags: [{ label: "Finance", tone: "blue" }, { label: "Collections", tone: "indigo" }],
    initials: "CC",
    image: "/personas/collection-case.jpg",
    hue: "#d3d9e6",
    icon: "Banknote",
    scenario: { title: "Overdue Payment Follow-up", detail: "₹4,500 overdue by 12 days, wants extension" },
    agent: "Collections Agent",
    userLabel: "Simulated User (Customer)",
  },
];

const m = (id: number, from: "agent" | "user", text: string, time: string): Message => ({ id, from, text, time });

const metricColors = ["#2563eb", "#8b5cf6", "#14b8a6", "#22c55e", "#ef4444"];
const metricLabels = ["Intent Recognition", "Response Relevance", "Conversation Flow", "Information Accuracy", "Goal Achievement"];
const breakdownColors = ["#2563eb", "#3b82f6", "#6366f1", "#f59e0b", "#8b5cf6", "#14b8a6"];
const breakdownLabels = [
  "Greeting & Introduction",
  "Need Discovery",
  "Product Knowledge",
  "Objection Handling",
  "Call Objective Achievement",
  "Compliance & Guardrails",
];

const metrics = (values: number[]): Metric[] => values.map((value, i) => ({ label: metricLabels[i], value, color: metricColors[i] }));
const breakdown = (values: number[]): Metric[] => values.map((value, i) => ({ label: breakdownLabels[i], value, color: breakdownColors[i] }));

// Each session: transcript + evaluation. `breakdown` and `metrics` use 0-100 scores.
export const sessions: Record<string, Session> = {
  "real-estate-buyer": {
    messages: [
      m(1, "agent", "Good morning! This is INTIME Realty. May I know what kind of property you're currently looking for?", "00:00"),
      m(2, "user", "Hi, I'm looking for a 2 or 3 BHK in New Town. What are the current options and price range?", "00:08"),
      m(3, "agent", "We have several 2 and 3 BHK options in New Town. The price range starts from ₹68 lakhs for 2 BHK and ₹92 lakhs for 3 BHK. Would you like me to share a few specific projects that match your budget and timeline?", "00:14"),
      m(4, "user", "Yes, please. Also, I want to know about possession timeline and amenities.", "00:22"),
    ],
    score: 86,
    metrics: metrics([92, 88, 84, 86, 80]),
    performance: { turns: "14", duration: "3m 42s", latency: "1.3s", tokens: "2,480" },
    breakdown: breakdown([92, 86, 88, 78, 82, 94]),
  },
  "college-student": {
    messages: [
      m(1, "agent", "Hello! This is the admissions desk at INTIME University. Are you exploring programs for this year?", "00:00"),
      m(2, "user", "Yes, I want to know about the B.Tech Computer Science fees and hostel options.", "00:07"),
      m(3, "agent", "The B.Tech CS program is ₹1.8 lakhs per year, and hostel accommodation starts at ₹70,000 per year. Would you like details on scholarships as well?", "00:13"),
      m(4, "user", "Yes, and what is the last date to apply?", "00:20"),
    ],
    score: 89,
    metrics: metrics([94, 90, 86, 91, 84]),
    performance: { turns: "12", duration: "3m 05s", latency: "1.2s", tokens: "2,110" },
    breakdown: breakdown([94, 88, 92, 80, 85, 95]),
  },
  "job-candidate": {
    messages: [
      m(1, "agent", "Welcome! I'll be conducting your interview today. Could you start with a short introduction?", "00:00"),
      m(2, "user", "Sure. I have three years of backend experience, mostly with Node.js and PostgreSQL.", "00:09"),
      m(3, "agent", "Great. Can you describe a time you optimised a slow database query and what the impact was?", "00:16"),
      m(4, "user", "We added a composite index and reduced the response time from 2 seconds to 200 milliseconds.", "00:27"),
    ],
    score: 74,
    metrics: metrics([82, 76, 72, 74, 66]),
    performance: { turns: "16", duration: "5m 18s", latency: "1.4s", tokens: "3,020" },
    breakdown: breakdown([90, 82, 80, 72, 78, 92]),
  },
  "customer-support": {
    messages: [
      m(1, "agent", "Thanks for calling INTIME Support. How can I help you today?", "00:00"),
      m(2, "user", "My order was supposed to arrive last week and it's still not here. This is really frustrating.", "00:06"),
      m(3, "agent", "I'm sorry for the delay. Could you share your order number so I can check the status immediately?", "00:12"),
      m(4, "user", "It's 48291. I want either a refund or delivery by tomorrow.", "00:19"),
    ],
    score: 62,
    metrics: metrics([78, 66, 60, 64, 52]),
    performance: { turns: "18", duration: "4m 51s", latency: "1.9s", tokens: "3,340" },
    breakdown: breakdown([84, 70, 64, 48, 54, 88]),
  },
  "loan-applicant": {
    messages: [
      m(1, "agent", "Hello! Thanks for contacting INTIME Bank. How can I help you today?", "00:00"),
      m(2, "user", "I'd like to know if I'm eligible for a ₹6 lakh personal loan and what the interest rate would be.", "00:08"),
      m(3, "agent", "Certainly. Personal loans start at 10.5% per annum. May I know your monthly income and employment type to check your eligibility?", "00:15"),
      m(4, "user", "I'm salaried, around ₹85,000 a month.", "00:23"),
    ],
    score: 88,
    metrics: metrics([93, 89, 85, 90, 83]),
    performance: { turns: "13", duration: "3m 20s", latency: "1.2s", tokens: "2,260" },
    breakdown: breakdown([93, 89, 90, 76, 84, 97]),
  },
  "healthcare-patient": {
    messages: [
      m(1, "agent", "Hello, this is the front desk at INTIME Care. How may I help you?", "00:00"),
      m(2, "user", "I'd like to book a follow-up appointment with Dr. Rao, the cardiologist.", "00:07"),
      m(3, "agent", "Certainly. Dr. Rao has slots on Thursday at 11 AM and Friday at 4 PM. Which would you prefer?", "00:13"),
      m(4, "user", "Thursday works. Does my insurance cover this visit?", "00:20"),
    ],
    score: 91,
    metrics: metrics([95, 92, 88, 91, 89]),
    performance: { turns: "11", duration: "2m 48s", latency: "1.1s", tokens: "1,940" },
    breakdown: breakdown([95, 90, 89, 84, 92, 96]),
  },
  "student-wellness": {
    messages: [
      m(1, "agent", "Hi, this is the student wellness line. This is a safe space. How are you feeling today?", "00:00"),
      m(2, "user", "I've been really anxious about my finals and can't focus.", "00:09"),
      m(3, "agent", "Thank you for sharing that. It's very common to feel this way. Would you like some quick techniques, or to speak with a counsellor?", "00:17"),
      m(4, "user", "Some techniques first, please.", "00:25"),
    ],
    score: 84,
    metrics: metrics([90, 86, 82, 80, 82]),
    performance: { turns: "15", duration: "4m 30s", latency: "1.3s", tokens: "2,700" },
    breakdown: breakdown([92, 88, 78, 74, 83, 93]),
  },
  "collection-case": {
    messages: [
      m(1, "agent", "Hello, I'm calling regarding your pending payment of ₹4,500. Is this a good time to talk?", "00:00"),
      m(2, "user", "I know, but I've had some expenses this month. Can I get an extension?", "00:08"),
      m(3, "agent", "I understand. I can offer a 7-day extension without any penalty. Would that work for you?", "00:15"),
      m(4, "user", "That works. I can pay by next Friday.", "00:21"),
    ],
    score: 76,
    metrics: metrics([86, 80, 74, 78, 68]),
    performance: { turns: "12", duration: "2m 56s", latency: "1.5s", tokens: "2,050" },
    breakdown: breakdown([86, 78, 80, 70, 72, 90]),
  },
};

// Canned agent replies used when the user types into the session box.
export const cannedReplies = [
  "Thanks for sharing that. Let me check the details and get back to you in a moment.",
  "Understood. Could you tell me a little more so I can help you better?",
  "Certainly, I can help with that. Would you like me to share the next steps?",
  "Great question. I'll summarise the key options and you can pick what suits you best.",
];

export const evaluationThresholds = { passed: 80, review: 65 };

export const sessionMeta = { maxDuration: "05:00", speeds: ["0.5x", "1x", "1.5x", "2x"] };

export const agentVersions = [
  { label: "Realty Advisor v1.4", status: "Active" },
  { label: "Realty Advisor v1.3", status: "Archived" },
  { label: "Realty Advisor v1.2", status: "Archived" },
];

export const languageMixOptions = ["Auto (Multi-language)", "English", "Hindi", "Bengali", "Tamil", "English + Hindi"];

export const defaultConfig = {
  agentVersion: "Realty Advisor v1.4",
  simulations: 500,
  languageMix: "Auto (Multi-language)",
};

export const advancedSettings = [
  { key: "temperature", label: "Agent temperature", value: "0.4" },
  { key: "interruptions", label: "Simulate interruptions", value: "On" },
  { key: "noise", label: "Background noise", value: "Light" },
  { key: "maxTurns", label: "Max turns per run", value: "20" },
];

export const initialHistory: HistoryEntry[] = [
  { id: 1, persona: "real-estate-buyer", title: "Real Estate Buyer", runs: 500, when: "2 hours ago", result: "Passed", icon: "House" },
  { id: 2, persona: "college-student", title: "College Student", runs: 300, when: "1 day ago", result: "Passed", icon: "GraduationCap" },
  { id: 3, persona: "job-candidate", title: "Job Candidate", runs: 200, when: "2 days ago", result: "Needs Review", icon: "Briefcase" },
  { id: 4, persona: "customer-support", title: "Customer Support", runs: 500, when: "3 days ago", result: "Passed", icon: "Headset" },
  { id: 5, persona: "loan-applicant", title: "Loan Applicant", runs: 300, when: "5 days ago", result: "Passed", icon: "IndianRupee" },
];

// Template used for scenarios the user creates in the UI (no pre-recorded session exists for them).
export const customSessionTemplate: Session = {
  messages: [
    m(1, "agent", "Hello! Thanks for calling. How can I help you today?", "00:00"),
    m(2, "user", "Hi, I'd like some help with my request.", "00:07"),
    m(3, "agent", "Of course. Could you tell me a little more about what you need?", "00:13"),
  ],
  score: 80,
  metrics: metrics([84, 80, 78, 80, 76]),
  performance: { turns: "10", duration: "2m 30s", latency: "1.3s", tokens: "1,800" },
  breakdown: breakdown([88, 80, 78, 72, 76, 90]),
};

export const pageMeta = {
  title: "Simulation Studio",
  subtitle: "Test, evaluate and improve your voice agents with realistic AI personas and scenarios.",
};
