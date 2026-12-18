import { REASON_LABEL, type AdminActionView, type ReasonCode } from "./api";
import type { ActivityStatus } from "@/mock/activityData";

const ACTION_LABEL: Record<string, string> = {
  "org.create": "Organisation created",
  "org.approve": "Organisation approved",
  "org.reject": "Organisation rejected",
  "org.suspend": "Organisation suspended",
  "org.reinstate": "Organisation reinstated",
  "org.invite_admin": "Organisation admin invited",
  "user.view": "Patient account viewed",
  "user.list": "Patient list viewed",
  "user.nin_decision": "NIN decision",
  "admin.sign_in_failed": "Failed admin sign-in",
  "admin.mfa_setup": "Admin set up two-factor",
};

export function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action.replace(/[._]/g, " ");
}

export function actionStatus(action: string): ActivityStatus {
  if (/approve|reinstate|create|invite/.test(action)) return "approved";
  if (/reject|suspend|failed/.test(action)) return "declined";
  if (/view|list/.test(action)) return "viewed";
  return "pending";
}

export function reasonLabel(code: string | null): string {
  if (!code) return "";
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
