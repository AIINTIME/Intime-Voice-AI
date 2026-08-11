export const kpis = [
  {
    label: "Total Calls Today",
    value: "1,842",
    trend: "+12.4%",
    trendUp: true,
    icon: "Phone" as const,
    spark: [12, 18, 14, 22, 19, 26, 24, 30, 28, 34],
  },
  {
    label: "Inbound Success Rate",
    value: "94.2%",
    trend: "+1.8%",
    trendUp: true,
    icon: "PhoneIncoming" as const,
    spark: [88, 90, 89, 91, 92, 91, 93, 92, 94, 94],
  },
  {
    label: "Active Agents",
    value: "6",
    trend: "0",
    trendUp: true,
    icon: "Bot" as const,
    spark: [6, 6, 6, 5, 6, 6, 6, 6, 6, 6],
  },
  {
    label: "Open Breaches",
    value: "3",
    trend: "-2",
    trendUp: true,
    icon: "ShieldAlert" as const,
    spark: [9, 8, 7, 8, 6, 5, 6, 4, 4, 3],
  },
  {
    label: "Avg. Call Duration",
    value: "3m 42s",
    trend: "-0.3%",
    trendUp: false,
    icon: "Timer" as const,
    spark: [220, 224, 218, 226, 221, 219, 223, 222, 225, 222],
  },
  {
    label: "Cost Today",
    value: "$186.40",
    trend: "+6.1%",
    trendUp: false,
    icon: "Wallet" as const,
    spark: [120, 132, 128, 140, 150, 148, 160, 168, 175, 186],
  },
];

export const providerHealth = [
  {
    layer: "Speech-to-Text",
    primary: "Sarvam",
    fallback: "Google STT",
    status: "primary" as const,
    latency: "142ms",
    uptime: "99.97%",
  },
  {
    layer: "Text-to-Speech",
    primary: "ElevenLabs",
    fallback: "Fallback TTS",
    status: "fallback" as const,
    latency: "310ms",
    uptime: "99.62%",
  },
  {
    layer: "LLM",
    primary: "Gemini 2.5 Flash",
    fallback: "GPT-4.1-mini",
    status: "primary" as const,
    latency: "480ms",
    uptime: "99.99%",
  },
];

export const callVolumeData = [
  { time: "00:00", inbound: 12, outbound: 5 },
  { time: "03:00", inbound: 8, outbound: 3 },
  { time: "06:00", inbound: 20, outbound: 10 },
  { time: "09:00", inbound: 68, outbound: 42 },
  { time: "12:00", inbound: 94, outbound: 58 },
  { time: "15:00", inbound: 112, outbound: 71 },
  { time: "18:00", inbound: 86, outbound: 49 },
  { time: "21:00", inbound: 44, outbound: 22 },
];

export const dispositionData = [
  { name: "Qualified Lead", value: 38, color: "#3B9EFF" },
  { name: "Follow-up Needed", value: 26, color: "#7C5CFC" },
  { name: "Not Interested", value: 18, color: "#5EEAD4" },
  { name: "Voicemail", value: 12, color: "#FBBF24" },
  { name: "No Answer", value: 6, color: "#CBD5E1" },
];

export const agentSuccessData = [
  { agent: "HIT Inbound Admissions", rate: 96 },
  { agent: "HIT Outbound Admissions", rate: 91 },
  { agent: "HIT Support Concierge", rate: 89 },
  { agent: "HIT Billing Assistant", rate: 85 },
  { agent: "HIT Callback Scheduler", rate: 82 },
];

// Country names match the `NAME` property in public/data/world-countries.geojson exactly.
interface CountryCallRaw {
  country: string;
  calls: number;
  successRate: number;
}

const countryCallVolumeRaw: CountryCallRaw[] = [
  { country: "India", calls: 18240, successRate: 91 },
  { country: "United States of America", calls: 9450, successRate: 88 },
  { country: "United Kingdom", calls: 4120, successRate: 89 },
  { country: "United Arab Emirates", calls: 3380, successRate: 92 },
  { country: "Singapore", calls: 2640, successRate: 93 },
  { country: "Australia", calls: 2010, successRate: 87 },
  { country: "Canada", calls: 1780, successRate: 86 },
  { country: "Germany", calls: 1420, successRate: 85 },
  { country: "Philippines", calls: 1260, successRate: 84 },
  { country: "Saudi Arabia", calls: 1140, successRate: 88 },
  { country: "South Africa", calls: 890, successRate: 81 },
  { country: "Malaysia", calls: 760, successRate: 86 },
  { country: "Indonesia", calls: 640, successRate: 80 },
  { country: "Nigeria", calls: 520, successRate: 76 },
  { country: "Brazil", calls: 470, successRate: 78 },
  { country: "France", calls: 410, successRate: 84 },
  { country: "Kenya", calls: 340, successRate: 75 },
  { country: "Qatar", calls: 310, successRate: 90 },
  { country: "New Zealand", calls: 260, successRate: 87 },
  { country: "Ireland", calls: 210, successRate: 88 },
];

export interface CountryCallVolume {
  country: string;
  calls: number;
  successRate: number;
  answered: number;
  dropped: number;
  qualifiedLead: number;
  followUpNeeded: number;
  voicemail: number;
  notInterested: number;
}

export const countryCallVolume: CountryCallVolume[] = countryCallVolumeRaw.map((c) => {
  const answered = Math.round(c.calls * (c.successRate / 100));
  const dropped = c.calls - answered;
  const qualifiedLead = Math.round(answered * 0.45);
  const followUpNeeded = Math.round(answered * 0.25);
  const voicemail = Math.round(answered * 0.15);
  const notInterested = answered - qualifiedLead - followUpNeeded - voicemail;
  return { ...c, answered, dropped, qualifiedLead, followUpNeeded, voicemail, notInterested };
});

export type Disposition =
  | "Qualified Lead"
  | "Follow-up Needed"
  | "Not Interested"
  | "Voicemail"
  | "No Answer";

export const recentCalls: {
  id: string;
  caller: string;
  agent: string;
  duration: string;
  disposition: Disposition;
  time: string;
}[] = [
  { id: "c1", caller: "+1 (415) 555-0142", agent: "HIT Inbound Admissions", duration: "4m 12s", disposition: "Qualified Lead", time: "2 min ago" },
  { id: "c2", caller: "+1 (628) 555-0199", agent: "HIT Outbound Admissions", duration: "1m 03s", disposition: "No Answer", time: "6 min ago" },
  { id: "c3", caller: "+1 (312) 555-0176", agent: "HIT Support Concierge", duration: "6m 47s", disposition: "Follow-up Needed", time: "11 min ago" },
  { id: "c4", caller: "+1 (212) 555-0110", agent: "HIT Billing Assistant", duration: "2m 55s", disposition: "Qualified Lead", time: "18 min ago" },
  { id: "c5", caller: "+1 (773) 555-0188", agent: "HIT Inbound Admissions", duration: "0m 41s", disposition: "Voicemail", time: "24 min ago" },
  { id: "c6", caller: "+1 (646) 555-0154", agent: "HIT Callback Scheduler", duration: "3m 29s", disposition: "Follow-up Needed", time: "31 min ago" },
  { id: "c7", caller: "+1 (818) 555-0121", agent: "HIT Outbound Admissions", duration: "1m 58s", disposition: "Not Interested", time: "39 min ago" },
  { id: "c8", caller: "+1 (305) 555-0167", agent: "HIT Inbound Admissions", duration: "5m 16s", disposition: "Qualified Lead", time: "47 min ago" },
  { id: "c9", caller: "+1 (702) 555-0133", agent: "HIT Support Concierge", duration: "2m 04s", disposition: "No Answer", time: "52 min ago" },
  { id: "c10", caller: "+1 (206) 555-0145", agent: "HIT Billing Assistant", duration: "4m 38s", disposition: "Qualified Lead", time: "1 hr ago" },
  { id: "c11", caller: "+1 (503) 555-0162", agent: "HIT Outbound Admissions", duration: "0m 52s", disposition: "Voicemail", time: "1 hr ago" },
  { id: "c12", caller: "+1 (720) 555-0119", agent: "HIT Callback Scheduler", duration: "3m 07s", disposition: "Follow-up Needed", time: "1 hr ago" },
];

export type CampaignTargetStage = "Backlog" | "In Progress" | "In Review" | "Done";

export type CampaignTargetChannel = "Voice" | "SMS" | "WhatsApp" | "Email";

export interface CampaignTarget {
  id: string;
  title: string;
  campaign: string;
  owner: string;
  dueDate: string;
  priority: "Low" | "Medium" | "High";
  stage: CampaignTargetStage;
  channel: CampaignTargetChannel;
}

export const campaignTargetStages: CampaignTargetStage[] = [
  "Backlog",
  "In Progress",
  "In Review",
  "Done",
];

export const campaignTargetChannels: CampaignTargetChannel[] = [
  "Voice",
  "SMS",
  "WhatsApp",
  "Email",
];

export const campaignTargets: CampaignTarget[] = [
  { id: "t1", title: "Hit 500 qualified leads", campaign: "Fall Admissions Push", owner: "HIT Outbound Admissions", dueDate: "Aug 22", priority: "High", stage: "In Progress", channel: "Voice" },
  { id: "t2", title: "Reduce drop rate below 8%", campaign: "SIP Reliability", owner: "Platform Team", dueDate: "Aug 18", priority: "High", stage: "In Progress", channel: "Voice" },
  { id: "t3", title: "Launch UAE outbound campaign", campaign: "MEA Expansion", owner: "HIT Outbound Admissions", dueDate: "Aug 29", priority: "Medium", stage: "Backlog", channel: "Voice" },
  { id: "t4", title: "Book 200 callback slots", campaign: "Callback Scheduler", owner: "HIT Callback Scheduler", dueDate: "Aug 20", priority: "Medium", stage: "Backlog", channel: "SMS" },
  { id: "t5", title: "A/B test new opening script", campaign: "Script Optimization", owner: "HIT Inbound Admissions", dueDate: "Aug 16", priority: "Medium", stage: "In Review", channel: "Voice" },
  { id: "t6", title: "Clear billing dispute backlog", campaign: "Billing Cleanup", owner: "HIT Billing Assistant", dueDate: "Aug 14", priority: "High", stage: "In Review", channel: "Email" },
  { id: "t7", title: "Onboard 3 new SIP trunks", campaign: "SIP Reliability", owner: "Platform Team", dueDate: "Aug 10", priority: "Low", stage: "Done", channel: "Voice" },
  { id: "t8", title: "Publish Q3 compliance report", campaign: "Compliance & Audit", owner: "Evaluations Team", dueDate: "Aug 05", priority: "Medium", stage: "Done", channel: "Email" },
  { id: "t9", title: "Recover 150 voicemail leads", campaign: "Voicemail Recovery", owner: "HIT Support Concierge", dueDate: "Aug 25", priority: "Low", stage: "Backlog", channel: "WhatsApp" },
  { id: "t10", title: "Tune inbound success rate +2%", campaign: "Fall Admissions Push", owner: "HIT Inbound Admissions", dueDate: "Aug 19", priority: "High", stage: "In Progress", channel: "Voice" },
];
