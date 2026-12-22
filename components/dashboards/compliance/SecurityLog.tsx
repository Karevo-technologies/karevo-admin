"use client";

import { useCallback, useState, type FormEvent } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  Login03Icon,
  ShieldCheckIcon,
  SquareLock02Icon,
  Timer02Icon,
  UserBlock01Icon,
} from "@hugeicons/core-free-icons";
import { Badge, type BadgeVariant } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { StatCard } from "@/components/dashboards/shared/StatCard";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, fmtDate, type Page, type SecurityEventView, type SecuritySummaryView } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { cn } from "@/lib/utils";

/*
 * The security log (karevo-be D-38): every sign-in, sign-out, failed attempt and
 * blocked request, for patients, organisation staff and admins.
 */

const EVENT_LABEL: Record<string, string> = {
  account_created: "Account created",
  sign_in: "Signed in",
  sign_in_failed: "Failed sign-in",
  mfa_failed: "Wrong 2FA code",
  email_code_failed: "Wrong email code",
  sign_out: "Signed out",
  session_ended: "Session ended",
  session_reuse_detected: "Stolen session alarm",
  session_idle_timeout: "Signed out (idle)",
  password_reset_requested: "Reset link asked for",
  password_reset_completed: "Password reset",
  password_reset_failed: "Bad reset link",
  password_changed: "Password changed",
  reauth_failed: "Wrong password on a change",
  mfa_enabled: "2FA turned on",
  mfa_disabled: "2FA turned off",
  backup_code_used: "Backup code used",
  backup_codes_created: "New backup codes",
  pin_changed: "PIN changed",
  pin_locked: "PIN locked",
  email_confirmed: "Email confirmed",
  profile_changed: "Profile changed",
  account_deactivated: "Account deactivated",
  rate_limited: "Too many requests",
  access_denied: "Access refused",
};

const REASON_LABEL: Record<string, string> = {
  unknown_account: "No account with this email",
  wrong_password: "Wrong password",
  wrong_password_or_deactivated: "Wrong password, or account deactivated",
  deactivated: "Account deactivated",
  invite_not_accepted: "Invite not accepted yet",
  member_removed: "Removed from the team",
  member_invited: "Invite not accepted yet",
  org_suspended: "Organisation suspended",
  org_rejected: "Organisation rejected",
  admin_disabled: "Admin disabled",
  wrong_code: "Wrong code",
  reused_code: "Code already used",
  unknown_link: "Link doesn't exist",
  used_or_expired_link: "Link used or expired",
  account_not_active: "Account not active",
  google_email_has_password_account: "Google account matches a password account",
  password: "Email and password",
  google: "Google",
  password_and_mfa: "Password and authenticator",
  setup_2fa: "Wrong password to set up 2FA",
  disable_2fa: "Wrong password to turn off 2FA",
  password_and_backup_code: "Password and backup code",
  backup_codes: "Making new backup codes",
  backup_codes_code: "Wrong code for new backup codes",
  reset_by_org_admin: "Reset by an organisation admin",
  reset_by_karevo: "Reset by Karevo",
  disable_2fa_code: "Wrong code to turn off 2FA",
  TWO_FACTOR_REQUIRED: "Two-factor not set up yet",
  first_sign_in_mfa_setup: "First sign-in, set up authenticator",
  org_registered: "Registered an organisation",
  invite_accepted: "Accepted an invite",
  removed_from_team: "Removed from the team",
  device_removed: "Device removed",
  other_sessions: "Signed out other devices",
  first_password: "First password set",
  FORBIDDEN: "Not allowed for this role",
  ORG_NOT_VERIFIED: "Organisation not verified yet",
};

const REALM_LABEL: Record<string, string> = { patient: "Patient", org: "Organisation", admin: "Admin", system: "Not signed in" };

const REALMS = [
  { value: "", label: "Everyone" },
  { value: "patient", label: "Patients" },
  { value: "org", label: "Organisations" },
  { value: "admin", label: "Admins" },
  { value: "system", label: "Not signed in" },
];

const EVENTS = [
  { value: "", label: "All events" },
  { value: "sign_in", label: "Sign-ins" },
  { value: "sign_in_failed", label: "Failed sign-ins" },
  { value: "sign_out", label: "Sign-outs" },
  { value: "session_reuse_detected", label: "Stolen session alarms" },
  { value: "rate_limited", label: "Too many requests" },
  { value: "access_denied", label: "Access refused" },
  { value: "password_reset_completed", label: "Password resets" },
  { value: "password_changed", label: "Password changes" },
];

const OUTCOME_VARIANT: Record<string, BadgeVariant> = { success: "approved", failure: "pending", blocked: "declined" };

function reasonText(reason: string | null) {
  if (!reason) return "";
  if (reason.startsWith("signup") || reason.startsWith("org_signup") || reason.startsWith("signin")) {
    return reason.endsWith(":out_of_guesses") ? "Out of guesses" : "Wrong code";
  }
  return REASON_LABEL[reason] ?? reason.replace(/_/g, " ");
}

type Filters = { realm: string; event: string; problems: boolean; email?: string; ip?: string };

const withoutSearch = ({ realm, event, problems }: Filters): Filters => ({ realm, event, problems });

export function SecurityLog() {
  const [filters, setFilters] = useState<Filters>({ realm: "", event: "", problems: false });
  const [search, setSearch] = useState("");
  const [searchError, setSearchError] = useState("");
  const [extra, setExtra] = useState<{ key: string; rows: SecurityEventView[]; cursor: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const key = JSON.stringify(filters);

  const summary = useApi(useCallback(() => api<SecuritySummaryView>("/admin/audit/security-summary"), []));
  const fetchPage = useCallback(
    (cursor?: string) =>
      api<Page<SecurityEventView>>("/admin/audit/security-events", {
        query: {
          realm: filters.realm || undefined,
          event: filters.event || undefined,
          problems: filters.problems ? "true" : undefined,
          email: filters.email,
          ip: filters.ip,
          limit: 40,
          cursor,
        },
      }),
    [filters],
  );
  const fetchFirst = useCallback(() => fetchPage(), [fetchPage]);
  const list = useApi(fetchFirst);

  const more = extra?.key === key ? extra : null;
  const rows = [...(list.data?.data ?? []), ...(more?.rows ?? [])];
  const nextCursor = more ? more.cursor : (list.data?.nextCursor ?? null);

  const loadMore = async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await fetchPage(nextCursor);
      setExtra({ key, rows: [...(more?.rows ?? []), ...page.data], cursor: page.nextCursor });
    } finally {
      setLoadingMore(false);
    }
  };

  const lookUp = (e: FormEvent) => {
    e.preventDefault();
    const value = search.trim();
    setSearchError("");
    if (!value) return setFilters(withoutSearch);
    if (value.includes("@")) return setFilters((f) => ({ ...f, email: value.toLowerCase(), ip: undefined }));
    if (/^[0-9a-fA-F:.]{3,45}$/.test(value)) return setFilters((f) => ({ ...f, ip: value, email: undefined }));
    setSearchError("Enter a full email address or an IP address.");
  };
  const lookUpIp = (ip: string) => {
    setSearch(ip);
    setFilters((f) => ({ ...f, ip, email: undefined }));
  };

  const s = summary.data;
  const chip = (active: boolean) =>
    cn(
      "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
      active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground",
    );

  return (
    <div className="space-y-6">
      <section>
        <p className="mb-3 text-xs font-medium text-muted-foreground">Last 24 hours</p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard icon={<HugeiconsIcon icon={Login03Icon} size={20} />} label="Sign-ins" value={s?.signIns ?? "—"} tone="approved" />
          <StatCard icon={<HugeiconsIcon icon={UserBlock01Icon} size={20} />} label="Failed sign-in steps" value={s?.failedSignIns ?? "—"} tone="pending" />
          <StatCard icon={<HugeiconsIcon icon={Timer02Icon} size={20} />} label="Blocked: too many tries" value={s?.rateLimited ?? "—"} tone="declined" />
          <StatCard icon={<HugeiconsIcon icon={SquareLock02Icon} size={20} />} label="Stolen session alarms" value={s?.tokenReuse ?? "—"} tone={s?.tokenReuse ? "declined" : "neutral"} />
          <StatCard icon={<HugeiconsIcon icon={ShieldCheckIcon} size={20} />} label="Access refused" value={s?.accessDenied ?? "—"} tone="viewed" />
        </div>
        {s && (s.flaggedIps.length > 0 || s.flaggedAccounts.length > 0) && (
          <Card className="mt-3 rounded-2xl border-amber-300/60 dark:border-amber-400/30">
            <CardContent className="space-y-2 text-sm">
              <p className="flex items-center gap-2 font-semibold text-foreground">
                <HugeiconsIcon icon={Alert02Icon} size={18} className="text-amber-600 dark:text-amber-300" />
                Worth a look: 5 or more failures in a day
              </p>
              <div className="flex flex-wrap gap-2">
                {s.flaggedIps.map((f) => (
                  <button key={f.ip} onClick={() => lookUpIp(f.ip)} className="rounded-full bg-muted px-3 py-1 font-mono text-xs text-foreground hover:bg-accent">
                    {f.ip} · {f.failures}
                  </button>
                ))}
                {s.flaggedAccounts.map((f) => (
                  <span key={f.emailHint} className="rounded-full bg-muted px-3 py-1 text-xs text-foreground">
                    {f.emailHint} · {f.failures}
                  </span>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">Click an IP to see its events. Addresses are shortened: search the full address to see them.</p>
            </CardContent>
          </Card>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {REALMS.map((r) => (
            <button key={r.value} onClick={() => setFilters((f) => ({ ...f, realm: r.value }))} className={chip(filters.realm === r.value)}>
              {r.label}
            </button>
          ))}
          <span className="mx-1 hidden w-px bg-border sm:block" />
          <button onClick={() => setFilters((f) => ({ ...f, problems: !f.problems }))} className={chip(filters.problems)}>
            Only problems
          </button>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <select
            aria-label="Event"
            value={filters.event}
            onChange={(e) => setFilters((f) => ({ ...f, event: e.target.value }))}
            className="h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground"
          >
            {EVENTS.map((e) => (
              <option key={e.value} value={e.value}>
                {e.label}
              </option>
            ))}
          </select>
          <form onSubmit={lookUp} className="flex flex-1 gap-2">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Full email address or IP" aria-label="Search by email or IP" className="h-9" />
            <Button type="submit" variant="outline" className="h-9">
              Search
            </Button>
          </form>
        </div>
        {searchError && <p className="text-xs text-destructive">{searchError}</p>}
        {(filters.email || filters.ip) && (
          <p className="text-xs text-muted-foreground">
            Showing events for {filters.email ?? filters.ip}. This search is recorded in the admin audit log.{" "}
            <button
              className="font-medium text-primary underline-offset-2 hover:underline"
              onClick={() => {
                setSearch("");
                setFilters(withoutSearch);
              }}
            >
              Clear
            </button>
          </p>
        )}
      </section>

      <Card className="rounded-2xl">
        <CardContent className="py-2">
          {list.error ? (
            <p className="py-4 text-sm text-destructive">{list.error.display}</p>
          ) : list.loading && !list.data ? (
            <LoadingSpinner />
          ) : rows.length === 0 ? (
            <EmptyState icon={<HugeiconsIcon icon={ShieldCheckIcon} size={20} />} title="Nothing here" message="No security events match these filters." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2.5 pr-3 font-medium">When</th>
                    <th className="py-2.5 pr-3 font-medium">Event</th>
                    <th className="py-2.5 pr-3 font-medium">Who</th>
                    <th className="py-2.5 pr-3 font-medium">From</th>
                    <th className="py-2.5 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => (
                    <tr key={e.id} className="border-b border-border align-top last:border-b-0">
                      <td className="whitespace-nowrap py-2.5 pr-3 text-muted-foreground">{fmtDate(e.occurredAt, true)}</td>
                      <td className="py-2.5 pr-3">
                        <Badge label={EVENT_LABEL[e.event] ?? e.event} variant={OUTCOME_VARIANT[e.outcome] ?? "neutral"} />
                      </td>
                      <td className="py-2.5 pr-3 text-foreground">
                        {e.actor ? e.actor.label : (e.emailHint ?? "—")}
                        <span className="block text-xs text-muted-foreground">
                          {[REALM_LABEL[e.realm], e.actor?.detail !== REALM_LABEL[e.realm] ? e.actor?.detail : null, e.actor && e.emailHint].filter(Boolean).join(" · ")}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">
                        {e.ip ? (
                          <button onClick={() => lookUpIp(e.ip!)} className="font-mono text-xs text-foreground hover:underline" title={e.forwardedFor ? `Forwarded for: ${e.forwardedFor}` : undefined}>
                            {e.ip}
                          </button>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                        {e.device && <span className="block text-xs text-muted-foreground">{e.device}</span>}
                      </td>
                      <td className="py-2.5 text-foreground">
                        {reasonText(e.reason)}
                        {(e.event === "access_denied" || e.event === "rate_limited") && e.path && (
                          <span className="block font-mono text-xs text-muted-foreground">{e.path.replace(/^\/api\/v1/, "")}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      {nextCursor && (
        <Button variant="outline" loading={loadingMore} onClick={loadMore} className="w-full">
          Load more
        </Button>
      )}
    </div>
  );
}
