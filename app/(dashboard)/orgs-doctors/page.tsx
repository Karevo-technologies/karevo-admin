"use client";

import { useCallback, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Add01Icon,
  Building01Icon,
  Search01Icon,
  Stethoscope02Icon,
} from "@hugeicons/core-free-icons";
import { EmptyState } from "@/components/common/EmptyState";
import { Button } from "@/components/common/Button";
import { Badge, type BadgeVariant } from "@/components/common/Badge";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Modal } from "@/components/common/Modal";
import { OrgDocuments } from "@/components/dashboards/orgs/OrgDocuments";
import { ProtectedRoute } from "@/components/dashboards/shared/ProtectedRoute";
import { useAuth } from "@/context/AuthContext";
import {
  EMPTY_REASON,
  ReasonFields,
  reasonBody,
  reasonError,
  type ReasonValue,
} from "@/components/dashboards/shared/ReasonFields";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  api,
  errorText,
  fmtDate,
  ORG_KINDS,
  REASON_LABEL,
  type AdminOrgDetailView,
  type AdminOrgMemberView,
  type AdminOrgView,
  type OrgKind,
  type OrgStatus,
  type OrgTransition,
  type Page,
  type ReasonCode,
} from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { cn } from "@/lib/utils";
import { formatDateOnly } from "@/utils/formatDate";

const STATUS_BADGE: Record<OrgStatus, { label: string; variant: BadgeVariant }> = {
  pending: { label: "Pending review", variant: "pending" },
  verified: { label: "Verified", variant: "approved" },
  rejected: { label: "Rejected", variant: "declined" },
  suspended: { label: "Suspended", variant: "declined" },
};

/** A pending organisation is still gathering documents until it sends them for review. */
/** The invite went to their inbox. The link is never shown here, so only they can use it (D-26). */
function InviteSent({ name, email, expiresAt }: { name: string; email: string; expiresAt: string }) {
  return (
    <div className="space-y-1 rounded-2xl bg-muted p-4 text-sm">
      <p className="text-foreground">
        We&apos;ve emailed {name} an invite at <span className="font-semibold break-all">{email}</span>.
      </p>
      <p className="text-muted-foreground">
        It works until {formatDateOnly(expiresAt)}. If it doesn&apos;t arrive, ask them to check their spam folder, or send
        a new invite.
      </p>
    </div>
  );
}

function statusBadge(org: AdminOrgView): { label: string; variant: BadgeVariant } {
  if (org.status === "pending" && !org.submittedAt) return { label: "Waiting for documents", variant: "neutral" };
  return STATUS_BADGE[org.status];
}

type Filter = "review" | "gathering" | Exclude<OrgStatus, "pending"> | "all";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "review", label: "Ready to review" },
  { value: "gathering", label: "Waiting for documents" },
  { value: "verified", label: "Verified" },
  { value: "suspended", label: "Suspended" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
];

const FILTER_QUERY: Record<Filter, { status?: OrgStatus; submitted?: string }> = {
  review: { status: "pending", submitted: "true" },
  gathering: { status: "pending", submitted: "false" },
  verified: { status: "verified" },
  suspended: { status: "suspended" },
  rejected: { status: "rejected" },
  all: {},
};

const KIND_LABEL: Record<OrgKind, string> = {
  hospital: "Hospital",
  clinic: "Clinic",
  lab: "Laboratory",
  pharmacy: "Pharmacy",
  insurer: "Insurer",
  school: "School",
  employer: "Employer",
  other: "Other",
};

const TRANSITIONS: Record<OrgStatus, OrgTransition[]> = {
  pending: ["approve", "reject"],
  verified: ["suspend"],
  suspended: ["reinstate"],
  rejected: ["approve"],
};

const TRANSITION_TEXT: Record<OrgTransition, { label: string; help: string; reasons: ReasonCode[]; destructive?: boolean }> = {
  approve: {
    label: "Approve",
    help: "Only approve once its documents check out. Its staff can then check patients in, request records and invite their team. We'll email its admins.",
    reasons: ["documents_verified", "identity_confirmed", "org_request"],
  },
  reject: {
    label: "Reject",
    help: "Its staff won't be able to sign in. We'll email its admins, without the reason or note. If it only needs to fix a document, ask for changes instead.",
    reasons: ["documents_invalid", "identity_mismatch", "duplicate_account", "fraud_suspected"],
    destructive: true,
  },
  suspend: {
    label: "Suspend",
    help: "Its staff are signed out and lose access until it's reinstated.",
    reasons: ["policy_violation", "fraud_suspected", "compliance_review", "org_request"],
    destructive: true,
  },
  reinstate: {
    label: "Reinstate",
    help: "Its staff can sign in again.",
    reasons: ["compliance_review", "org_request", "documents_verified"],
  },
};

/** What can be done now. Approving needs documents, which the API checks too. */
function availableActions(org: AdminOrgDetailView): OrgTransition[] {
  const ready = !!org.submittedAt && org.documents.every((d) => !d.required || d.file);
  return TRANSITIONS[org.status].filter((a) => a !== "approve" || ready);
}

/* ---------------------------------------------------------------- */

function CreateOrgModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({
    name: "",
    kind: "hospital" as OrgKind,
    cacNumber: "",
    email: "",
    phone: "",
    authorisedPerson: "",
    adminName: "",
    adminEmail: "",
  });
  const [reason, setReason] = useState<ReasonValue>({ reasonCode: "org_request", note: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState<{ email: string; expiresAt: string } | null>(null);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async () => {
    if (form.name.trim().length < 2) return setError("Enter the organisation's name.");
    if (form.adminName.trim().length < 2 || !form.adminEmail.trim()) return setError("Add the first admin's name and email.");
    const rErr = reasonError(reason);
    if (rErr) return setError(rErr);
    setError("");
    setSaving(true);
    const opt = (v: string) => (v.trim() ? v.trim() : undefined);
    try {
      const res = await api<{ org: AdminOrgView; inviteExpiresAt: string }>("/admin/orgs", {
        method: "POST",
        body: {
          name: form.name.trim(),
          kind: form.kind,
          cacNumber: opt(form.cacNumber),
          email: opt(form.email),
          phone: opt(form.phone),
          authorisedPerson: opt(form.authorisedPerson),
          firstAdmin: { name: form.adminName.trim(), email: form.adminEmail.trim() },
          ...reasonBody(reason),
        },
      });
      setSent({ email: form.adminEmail.trim(), expiresAt: res.inviteExpiresAt });
      onCreated();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={sent ? "Organisation added" : "Add an organisation"}>
      {sent ? (
        <div className="space-y-4">
          <InviteSent name={form.adminName.trim()} email={sent.email} expiresAt={sent.expiresAt} />
          <p className="text-sm text-muted-foreground">
            Once they&apos;ve uploaded their documents, <strong className="text-foreground">{form.name}</strong> appears under
            Ready to review.
          </p>
          <div className="flex justify-end">
            <Button onClick={onClose}>Done</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="org-name">Organisation name</Label>
              <Input id="org-name" value={form.name} onChange={set("name")} placeholder="e.g. Reddington Hospital, Lagos" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-kind">Type</Label>
              <select
                id="org-kind"
                value={form.kind}
                onChange={set("kind")}
                className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground"
              >
                {ORG_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-cac">CAC number (optional)</Label>
              <Input id="org-cac" value={form.cacNumber} onChange={set("cacNumber")} placeholder="RC-123456" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-email">Organisation email (optional)</Label>
              <Input id="org-email" type="email" value={form.email} onChange={set("email")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-phone">Phone (optional)</Label>
              <Input id="org-phone" value={form.phone} onChange={set("phone")} placeholder="+234…" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="org-person">Authorised person (optional)</Label>
              <Input id="org-person" value={form.authorisedPerson} onChange={set("authorisedPerson")} />
            </div>
          </div>

          <div className="rounded-xl border border-border p-3">
            <p className="mb-2 text-sm font-medium text-foreground">First admin</p>
            <p className="mb-3 text-xs text-muted-foreground">
              They get an invite link to set a password, then upload the organisation&apos;s documents.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="admin-name">Full name</Label>
                <Input id="admin-name" value={form.adminName} onChange={set("adminName")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="admin-email">Work email</Label>
                <Input id="admin-email" type="email" value={form.adminEmail} onChange={set("adminEmail")} />
              </div>
            </div>
          </div>

          <ReasonFields value={reason} onChange={setReason} options={["org_request", "documents_verified"]} />
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button loading={saving} onClick={submit}>
              Add organisation
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ---------------------------------------------------------------- */

type OrgAction = OrgTransition | "invite" | "request-changes";

const CHANGES_REASONS: ReasonCode[] = ["documents_invalid", "identity_mismatch", "compliance_review", "org_request"];

/** Reasons that fit resetting someone's two-factor after a lost phone. */
const RESET_2FA_REASONS: ReasonCode[] = ["identity_confirmed", "support_request", "org_request"];

function OrgDetail({ orgId, onChanged }: { orgId: string; onChanged: () => void }) {
  const { user } = useAuth();
  const canReset2fa = user?.role === "super_admin";
  const [resetting, setResetting] = useState<AdminOrgMemberView | null>(null);
  const [resetReason, setResetReason] = useState<ReasonValue>(EMPTY_REASON);
  const [resetError, setResetError] = useState("");
  const [resetBusy, setResetBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const fetchOrg = useCallback(() => api<AdminOrgDetailView>(`/admin/orgs/${orgId}`), [orgId]);
  const { data: org, error, loading, reload } = useApi(fetchOrg);

  const [action, setAction] = useState<OrgAction | null>(null);
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState<ReasonValue>(EMPTY_REASON);
  const [invite, setInvite] = useState({ name: "", email: "" });
  const [sent, setSent] = useState<{ email: string; expiresAt: string } | null>(null);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  if (!org) {
    return (
      <Card className="rounded-2xl">
        <CardContent>{error ? <p className="text-sm text-destructive">{error.display}</p> : loading && <LoadingSpinner />}</CardContent>
      </Card>
    );
  }

  const open = (a: OrgAction) => {
    setAction(a);
    setReason({
      reasonCode: a === "invite" ? "org_request" : a === "request-changes" ? CHANGES_REASONS[0] : TRANSITION_TEXT[a].reasons[0],
      note: "",
    });
    setMessage("");
    setInvite({ name: "", email: "" });
    setSent(null);
    setFormError("");
  };

  const submit = async () => {
    if (!action) return;
    if (action === "request-changes") {
      if (message.trim().length < 10) return setFormError("Tell the organisation what to fix.");
    } else {
      const rErr = reasonError(reason);
      if (rErr) return setFormError(rErr);
    }
    if (action === "invite" && (invite.name.trim().length < 2 || !invite.email.trim())) {
      return setFormError("Add their name and email.");
    }
    setSaving(true);
    setFormError("");
    try {
      if (action === "invite") {
        const res = await api<{ inviteExpiresAt: string }>(`/admin/orgs/${org.id}/admins`, {
          method: "POST",
          body: { name: invite.name.trim(), email: invite.email.trim(), ...reasonBody(reason) },
        });
        setSent({ email: invite.email.trim(), expiresAt: res.inviteExpiresAt });
      } else if (action === "request-changes") {
        await api(`/admin/orgs/${org.id}/request-changes`, {
          method: "POST",
          body: { reasonCode: reason.reasonCode, message: message.trim() },
        });
        setAction(null);
      } else {
        await api(`/admin/orgs/${org.id}/${action}`, { method: "POST", body: reasonBody(reason) });
        setAction(null);
      }
      reload();
      onChanged();
    } catch (e) {
      setFormError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const openReset = (m: AdminOrgMemberView) => {
    setResetting(m);
    setResetReason({ reasonCode: RESET_2FA_REASONS[0], note: "" });
    setResetError("");
    setNotice("");
  };

  const reset2fa = async () => {
    if (!resetting) return;
    const rErr = reasonError(resetReason);
    if (rErr) return setResetError(rErr);
    setResetBusy(true);
    setResetError("");
    try {
      await api(`/admin/orgs/${org.id}/members/${resetting.id}/reset-mfa`, { method: "POST", body: reasonBody(resetReason) });
      setNotice(`Two-factor was reset for ${resetting.name}. They've been signed out and will set it up again after their password.`);
      setResetting(null);
      reload();
    } catch (e) {
      setResetError(errorText(e));
    } finally {
      setResetBusy(false);
    }
  };

  const badge = statusBadge(org);
  const changing = action === "request-changes";
  const t = action && action !== "invite" && action !== "request-changes" ? TRANSITION_TEXT[action] : null;
  const actions = availableActions(org);
  const canAskForChanges = org.status === "rejected" || (org.status === "pending" && !!org.submittedAt);

  return (
    <Card className="rounded-2xl">
      <CardContent className="space-y-5 py-4 sm:py-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.12em] text-muted-foreground">{KIND_LABEL[org.kind]}</p>
            <h2 className="text-lg font-semibold text-foreground">{org.name}</h2>
            {org.statusReason && <p className="mt-1 text-xs text-muted-foreground">Last change: {org.statusReason}</p>}
          </div>
          <Badge label={badge.label} variant={badge.variant} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {[
            ["CAC number", org.cacNumber ?? "—"],
            ["Authorised person", org.authorisedPerson ?? "—"],
            ["Email", org.email ?? "—"],
            ["Phone", org.phone ?? "—"],
            ["Added", fmtDate(org.createdAt)],
            ["Staff accounts", String(org.memberCount)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-border bg-muted/40 p-3">
              <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
              <p className="mt-1 break-all text-sm font-medium text-foreground">{value}</p>
            </div>
          ))}
        </div>

        <OrgDocuments org={org} />

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Pending requests", org.stats.pendingRequests],
            ["Active consents", org.stats.activeConsents],
            ["Records issued", org.stats.recordsIssued],
            ["Record views (30d)", org.stats.recordAccesses30d],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-border p-3 text-center">
              <p className="text-xl font-bold text-foreground">{value}</p>
              <p className="text-[11px] text-muted-foreground">{label}</p>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 text-sm font-medium text-foreground">
              <HugeiconsIcon icon={Stethoscope02Icon} size={15} /> Staff
            </p>
            <Button size="sm" variant="outline" onClick={() => open("invite")}>
              Invite an admin
            </Button>
          </div>
          {notice && <p className="rounded-lg bg-muted px-3 py-2 text-sm text-foreground">{notice}</p>}
          {org.members.length === 0 ? (
            <p className="text-sm text-muted-foreground">No staff yet.</p>
          ) : (
            org.members.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{m.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                  <Badge label={m.role === "admin" ? "Admin" : "Member"} variant="neutral" />
                  {m.status === "active" && (
                    <Badge label={m.twoFactorEnabled ? "2FA on" : "2FA not set up"} variant={m.twoFactorEnabled ? "approved" : "pending"} />
                  )}
                  <Badge
                    label={m.status === "active" ? "Active" : m.status === "invited" ? "Invited" : "Removed"}
                    variant={m.status === "active" ? "approved" : m.status === "invited" ? "pending" : "declined"}
                  />
                  {canReset2fa && m.twoFactorEnabled && (
                    <Button size="sm" variant="outline" onClick={() => openReset(m)}>
                      Reset 2FA
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          {org.status === "pending" && !org.submittedAt && (
            <p className="mr-auto self-center text-xs text-muted-foreground">You can approve it once it has sent its documents.</p>
          )}
          {canAskForChanges && (
            <Button variant="outline" onClick={() => open("request-changes")}>
              Ask for changes
            </Button>
          )}
          {actions.map((a) => (
            <Button key={a} variant={TRANSITION_TEXT[a].destructive ? "destructive" : "default"} onClick={() => open(a)}>
              {TRANSITION_TEXT[a].label}
            </Button>
          ))}
        </div>
      </CardContent>

      <Modal
        open={!!action}
        onClose={() => setAction(null)}
        title={
          action === "invite"
            ? sent
              ? "Invite sent"
              : `Invite an admin to ${org.name}`
            : changing
              ? `Ask ${org.name} for changes`
              : `${t?.label} ${org.name}`
        }
      >
        {sent ? (
          <div className="space-y-4">
            <InviteSent name={invite.name.trim()} email={sent.email} expiresAt={sent.expiresAt} />
            <div className="flex justify-end">
              <Button onClick={() => setAction(null)}>Done</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {t && <p className="text-sm text-muted-foreground">{t.help}</p>}
            {action === "invite" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="inv-name">Full name</Label>
                  <Input id="inv-name" value={invite.name} onChange={(e) => setInvite((v) => ({ ...v, name: e.target.value }))} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="inv-email">Work email</Label>
                  <Input
                    id="inv-email"
                    type="email"
                    value={invite.email}
                    onChange={(e) => setInvite((v) => ({ ...v, email: e.target.value }))}
                  />
                </div>
              </div>
            )}
            {changing ? (
              <>
                <p className="text-sm text-muted-foreground">
                  Its documents open again so it can fix them and send them back. {org.status === "rejected" && "It can sign in again too."}
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="changes-reason">Reason (for our log)</Label>
                  <select
                    id="changes-reason"
                    value={reason.reasonCode}
                    onChange={(e) => setReason({ reasonCode: e.target.value as ReasonCode, note: "" })}
                    className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground"
                  >
                    {CHANGES_REASONS.map((c) => (
                      <option key={c} value={c}>
                        {REASON_LABEL[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="changes-message">Message to the organisation</Label>
                  <Textarea
                    id="changes-message"
                    rows={4}
                    maxLength={1000}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="e.g. Your operating licence expired in March. Please upload the current one."
                  />
                  <p className="text-xs text-muted-foreground">Its admins see this on their dashboard and by email.</p>
                </div>
              </>
            ) : (
              <ReasonFields
                value={reason}
                onChange={setReason}
                options={action === "invite" ? ["org_request", "support_request"] : t?.reasons ?? []}
              />
            )}
            {formError && <p className="text-xs text-destructive">{formError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setAction(null)}>
                Cancel
              </Button>
              <Button variant={t?.destructive ? "destructive" : "default"} loading={saving} onClick={submit}>
                {action === "invite" ? "Create invite" : changing ? "Send" : t?.label}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!resetting} onClose={() => setResetting(null)} title={`Reset two-factor for ${resetting?.name ?? ""}?`}>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Only for someone who lost their phone and has no admin at their organisation to reset it, usually because they&apos;re the only admin.
            Before you do this, confirm it&apos;s really them: call or email them on a number or address we already hold, not one they give you now.
          </p>
          <p className="text-sm text-muted-foreground">
            They&apos;ll be signed out everywhere and set up two-factor again after their password. Their organisation sees this in its activity log.
          </p>
          <ReasonFields value={resetReason} onChange={setResetReason} options={RESET_2FA_REASONS} />
          {resetError && <p className="text-xs text-destructive">{resetError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setResetting(null)}>
              Cancel
            </Button>
            <Button variant="destructive" loading={resetBusy} onClick={reset2fa}>
              Reset 2FA
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}

/* ---------------------------------------------------------------- */

function OrgsDoctorsContent() {
  const [filter, setFilter] = useState<Filter>("review");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [extra, setExtra] = useState<{ key: string; rows: AdminOrgView[]; cursor: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const listKey = `${filter}|${search}`;
  const listQuery = useCallback(
    (cursor?: string) =>
      api<Page<AdminOrgView>>("/admin/orgs", {
        query: { ...FILTER_QUERY[filter], q: search || undefined, limit: 25, cursor },
      }),
    [filter, search],
  );
  const fetchList = useCallback(() => listQuery(), [listQuery]);
  const list = useApi(fetchList);

  const more = extra?.key === listKey ? extra : null;
  const rows = [...(list.data?.data ?? []), ...(more?.rows ?? [])];
  const nextCursor = more ? more.cursor : list.data?.nextCursor ?? null;

  const loadMore = async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await listQuery(nextCursor);
      setExtra({ key: listKey, rows: [...(more?.rows ?? []), ...page.data], cursor: page.nextCursor });
    } finally {
      setLoadingMore(false);
    }
  };

  const refresh = () => {
    setExtra(null);
    list.reload();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Orgs & Doctors</h1>
          <p className="text-sm text-muted-foreground">
            Check the documents organisations send, approve them, and manage who can sign in for them.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <HugeiconsIcon icon={Add01Icon} size={16} />
          Add organisation
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setFilter(f.value)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                filter === f.value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative sm:w-64">
          <HugeiconsIcon
            icon={Search01Icon}
            size={15}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && setSearch(query.trim())}
            onBlur={() => setSearch(query.trim())}
            placeholder="Search by name"
            className="pl-8"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <Card className="rounded-2xl">
          <CardContent className="space-y-3 py-4">
            {list.error ? (
              <p className="text-sm text-destructive">{list.error.display}</p>
            ) : list.loading && !list.data ? (
              <LoadingSpinner />
            ) : rows.length === 0 ? (
              <EmptyState
                icon={<HugeiconsIcon icon={Building01Icon} size={20} />}
                title={filter === "review" ? "Queue is empty" : "No organisations"}
                message={
                  filter === "review"
                    ? "Organisations that have sent their documents appear here."
                    : filter === "gathering"
                      ? "Organisations that have signed up but not sent their documents appear here."
                      : "Organisations with this status will appear here."
                }
              />
            ) : (
              <>
                {rows.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => setSelectedId(o.id)}
                    className={cn(
                      "flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-muted",
                      selectedId === o.id ? "border-primary bg-primary/5" : "border-border bg-background",
                    )}
                  >
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <HugeiconsIcon icon={Building01Icon} size={18} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="truncate font-medium text-foreground">{o.name}</p>
                        <Badge {...statusBadge(o)} />
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {KIND_LABEL[o.kind]} · {o.memberCount} staff · added {fmtDate(o.createdAt)}
                      </p>
                    </div>
                  </button>
                ))}
                {nextCursor && (
                  <Button variant="outline" loading={loadingMore} onClick={loadMore} className="w-full">
                    Load more
                  </Button>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {selectedId ? (
          <OrgDetail key={selectedId} orgId={selectedId} onChanged={refresh} />
        ) : (
          <Card className="rounded-2xl">
            <CardContent>
              <EmptyState
                icon={<HugeiconsIcon icon={Building01Icon} size={20} />}
                title="Select an organisation"
                message="Pick one from the list to see its details and staff, approve it, or invite an admin."
              />
            </CardContent>
          </Card>
        )}
      </div>

      {creating && <CreateOrgModal onClose={() => setCreating(false)} onCreated={refresh} />}
    </div>
  );
}

export default function OrgsDoctorsPage() {
  return (
    <ProtectedRoute module="orgs_doctors">
      <OrgsDoctorsContent />
    </ProtectedRoute>
  );
}
