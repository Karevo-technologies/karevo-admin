/**
 * Karevo admin API client.
 *
 * Calls go to a relative `/api/v1`, which next.config.ts rewrites to the API
 * (API_PROXY_TARGET). Keeping the API same-origin matters: the admin refresh
 * cookie is `SameSite=Strict`, so a cross-site API would sign admins out on
 * every reload.
 *
 * The access token lives in memory only. On a 401 the client refreshes once
 * through the httpOnly cookie and retries the request.
 */
import type { AdminRole } from "./rbac";

const BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api/v1";

let accessToken: string | null = null;
let refreshing: Promise<AdminAuthResponse | null> | null = null;
let onSessionLost: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

/** Called when a refresh fails, so the app can drop to the login page. */
export function setSessionLostHandler(handler: (() => void) | null) {
  onSessionLost = handler;
}

export class ApiError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string>;

  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }

  /** First field error if there is one, else the message. */
  get display(): string {
    return Object.values(this.fields ?? {})[0] ?? this.message;
  }
}

export function errorText(e: unknown): string {
  return e instanceof ApiError ? e.display : "Something went wrong. Please try again.";
}

async function toApiError(res: Response): Promise<ApiError> {
  try {
    const body = await res.json();
    const e = body?.error;
    if (e?.message) return new ApiError(res.status, e.code ?? "ERROR", e.message, e.fields);
  } catch {
    /* non-JSON body */
  }
  return new ApiError(res.status, "ERROR", "Something went wrong. Please try again.");
}

/** Exchange the refresh cookie for a new session. Single-flight. */
export function refreshSession(): Promise<AdminAuthResponse | null> {
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${BASE}/admin/auth/refresh`, { method: "POST", credentials: "include" });
      if (!res.ok) {
        accessToken = null;
        return null;
      }
      const body = (await res.json()) as AdminAuthResponse;
      accessToken = body.accessToken;
      return body;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

type Options = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  /** Skip the refresh-and-retry on 401 (auth endpoints). */
  noRetry?: boolean;
};

async function request(path: string, opts: Options): Promise<Response> {
  const qs = opts.query
    ? "?" +
      Object.entries(opts.query)
        .filter(([, v]) => v !== undefined && v !== "")
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join("&")
    : "";

  const send = () =>
    fetch(`${BASE}${path}${qs}`, {
      method: opts.method ?? "GET",
      credentials: "include",
      headers: {
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });

  let res: Response;
  try {
    res = await send();
  } catch {
    throw new ApiError(0, "NETWORK", "Can't reach Karevo right now. Check your connection.");
  }

  if (res.status === 401 && !opts.noRetry) {
    if (await refreshSession()) {
      res = await send();
    } else {
      onSessionLost?.();
    }
  }

  if (!res.ok) throw await toApiError(res);
  return res;
}

export async function api<T>(path: string, opts: Options = {}): Promise<T> {
  const res = await request(path, opts);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** A file from the API, with the type the server detected. */
export async function apiFile(path: string): Promise<Blob> {
  return (await request(path, {})).blob();
}

/* ------------------------------------------------------------------ */
/* Types (mirror karevo-be src/modules/admin/dto/admin.dto.ts)         */
/* ------------------------------------------------------------------ */

export type Page<T> = { data: T[]; nextCursor: string | null };

export interface AdminView {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
}

export type AdminStatus = "active" | "invited" | "disabled";

export interface AdminTeamMemberView extends AdminView {
  status: AdminStatus;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

/** Admin passwords guard patient records, so they're longer than patient passwords (matches the API). */
export const ADMIN_PASSWORD_MIN = 12;

export interface AdminAuthResponse {
  accessToken: string;
  expiresIn: number;
  admin: AdminView;
}

export interface AdminChallengeResponse {
  mfaRequired: true;
  mfaSetupRequired: boolean;
  setupUri?: string;
  challengeToken: string;
}

export const REASON_CODES = [
  "documents_verified",
  "documents_invalid",
  "identity_confirmed",
  "identity_mismatch",
  "duplicate_account",
  "fraud_suspected",
  "policy_violation",
  "org_request",
  "user_request",
  "compliance_review",
  "support_request",
  "other",
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

export const REASON_LABEL: Record<ReasonCode, string> = {
  documents_verified: "Documents verified",
  documents_invalid: "Documents invalid",
  identity_confirmed: "Identity confirmed",
  identity_mismatch: "Identity mismatch",
  duplicate_account: "Duplicate account",
  fraud_suspected: "Fraud suspected",
  policy_violation: "Policy violation",
  org_request: "Organisation's request",
  user_request: "User's request",
  compliance_review: "Compliance review",
  support_request: "Support request",
  other: "Other",
};

export type OrgKind = "hospital" | "insurer" | "pharmacy" | "lab" | "clinic" | "school" | "employer" | "other";
export const ORG_KINDS: OrgKind[] = ["hospital", "clinic", "lab", "pharmacy", "insurer", "school", "employer", "other"];
export type OrgStatus = "pending" | "verified" | "rejected" | "suspended";
export type OrgTransition = "approve" | "reject" | "suspend" | "reinstate";

export interface AdminOrgView {
  id: string;
  name: string;
  kind: OrgKind;
  status: OrgStatus;
  statusReason: string | null;
  cacNumber: string | null;
  email: string | null;
  phone: string | null;
  authorisedPerson: string | null;
  memberCount: number;
  /** When its documents were sent for review; null while it is still gathering them */
  submittedAt: string | null;
  createdAt: string;
}

export type OrgDocumentType = "registration" | "licence" | "representative_id";

export interface OrgDocumentView {
  type: OrgDocumentType;
  required: boolean;
  file: { name: string; mimeType: string; size: number; uploadedAt: string } | null;
}

export interface AdminOrgMemberView {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  activatedAt: string | null;
  twoFactorEnabled: boolean;
}

export interface AdminOrgDetailView extends AdminOrgView {
  documents: OrgDocumentView[];
  /** What we last asked the organisation to fix */
  reviewMessage: string | null;
  members: AdminOrgMemberView[];
  stats: { pendingRequests: number; activeConsents: number; recordsIssued: number; recordAccesses30d: number };
}

export type NinStatus = "pending" | "verified" | "failed" | "not_provided";

export interface AdminUserView {
  id: string;
  karevoId: string;
  name: string;
  emailMasked: string;
  /** null when the patient signed up without a NIN */
  ninMasked: string | null;
  ninStatus: NinStatus;
  twoFactorEnabled: boolean;
  createdAt: string;
  deactivatedAt: string | null;
  counts: { records: number; pendingConsents: number; activeConsents: number };
}

export type ConsentStatus = "pending" | "active" | "declined" | "revoked" | "expired";

export interface AdminConsentView {
  id: string;
  patient: { karevoId: string };
  org: { id: string; name: string };
  scope: string[];
  purpose: string;
  status: ConsentStatus;
  requestedAt: string;
  resolvedAt: string | null;
  expiresAt: string | null;
  note: string | null;
}

export type AccessVia = "consent" | "visit" | "upload" | "admin" | string;

export interface RecordAccessView {
  id: string;
  patient: { karevoId: string };
  record: { id: string; type: string };
  org: { id: string; name: string } | null;
  member: { id: string; name: string } | null;
  admin: { id: string; name: string } | null;
  via: AccessVia;
  consentId: string | null;
  visitGrantId: string | null;
  reasonCode: string | null;
  accessedAt: string;
}

export interface AdminActionView {
  id: string;
  admin: { id: string; name: string; role: AdminRole };
  action: string;
  targetType: string;
  targetId: string;
  reasonCode: string;
  note: string | null;
  occurredAt: string;
}

/** One entry of the security log (karevo-be D-38). */
export interface SecurityEventView {
  id: string;
  occurredAt: string;
  realm: "patient" | "org" | "admin" | "system" | string;
  event: string;
  outcome: "success" | "failure" | "blocked" | string;
  actor: { id: string; label: string; detail: string | null } | null;
  emailHint: string | null;
  ip: string | null;
  forwardedFor: string | null;
  device: string | null;
  path: string | null;
  reason: string | null;
  sessionId: string | null;
}

export interface SecuritySummaryView {
  since: string;
  signIns: number;
  failedSignIns: number;
  rateLimited: number;
  tokenReuse: number;
  accessDenied: number;
  passwordResets: number;
  flaggedIps: { ip: string; failures: number }[];
  flaggedAccounts: { emailHint: string; failures: number }[];
}

export interface OverviewView {
  orgs: Record<OrgStatus, number>;
  /** Pending organisations that have sent their documents */
  orgsToReview: number;
  activeOrgMembers: number;
  patients: { total: number; ninVerified: number; ninPending: number };
  records: number;
  consents: { pending: number; active: number };
  recordAccesses: { last7d: number; last30d: number };
  generatedAt: string;
}

export const CATEGORY_LABEL: Record<string, string> = {
  id: "ID",
  blood: "Blood tests",
  allergies: "Allergies",
  vaccines: "Vaccines",
  scripts: "Prescriptions",
  certificates: "Certificates",
  clinical: "Clinical notes & forms",
  full: "Full record",
};

export function fmtDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return withTime
    ? d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

// ---------- Support page (support requests, announcements, terms, switches) ----------

export type TicketStatus = "open" | "waiting" | "resolved" | "closed";

export interface AdminTicketSummary {
  id: string;
  ref: number;
  subject: string;
  status: TicketStatus;
  lastMessageAt: string;
  createdAt: string;
  requester: {
    kind: "patient" | "org";
    name: string;
    /** Masked for patients */
    email: string;
    karevoId: string | null;
    orgName: string | null;
    orgStatus: string | null;
    orgRole: string | null;
  };
}

export interface AdminTicket extends AdminTicketSummary {
  note: string | null;
  messages: { id: string; from: "requester" | "staff"; staffName: string | null; body: string; createdAt: string }[];
}

export type BroadcastAudience = "patients" | "orgs" | "everyone";

export interface AdminBroadcast {
  id: string;
  title: string;
  body: string;
  audience: BroadcastAudience;
  createdAt: string;
  expiresAt: string;
  endedAt: string | null;
  createdByName: string;
  active: boolean;
}

export type LegalDocument = "terms" | "privacy";
export type LegalAudience = "patients" | "orgs";

export interface AdminLegalVersion {
  id: string;
  document: LegalDocument;
  audience: LegalAudience;
  version: string;
  summary: string;
  body: string;
  publishedAt: string;
  publishedByName: string;
  current: boolean;
  acceptedCount: number;
}

export interface AdminLegalOverview {
  versions: AdminLegalVersion[];
  totals: { patients: number; orgs: number };
}

export interface AdminAcceptance {
  id: string;
  document: LegalDocument;
  audience: LegalAudience;
  version: string;
  accountName: string;
  orgName: string | null;
  acceptedAt: string;
}

/** A Karevo post in the patient app's Feed. publishedAt is null while it's a draft. */
export interface AdminFeedPost {
  id: string;
  title: string;
  body: string;
  linkUrl: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  createdByName: string;
}

export interface AdminFeatureFlag {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
}
