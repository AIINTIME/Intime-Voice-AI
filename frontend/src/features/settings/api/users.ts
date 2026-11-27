import { apiRequest } from "@/lib/api/client";

/** Admin-only: people, page access and record assignment of the Admin's own organization (backend: routers/users.py, assignments.py). */

export interface TeamMember {
  id: string;
  email: string;
  name: string;
  /** "admin" | "user" */
  role: string;
  roleLabel: string;
  isActive: boolean;
  /** The page keys that have at least one sub-page open for this person. */
  pages: string[];
  /** What they may do on each sub-page, inside what the company has. An Admin: every sub-page the company has, at the company's level. */
  access: AccessMap;
  assignedCount: number;
  lastLoginAt: string | null;
  createdAt: string;
}

/** {sub_page_key: "view" | "edit"}. A sub-page that is missing means No access. */
export type AccessMap = Record<string, "view" | "edit">;

export interface PagesInfo {
  pages: string[];
  /** Every page an Admin may switch on for a User. */
  available: string[];
  access: AccessMap;
  /** Every sub-page an Admin may give a User. */
  availableSubPages: string[];
}

export interface CatalogueSubPage {
  key: string;
  name: string;
  /** Only an Admin can use it; it cannot be given to a User. */
  adminOnly: boolean;
  /** False: the screen is mock or local only, so the choice only shows or hides it. */
  serverEnforced: boolean;
  /** What the platform switched on for THIS company: "view", "edit", or null when it is not enabled (nobody can be given it).
   *  Undefined when talking to an older backend (treated as "edit"). */
  companyLevel?: "view" | "edit" | null;
}

export interface CataloguePage {
  key: string;
  name: string;
  adminOnly: boolean;
  /** The best level the company has on this page; null = the page is not enabled for the company. */
  companyLevel?: "view" | "edit" | null;
  subPages: CatalogueSubPage[];
}

/** Every page and sub-page an Admin can give access to (backend: GET /api/users/access-catalogue). */
export interface AccessCatalogue {
  pages: CataloguePage[];
}

export interface AssignedRecord {
  resourceType: string;
  resourceId: string;
  label: string;
}

export interface RecordOption {
  id: string;
  label: string;
  assigneeIds: string[];
}

export interface OrganizationInfo {
  id: string;
  name: string;
  slug: string;
  status: string;
  userCount: number;
  adminCount: number;
  /** The domain(s) a User's email must be at (the company's Admins' domains). Empty: any address may be added. */
  emailDomains: string[];
}

/** The kinds of record that can be assigned, in the order the screen lists them. Keys match the backend's RESOURCE_TYPES. */
export const RESOURCE_TYPES: { key: string; label: string }[] = [
  { key: "agent", label: "Agents" },
  { key: "knowledge_base", label: "Knowledge bases" },
  { key: "tool", label: "Tools" },
  { key: "phone_number", label: "Phone numbers" },
  { key: "agent_routing_rule", label: "Routing rules" },
  { key: "contact", label: "Contacts" },
  { key: "campaign", label: "Campaigns" },
  { key: "evaluator", label: "Evaluators" },
  { key: "regression_scenario", label: "Regression scenarios" },
  { key: "integration", label: "Integrations" },
  { key: "support_ticket", label: "Support tickets" },
];

/** Readable names for the page keys. */
export const PAGE_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  agent_studio: "Agent Studio",
  second_brain: "Second Brain",
  telephony: "Telephony",
  call_history: "Call History",
  contacts: "Contacts",
  outbound_campaigns: "Outbound Campaigns",
  campaign_results: "Campaign Results",
  campaign_management: "Campaign Management",
  simulation: "Simulation",
  evaluations: "Evaluations",
  integrations: "Integrations",
  developers: "Developers",
  customer_support: "Customer Support",
  settings: "Settings",
};

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export async function listMembers(): Promise<TeamMember[]> {
  return (await apiRequest<{ users: TeamMember[] }>("/api/users")).users;
}

export function createMember(body: { name: string; email: string; password: string; access: AccessMap }): Promise<TeamMember> {
  return apiRequest<TeamMember>("/api/users", json("POST", body));
}

export function updateMember(id: string, body: { name?: string; isActive?: boolean }): Promise<TeamMember> {
  return apiRequest<TeamMember>(`/api/users/${id}`, json("PATCH", body));
}

export function resetMemberPassword(id: string, password: string): Promise<void> {
  return apiRequest<void>(`/api/users/${id}/password`, json("POST", { password }));
}

export function getMemberPages(id: string): Promise<PagesInfo> {
  return apiRequest<PagesInfo>(`/api/users/${id}/pages`);
}

/** Gives the person exactly this access: View or Edit per sub-page; anything left out is No access. */
export function setMemberAccess(id: string, access: AccessMap): Promise<PagesInfo> {
  return apiRequest<PagesInfo>(`/api/users/${id}/pages`, json("PUT", { access }));
}

export function getAccessCatalogue(): Promise<AccessCatalogue> {
  return apiRequest<AccessCatalogue>("/api/users/access-catalogue");
}

export async function getMemberAssignments(id: string): Promise<AssignedRecord[]> {
  return (await apiRequest<{ assignments: AssignedRecord[] }>(`/api/users/${id}/assignments`)).assignments;
}

export async function listRecordOptions(resourceType: string): Promise<RecordOption[]> {
  return (await apiRequest<{ records: RecordOption[] }>(`/api/assignments/options?resource_type=${encodeURIComponent(resourceType)}`)).records;
}

export async function setRecordAssignees(resourceType: string, resourceId: string, userIds: string[]): Promise<string[]> {
  const res = await apiRequest<{ userIds: string[] }>(`/api/assignments/resource/${resourceType}/${resourceId}`, json("PUT", { userIds }));
  return res.userIds;
}

export function getOrganization(): Promise<OrganizationInfo> {
  return apiRequest<OrganizationInfo>("/api/organization");
}

/** The readable message of a failed call: the backend's `detail`, else a fallback. */
export function errorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : "";
  try {
    const detail = (JSON.parse(raw) as { detail?: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail[0] && typeof (detail[0] as { msg?: unknown }).msg === "string") return (detail[0] as { msg: string }).msg;
  } catch {
    /* not JSON */
  }
  return raw || fallback;
}
