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
