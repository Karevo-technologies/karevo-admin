"use client";

import { useCallback, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ShieldCheckIcon } from "@hugeicons/core-free-icons";
import { EmptyState } from "@/components/common/EmptyState";
import { Button } from "@/components/common/Button";
import { Badge } from "@/components/common/Badge";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { SecurityLog } from "@/components/dashboards/compliance/SecurityLog";
import { ProtectedRoute } from "@/components/dashboards/shared/ProtectedRoute";
import { Card, CardContent } from "@/components/ui/card";
import { api, fmtDate, type AdminActionView, type Page } from "@/lib/api";
import { actionLabel, actionStatus, reasonLabel } from "@/lib/adminActions";
import { ADMIN_ROLE_LABELS } from "@/lib/rbac";
import { useApi } from "@/lib/useApi";
import { cn } from "@/lib/utils";

const FILTERS: { value: string; label: string }[] = [
  { value: "", label: "All actions" },
  { value: "user.nin_decision", label: "NIN decisions" },
  { value: "org.approve", label: "Approvals" },
  { value: "org.suspend", label: "Suspensions" },
  { value: "org.create", label: "Organisations added" },
  { value: "user.view", label: "Patient lookups" },
  { value: "admin.sign_in_failed", label: "Failed sign-ins" },
];

function AdminActions() {
  const [action, setAction] = useState("");
  const [extra, setExtra] = useState<{ key: string; rows: AdminActionView[]; cursor: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPage = useCallback(
    (cursor?: string) =>
      api<Page<AdminActionView>>("/admin/audit/admin-actions", { query: { action: action || undefined, limit: 30, cursor } }),
    [action],
  );
  const fetchFirst = useCallback(() => fetchPage(), [fetchPage]);
  const list = useApi(fetchFirst);

  const more = extra?.key === action ? extra : null;
  const rows = [...(list.data?.data ?? []), ...(more?.rows ?? [])];
  const nextCursor = more ? more.cursor : list.data?.nextCursor ?? null;

  const loadMore = async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await fetchPage(nextCursor);
      setExtra({ key: action, rows: [...(more?.rows ?? []), ...page.data], cursor: page.nextCursor });
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Every action Karevo staff take, who took it, and the reason they gave.
      </p>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => setAction(f.value)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
              action === f.value
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <Card className="rounded-2xl">
        <CardContent className="py-2">
          {list.error ? (
            <p className="py-4 text-sm text-destructive">{list.error.display}</p>
          ) : list.loading && !list.data ? (
            <LoadingSpinner />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<HugeiconsIcon icon={ShieldCheckIcon} size={20} />}
              title="Nothing logged yet"
              message="Admin actions appear here as soon as they happen."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2.5 pr-3 font-medium">When</th>
                    <th className="py-2.5 pr-3 font-medium">Action</th>
                    <th className="py-2.5 pr-3 font-medium">By</th>
                    <th className="py-2.5 pr-3 font-medium">Reason</th>
                    <th className="py-2.5 font-medium">Target</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((a) => (
                    <tr key={a.id} className="border-b border-border align-top last:border-b-0">
                      <td className="whitespace-nowrap py-2.5 pr-3 text-muted-foreground">{fmtDate(a.occurredAt, true)}</td>
                      <td className="py-2.5 pr-3">
                        <Badge label={actionLabel(a.action)} variant={actionStatus(a.action)} />
                      </td>
                      <td className="py-2.5 pr-3 text-foreground">
                        {a.admin.name}
                        <span className="block text-xs text-muted-foreground">{ADMIN_ROLE_LABELS[a.admin.role]}</span>
                      </td>
                      <td className="py-2.5 pr-3 text-foreground">
                        {reasonLabel(a.reasonCode)}
                        {a.note && <span className="block text-xs text-muted-foreground">{a.note}</span>}
                      </td>
                      <td className="py-2.5 font-mono text-xs text-muted-foreground">
                        {a.targetType} · {a.targetId.slice(0, 8)}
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

const SECTIONS = [
  { value: "security", label: "Security log" },
  { value: "admin", label: "Admin actions" },
] as const;

function ComplianceContent() {
  const [section, setSection] = useState<(typeof SECTIONS)[number]["value"]>("security");
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Compliance & Security</h1>
        <p className="text-sm text-muted-foreground">
          {section === "security"
            ? "Every sign-in, sign-out, failed attempt and blocked request, for patients, organisations and admins."
            : "The admin audit log."}{" "}
          Neither log can be edited or deleted.
        </p>
      </div>
      <div role="tablist" aria-label="Log" className="inline-flex rounded-full bg-muted p-1">
        {SECTIONS.map((s) => (
          <button
            key={s.value}
            role="tab"
            aria-selected={section === s.value}
            onClick={() => setSection(s.value)}
            className={cn(
              "rounded-full px-4 py-1.5 text-sm font-medium transition-colors",
              section === s.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
      {section === "security" ? <SecurityLog /> : <AdminActions />}
    </div>
  );
}

export default function CompliancePage() {
  return (
    <ProtectedRoute module="compliance_security">
      <ComplianceContent />
    </ProtectedRoute>
  );
}
