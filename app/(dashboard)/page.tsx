"use client";

import { useCallback } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Building01Icon,
  Stethoscope02Icon,
  UserMultiple02Icon,
  File01Icon,
  Activity01Icon,
  Clock01Icon,
  CheckmarkCircle01Icon,
  ShieldCheckIcon,
} from "@hugeicons/core-free-icons";
import { ProtectedRoute } from "@/components/dashboards/shared/ProtectedRoute";
import { StatCard } from "@/components/dashboards/shared/StatCard";
import { ActivityLogItem } from "@/components/dashboards/shared/ActivityLogItem";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/context/AuthContext";
import { ADMIN_ROLE_LABELS, canAccessModule } from "@/lib/rbac";
import { api, fmtDate, type AdminActionView, type OverviewView, type Page } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { toActivityItem } from "@/lib/adminActions";

const n = (v: number) => v.toLocaleString("en-NG");

export default function OverviewPage() {
  const { user } = useAuth();
  const canSeeAudit = !!user && canAccessModule(user.role, "compliance_security");
  const canSeeUsers = !!user && canAccessModule(user.role, "users");

  const overview = useApi(useCallback(() => api<OverviewView>("/admin/overview"), []));
  const fetchActions = useCallback(
    () => api<Page<AdminActionView>>("/admin/audit/admin-actions", { query: { limit: 8 } }),
    [],
  );
  const actions = useApi(canSeeAudit ? fetchActions : null);

  const o = overview.data;
  const pendingNin = o ? o.patients.total - o.patients.ninVerified : 0;

  return (
    <ProtectedRoute module="overview">
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Overview</h1>
          <p className="text-sm text-muted-foreground">
            Signed in as {user?.name} · {user && ADMIN_ROLE_LABELS[user.role]}
            {o && <> · Updated {fmtDate(o.generatedAt, true)}</>}
          </p>
        </div>

        {overview.error && <p className="text-sm text-destructive">{overview.error.display}</p>}
        {!o && overview.loading && <LoadingSpinner />}

        {o && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Verified organisations" value={n(o.orgs.verified)} tone="approved" icon={<HugeiconsIcon icon={Building01Icon} size={18} />} />
              <StatCard label="Active staff accounts" value={n(o.activeOrgMembers)} tone="viewed" icon={<HugeiconsIcon icon={Stethoscope02Icon} size={18} />} />
              <StatCard label="Patients" value={n(o.patients.total)} tone="neutral" icon={<HugeiconsIcon icon={UserMultiple02Icon} size={18} />} />
              <StatCard label="Records accessed (7d)" value={n(o.recordAccesses.last7d)} tone="pending" icon={<HugeiconsIcon icon={File01Icon} size={18} />} />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Organisations awaiting review" value={n(o.orgs.pending)} tone="pending" icon={<HugeiconsIcon icon={Clock01Icon} size={18} />} />
              <StatCard label="NINs not yet verified" value={n(pendingNin)} tone="pending" icon={<HugeiconsIcon icon={ShieldCheckIcon} size={18} />} />
              <StatCard label="Active consents" value={n(o.consents.active)} tone="approved" icon={<HugeiconsIcon icon={CheckmarkCircle01Icon} size={18} />} />
              <StatCard label="Health records" value={n(o.records)} tone="neutral" icon={<HugeiconsIcon icon={File01Icon} size={18} />} />
            </div>

            {(o.orgs.pending > 0 || (pendingNin > 0 && canSeeUsers)) && (
              <Card className="rounded-2xl">
                <CardContent className="flex flex-wrap gap-3 text-sm">
                  {o.orgs.pending > 0 && canAccessModule(user!.role, "orgs_doctors") && (
                    <Link href="/orgs-doctors" className="font-medium text-primary hover:underline">
                      Review {o.orgs.pending} pending organisation{o.orgs.pending === 1 ? "" : "s"} →
                    </Link>
                  )}
                  {pendingNin > 0 && canSeeUsers && (
                    <Link href="/users" className="font-medium text-primary hover:underline">
                      Verify {pendingNin} patient NIN{pendingNin === 1 ? "" : "s"} →
                    </Link>
                  )}
                </CardContent>
              </Card>
            )}
          </>
        )}

        {canSeeAudit && (
          <Card className="rounded-2xl">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <HugeiconsIcon icon={Activity01Icon} size={16} />
                Recent admin activity
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!actions.data && actions.loading ? (
                <LoadingSpinner />
              ) : actions.error ? (
                <p className="text-sm text-destructive">{actions.error.display}</p>
              ) : !actions.data?.data.length ? (
                <EmptyState
                  icon={<HugeiconsIcon icon={Activity01Icon} size={20} />}
                  title="No activity yet"
                  message="Approvals, verifications and other admin actions will appear here."
                />
              ) : (
                actions.data.data.map((a) => <ActivityLogItem key={a.id} item={toActivityItem(a)} />)
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </ProtectedRoute>
  );
}
