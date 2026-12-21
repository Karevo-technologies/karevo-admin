import { REASON_LABEL, type AdminActionView, type ReasonCode } from "./api";
import type { ActivityStatus } from "@/mock/activityData";

const ACTION_LABEL: Record<string, string> = {
  "org.create": "Organisation created",
  "org.approve": "Organisation approved",
  "org.reject": "Organisation rejected",
  "org.suspend": "Organisation suspended",
  "org.reinstate": "Organisation reinstated",
  "org.request_changes": "Organisation asked for changes",
  "org.document_view": "Organisation document viewed",
  "org.invite_admin": "Organisation admin invited",
  "user.view": "Patient account viewed",
  "user.list": "Patient list viewed",
  "user.nin_decision": "NIN decision",
  "admin.sign_in_failed": "Failed admin sign-in",
  "admin.mfa_setup": "Admin set up two-factor",
  "admin.invite": "Admin invited",
  "admin.invite_resent": "Admin invite resent",
  "admin.invite_accepted": "Admin accepted invite",
  "admin.disable": "Admin disabled",
  "admin.enable": "Admin re-enabled",
  "admin.mfa_reset": "Admin authenticator reset",
  "admin.role_change": "Admin role changed",
  "admin.password_change": "Admin changed password",
  "audit.security_search": "Security log searched",
};

export function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action.replace(/[._]/g, " ");
}

export function actionStatus(action: string): ActivityStatus {
  if (/approve|reinstate|create|invite|enable/.test(action)) return "approved";
  if (/reject|suspend|failed|disable/.test(action)) return "declined";
  if (/view|list|search/.test(action)) return "viewed";
  return "pending";
}

export function reasonLabel(code: string | null): string {
  if (!code) return "";
  if (code === "auth") return "Sign-in";
  if (code === "team") return "Team management";
  return REASON_LABEL[code as ReasonCode] ?? code;
}

/** Shape the shared ActivityLogItem expects. */
export function toActivityItem(a: AdminActionView) {
  const reason = reasonLabel(a.reasonCode);
  return {
    id: a.id,
    action: actionLabel(a.action),
    description: [a.admin.name, reason, a.note].filter(Boolean).join(" · "),
    timestamp: a.occurredAt,
    status: actionStatus(a.action),
  };
}
