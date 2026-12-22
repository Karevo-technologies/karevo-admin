"use client";

import { useCallback, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/common/Button";
import { Badge, type BadgeVariant } from "@/components/common/Badge";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Modal } from "@/components/common/Modal";
import { InviteSent } from "@/components/dashboards/shared/InviteSent";
import { ProtectedRoute } from "@/components/dashboards/shared/ProtectedRoute";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/context/AuthContext";
import {
  api,
  errorText,
  fmtDate,
  type AdminStatus,
  type AdminTeamMemberView,
} from "@/lib/api";
import { ADMIN_ROLE_LABELS, type AdminRole } from "@/lib/rbac";
import { useApi } from "@/lib/useApi";

const ROLES: AdminRole[] = ["super_admin", "ops_support", "compliance_officer", "analyst"];

const ROLE_HELP: Record<AdminRole, string> = {
  super_admin: "Everything, including managing this team.",
  ops_support: "Organisations, clinic onboarding and patient NIN checks.",
  compliance_officer: "Record access, consents and the admin audit log. Read-only.",
  analyst: "The overview numbers only.",
};

const STATUS: Record<AdminStatus, { label: string; variant: BadgeVariant }> = {
  active: { label: "Active", variant: "approved" },
  invited: { label: "Invite sent", variant: "pending" },
  disabled: { label: "Disabled", variant: "declined" },
};

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

type Action = "invite_link" | "role" | "disable" | "enable" | "reset_mfa";

/* ---------------------------------------------------------------- */

function InviteAdminModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ name: "", email: "", role: "ops_support" as AdminRole });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState<{ name: string; email: string; expiresAt: string } | null>(null);

  const submit = async () => {
    if (form.name.trim().length < 2) return setError("Enter their full name.");
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return setError("Enter a valid email address.");
    setError("");
    setSaving(true);
    try {
      const res = await api<{ admin: AdminTeamMemberView; inviteExpiresAt: string }>("/admin/admins", {
        method: "POST",
        body: { name: form.name.trim(), email: form.email.trim(), role: form.role },
      });
      setSent({ name: res.admin.name, email: res.admin.email, expiresAt: res.inviteExpiresAt });
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={sent ? "Invite sent" : "Add an admin"}>
      {sent ? (
        <div className="space-y-4">
          <InviteSent {...sent} />
          <p className="text-sm text-muted-foreground">
            The link in the email lets them choose their own password. They set up an authenticator app the first time
            they sign in.
          </p>
          <div className="flex justify-end">
            <Button onClick={onClose}>Done</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="adm-name">Full name</Label>
            <Input id="adm-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="adm-email">Work email</Label>
            <Input
              id="adm-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="adm-role">Role</Label>
            <select
              id="adm-role"
              className={selectClass}
              value={form.role}
              onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as AdminRole }))}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ADMIN_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">{ROLE_HELP[form.role]}</p>
          </div>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={submit} loading={saving}>
              Send invite
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ---------------------------------------------------------------- */

const ACTION_TEXT: Record<Exclude<Action, "invite_link" | "role">, { title: string; body: string; button: string; destructive?: boolean }> = {
  disable: {
    title: "Disable",
    body: "They're signed out straight away and can't sign in until you re-enable them. Any invite link stops working.",
    button: "Disable",
    destructive: true,
  },
  enable: {
    title: "Re-enable",
    body: "They can sign in again. If they never finished setting up, send them a new invite afterwards.",
    button: "Re-enable",
  },
  reset_mfa: {
    title: "Reset authenticator for",
    body: "Use this if they lost their phone. They're signed out and will scan a new QR code the next time they sign in.",
    button: "Reset authenticator",
    destructive: true,
  },
};

function MemberActionModal({
  member,
  action,
  onClose,
  onDone,
}: {
  member: AdminTeamMemberView;
  action: Action;
  onClose: () => void;
  onDone: () => void;
}) {
  const [role, setRole] = useState<AdminRole>(member.role);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);

  const run = async () => {
    setError("");
    setSaving(true);
    try {
      if (action === "invite_link") {
        const res = await api<{ inviteExpiresAt: string }>(`/admin/admins/${member.id}/invite`, { method: "POST" });
        setExpiresAt(res.inviteExpiresAt);
        onDone();
        return;
      }
      if (action === "role") {
        await api(`/admin/admins/${member.id}/role`, { method: "PUT", body: { role } });
      } else {
        const path = { disable: "disable", enable: "enable", reset_mfa: "reset-mfa" }[action];
        await api(`/admin/admins/${member.id}/${path}`, { method: "POST" });
      }
      onDone();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  if (action === "invite_link") {
    return (
      <Modal open onClose={onClose} title={expiresAt ? "Invite sent" : `Send a new invite to ${member.name}`}>
        <div className="space-y-4">
          {expiresAt ? (
            <>
              <InviteSent name={member.name} email={member.email} expiresAt={expiresAt} />
              <div className="flex justify-end">
                <Button onClick={onClose}>Done</Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                We&apos;ll email {member.email} a fresh link that works for 7 days. Any earlier link for {member.name}{" "}
                stops working.
              </p>
              {error && <p className="text-xs text-destructive">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button onClick={run} loading={saving}>
                  Send invite
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>
    );
  }

  if (action === "role") {
    return (
      <Modal open onClose={onClose} title={`Change ${member.name}'s role`}>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="new-role">Role</Label>
            <select id="new-role" className={selectClass} value={role} onChange={(e) => setRole(e.target.value as AdminRole)}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ADMIN_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">{ROLE_HELP[role]} Applies on their next click.</p>
          </div>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={run} loading={saving} disabled={role === member.role}>
              Save role
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  const t = ACTION_TEXT[action];
  return (
    <Modal open onClose={onClose} title={`${t.title} ${member.name}?`}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{t.body}</p>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={t.destructive ? "destructive" : "default"} onClick={run} loading={saving}>
            {t.button}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- */

function TeamContent() {
  const { user } = useAuth();
  const fetchTeam = useCallback(() => api<AdminTeamMemberView[]>("/admin/admins"), []);
  const team = useApi(fetchTeam);
  const [inviting, setInviting] = useState(false);
  const [acting, setActing] = useState<{ member: AdminTeamMemberView; action: Action } | null>(null);

  const actionsFor = (m: AdminTeamMemberView): { action: Action; label: string }[] => {
    if (m.id === user?.id) return [];
    if (m.status === "disabled") return [{ action: "enable", label: "Re-enable" }];
    const list: { action: Action; label: string }[] = [];
    if (m.status === "invited") list.push({ action: "invite_link", label: "Send new invite" });
    list.push({ action: "role", label: "Change role" });
    if (m.status === "active" && m.mfaEnabled) list.push({ action: "reset_mfa", label: "Reset authenticator" });
    list.push({ action: "disable", label: "Disable" });
    return list;
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Team</h1>
          <p className="text-sm text-muted-foreground">
            Karevo staff who can use this dashboard. Everyone signs in with a password and an authenticator app.
          </p>
        </div>
        <Button onClick={() => setInviting(true)}>
          <HugeiconsIcon icon={Add01Icon} size={16} />
          Add admin
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {team.error ? (
            <p className="p-6 text-sm text-destructive">{team.error.display}</p>
          ) : team.loading && !team.data ? (
            <div className="p-6">
              <LoadingSpinner />
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {(team.data ?? []).map((m) => (
                <li key={m.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">{m.name}</span>
                      {m.id === user?.id && <span className="text-xs text-muted-foreground">(you)</span>}
                      <Badge label={STATUS[m.status].label} variant={STATUS[m.status].variant} />
                      {m.status === "active" && !m.mfaEnabled && <Badge label="Authenticator not set up" variant="neutral" />}
                    </div>
                    <p className="truncate text-sm text-muted-foreground">{m.email}</p>
                    <p className="text-xs text-muted-foreground">
                      {ADMIN_ROLE_LABELS[m.role]} · {m.lastLoginAt ? `Last signed in ${fmtDate(m.lastLoginAt, true)}` : `Added ${fmtDate(m.createdAt)}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {actionsFor(m).map((a) => (
                      <Button
                        key={a.action}
                        size="sm"
                        variant={a.action === "disable" || a.action === "reset_mfa" ? "outline" : "secondary"}
                        className={a.action === "disable" ? "text-destructive" : undefined}
                        onClick={() => setActing({ member: m, action: a.action })}
                      >
                        {a.label}
                      </Button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {inviting && <InviteAdminModal onClose={() => setInviting(false)} onDone={team.reload} />}
      {acting && (
        <MemberActionModal
          member={acting.member}
          action={acting.action}
          onClose={() => setActing(null)}
          onDone={team.reload}
        />
      )}
    </div>
  );
}

export default function TeamPage() {
  return (
    <ProtectedRoute module="team">
      <TeamContent />
    </ProtectedRoute>
  );
}
