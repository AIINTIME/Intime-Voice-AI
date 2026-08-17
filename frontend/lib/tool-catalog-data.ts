// Static catalog for the "New Tool" modal on the Agent Studio Tools page.
// Category-colored tags + config field specs used to render the config drawer per tool.

export type ToolCategory = "Admissions" | "Compliance" | "CRM & Data" | "Communication" | "Platform";

export type ConfigFieldType = "text" | "password" | "number" | "select" | "textarea";

export interface ConfigFieldSpec {
  key: string;
  label: string;
  type: ConfigFieldType;
  placeholder?: string;
  options?: string[];
  defaultValue?: string;
}

export interface CatalogTool {
  id: string;
  name: string;
  description: string;
  category: ToolCategory;
  icon: string;
  isComplianceGate?: boolean;
  fields: ConfigFieldSpec[];
}

export const CATEGORY_COLORS: Record<ToolCategory, { bg: string; text: string; darkBg: string; darkText: string }> = {
  Admissions: { bg: "bg-accent-blue-50", text: "text-accent-blue-700", darkBg: "dark:bg-accent-blue-500/15", darkText: "dark:text-accent-blue-300" },
  Compliance: { bg: "bg-status-danger-bg", text: "text-status-danger-text", darkBg: "dark:bg-status-danger/15", darkText: "dark:text-status-danger" },
  "CRM & Data": { bg: "bg-accent-teal-50", text: "text-accent-teal-700", darkBg: "dark:bg-accent-teal-500/15", darkText: "dark:text-accent-teal-300" },
  Communication: { bg: "bg-accent-amber-50", text: "text-accent-amber-700", darkBg: "dark:bg-accent-amber-500/15", darkText: "dark:text-accent-amber-300" },
  Platform: { bg: "bg-accent-purple-50", text: "text-accent-purple-700", darkBg: "dark:bg-accent-purple-500/15", darkText: "dark:text-accent-purple-300" },
};

export const CATEGORIES: ToolCategory[] = ["Admissions", "Compliance", "CRM & Data", "Communication", "Platform"];

const endpointAuthFields: ConfigFieldSpec[] = [
  { key: "apiEndpoint", label: "API Endpoint", type: "text", placeholder: "https://api.example.com/v1/…" },
  { key: "authToken", label: "Auth Token", type: "password", placeholder: "Bearer token or API key" },
];

export const TOOL_CATALOG: CatalogTool[] = [
  // ---------- Admissions ----------
  {
    id: "cat_eligibility_criteria_checker",
    name: "Eligibility Criteria Checker",
    description: "Checks a caller's academic profile against program eligibility rules.",
    category: "Admissions",
    icon: "ClipboardCheck",
    fields: [...endpointAuthFields, { key: "programCode", label: "Default Program Code", type: "text", placeholder: "e.g. BTECH-CSE" }],
  },
  {
    id: "cat_fee_structure_lookup",
    name: "Fee Structure Lookup",
    description: "Looks up current tuition and fee breakdown by program.",
    category: "Admissions",
    icon: "Landmark",
    fields: endpointAuthFields,
  },
  {
    id: "cat_application_status_lookup",
    name: "Application Status Lookup",
    description: "Retrieves an applicant's current admissions pipeline stage.",
    category: "Admissions",
    icon: "Search",
    fields: endpointAuthFields,
  },
  {
    id: "cat_book_counseling_slot",
    name: "Book Counseling/Interview Slot",
    description: "Books an available counseling or interview slot on the admissions calendar.",
    category: "Admissions",
    icon: "CalendarPlus",
    fields: [...endpointAuthFields, { key: "slotDurationMins", label: "Slot Duration (mins)", type: "number", defaultValue: "30" }],
  },
  {
    id: "cat_scholarship_fee_waiver_lookup",
    name: "Scholarship/Fee Waiver Lookup",
    description: "Checks scholarship and fee-waiver eligibility for a given applicant.",
    category: "Admissions",
    icon: "BadgePercent",
    fields: endpointAuthFields,
  },
  {
    id: "cat_seat_availability_checker",
    name: "Seat Availability Checker",
    description: "Returns live seat counts remaining for a program or batch.",
    category: "Admissions",
    icon: "Armchair",
    fields: endpointAuthFields,
  },
  {
    id: "cat_document_checklist_verification",
    name: "Document Checklist/Verification Status",
    description: "Returns the required document checklist and current verification status.",
    category: "Admissions",
    icon: "FileCheck2",
    fields: endpointAuthFields,
  },

  // ---------- Compliance ----------
  {
    id: "cat_dnd_dlt_registry_check",
    name: "DND/DLT Registry Check",
    description: "Verifies a number against DND/DLT registries before dialing.",
    category: "Compliance",
    icon: "ShieldBan",
    isComplianceGate: true,
    fields: [{ key: "registryProvider", label: "Registry Provider", type: "select", options: ["TRAI DLT", "Internal Suppression List", "Third-Party API"] }, ...endpointAuthFields],
  },
  {
    id: "cat_consent_capture_disclosure",
    name: "Consent Capture/Recording Disclosure",
    description: "Plays the recording disclosure and logs caller consent.",
    category: "Compliance",
    icon: "Signature",
    isComplianceGate: true,
    fields: [{ key: "disclosureScript", label: "Disclosure Script", type: "textarea", placeholder: "This call is being recorded for quality and training purposes…" }],
  },
  {
    id: "cat_calling_hour_window_enforcer",
    name: "Calling-Hour Window Enforcer",
    description: "Blocks outbound calls outside the permitted calling-hour window.",
    category: "Compliance",
    icon: "Clock",
    isComplianceGate: true,
    fields: [
      { key: "startHour", label: "Start Hour (0-23)", type: "number", defaultValue: "9" },
      { key: "endHour", label: "End Hour (0-23)", type: "number", defaultValue: "20" },
      { key: "timezone", label: "Timezone", type: "select", options: ["Asia/Kolkata", "UTC", "America/New_York", "Europe/London"] },
    ],
  },
  {
    id: "cat_breach_taxonomy_classifier",
    name: "Breach Taxonomy Classifier",
    description: "Classifies detected compliance breaches into a standard taxonomy for reporting.",
    category: "Compliance",
    icon: "TriangleAlert",
    isComplianceGate: true,
    fields: [{ key: "taxonomyVersion", label: "Taxonomy Version", type: "text", placeholder: "e.g. v2026.1" }],
  },
  {
    id: "cat_human_escalation_complaint_handoff",
    name: "Human Escalation/Complaint Handoff",
    description: "Routes the call to a human agent when escalation criteria are met.",
    category: "Compliance",
    icon: "PhoneForwarded",
    isComplianceGate: true,
    fields: [{ key: "escalationQueue", label: "Escalation Queue", type: "text", placeholder: "e.g. compliance-tier1" }],
  },

  // ---------- CRM & Data ----------
  {
    id: "cat_crm_lead_push_update",
    name: "CRM Lead Push/Update",
    description: "Creates or updates a lead record in the connected CRM.",
    category: "CRM & Data",
    icon: "Users",
    fields: endpointAuthFields,
  },
  {
    id: "cat_call_disposition_tagger",
    name: "Call Disposition Tagger",
    description: "Tags the call with a disposition code at the end of the conversation.",
    category: "CRM & Data",
    icon: "Tags",
    fields: [{ key: "dispositionSet", label: "Disposition Set", type: "text", placeholder: "e.g. standard-admissions-v1" }],
  },
  {
    id: "cat_post_call_extraction_data_plane",
    name: "Post-Call Extraction to Data Plane",
    description: "Extracts structured fields from the transcript and pushes them to the data plane.",
    category: "CRM & Data",
    icon: "DatabaseZap",
    fields: endpointAuthFields,
  },

  // ---------- Communication ----------
  {
    id: "cat_whatsapp_followup_sender",
    name: "WhatsApp Follow-up Sender",
    description: "Sends a templated WhatsApp follow-up after the call ends.",
    category: "Communication",
    icon: "MessageCircle",
    fields: [{ key: "templateId", label: "Template ID", type: "text", placeholder: "e.g. followup_admissions_v3" }],
  },
  {
    id: "cat_sms_confirmation_sender",
    name: "SMS Confirmation Sender",
    description: "Sends an SMS confirmation for bookings or key actions.",
    category: "Communication",
    icon: "MessageSquareText",
    fields: [{ key: "templateId", label: "Template ID", type: "text", placeholder: "e.g. sms_booking_confirm" }],
  },
  {
    id: "cat_payment_link_generator",
    name: "Payment Link Generator",
    description: "Generates a payment link for application or seat-confirmation fees.",
    category: "Communication",
    icon: "Link2",
    fields: endpointAuthFields,
  },

  // ---------- Platform ----------
  {
    id: "cat_transfer_call_to_human_counselor",
    name: "Transfer Call to Human Counselor",
    description: "Warm-transfers the live call to the next available human counselor.",
    category: "Platform",
    icon: "PhoneCall",
    fields: [{ key: "transferQueue", label: "Transfer Queue", type: "text", placeholder: "e.g. admissions-counselors" }],
  },
  {
    id: "cat_custom_function_generic_api_connector",
    name: "Custom Function/Generic API Connector",
    description: "Define a custom tool backed by any HTTP endpoint, written manually or generated from a cURL command.",
    category: "Platform",
    icon: "Plug",
    fields: [],
  },
];

export function getToolsByCategory(category: ToolCategory | "All"): CatalogTool[] {
  if (category === "All") return TOOL_CATALOG;
  return TOOL_CATALOG.filter((tool) => tool.category === category);
}

export function categoryCounts(): Record<ToolCategory | "All", number> {
  const counts = { All: TOOL_CATALOG.length } as Record<ToolCategory | "All", number>;
  for (const cat of CATEGORIES) {
    counts[cat] = TOOL_CATALOG.filter((tool) => tool.category === cat).length;
  }
  return counts;
}
