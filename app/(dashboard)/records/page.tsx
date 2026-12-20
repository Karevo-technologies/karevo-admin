"use client";

import { useCallback, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { File01Icon, Search01Icon, Task01Icon } from "@hugeicons/core-free-icons";
import { EmptyState } from "@/components/common/EmptyState";
import { Button } from "@/components/common/Button";
import { Badge, type BadgeVariant } from "@/components/common/Badge";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { ProtectedRoute } from "@/components/dashboards/shared/ProtectedRoute";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  api,
  CATEGORY_LABEL,
  fmtDate,
  type AdminConsentView,
  type ConsentStatus,
  type Page,
  type RecordAccessView,
} from "@/lib/api";
import { reasonLabel } from "@/lib/adminActions";
import { useApi } from "@/lib/useApi";
import { cn } from "@/lib/utils";

const KAREVO_ID = /^KV-\d{4}-\d{4}-\d{4}$/i;

const VIA_BADGE: Record<string, { label: string; variant: BadgeVariant }> = {
  consent: { label: "Consent", variant: "approved" },
  visit: { label: "Visit QR", variant: "viewed" },
  admin: { label: "Karevo admin", variant: "pending" },
};

const CONSENT_BADGE: Record<ConsentStatus, { label: string; variant: BadgeVariant }> = {
  pending: { label: "Pending", variant: "pending" },
  active: { label: "Active", variant: "approved" },
  declined: { label: "Declined", variant: "declined" },
  revoked: { label: "Revoked", variant: "declined" },
  expired: { label: "Expired", variant: "neutral" },
};

/** Cursor-paged list that keeps "Load more" rows tied to the query that produced them. */
function usePagedList<T>(key: string, fetchPage: (cursor?: string) => Promise<Page<T>>) {
  const fetchFirst = useCallback(() => fetchPage(), [fetchPage]);
  const first = useApi(fetchFirst);
  const [extra, setExtra] = useState<{ key: string; rows: T[]; cursor: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const more = extra?.key === key ? extra : null;
  const rows = [...(first.data?.data ?? []), ...(more?.rows ?? [])];
  const nextCursor = more ? more.cursor : first.data?.nextCursor ?? null;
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
  return { ...first, rows, nextCursor, loadMore, loadingMore };
}

function KarevoIdFilter({ onApply }: { onApply: (id: string) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const apply = () => {
    const id = value.trim().toUpperCase();
    if (id && !KAREVO_ID.test(id)) {
      setError("Enter a Karevo ID like KV-1234-5678-9012.");
      return;
    }
    setError("");
    onApply(id);
  };
  return (
    <div className="space-y-1">
      <div className="relative sm:w-64">
        <HugeiconsIcon
          icon={Search01Icon}
          size={15}
          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && apply()}
          onBlur={apply}
          placeholder="Filter by Karevo ID"
          className="pl-8"
        />
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function AccessLog() {
  const [karevoId, setKarevoId] = useState("");
  const [via, setVia] = useState<string>("");
  const fetchPage = useCallback(
    (cursor?: string) =>
      api<Page<RecordAccessView>>("/admin/audit/record-access", {
        query: { karevoId: karevoId || undefined, via: via || undefined, limit: 30, cursor },
      }),
    [karevoId, via],
  );
  const list = usePagedList(`${karevoId}|${via}`, fetchPage);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {[
            ["", "All access"],
            ["visit", "Visit QR"],
            ["consent", "Consent"],
            ["admin", "Karevo admin"],
          ].map(([v, label]) => (
            <button
              key={v}
              onClick={() => setVia(v)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                via === v
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <KarevoIdFilter onApply={setKarevoId} />
      </div>

      <Card className="rounded-2xl">
        <CardContent className="py-2">
          {list.error ? (
            <p className="py-4 text-sm text-destructive">{list.error.display}</p>
          ) : list.loading && !list.data ? (
            <LoadingSpinner />
          ) : list.rows.length === 0 ? (
            <EmptyState
              icon={<HugeiconsIcon icon={File01Icon} size={20} />}
              title="No record access yet"
              message="Every time a clinic or admin opens a patient's record, it's logged here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2.5 pr-3 font-medium">When</th>
                    <th className="py-2.5 pr-3 font-medium">Patient</th>
                    <th className="py-2.5 pr-3 font-medium">Record</th>
                    <th className="py-2.5 pr-3 font-medium">Opened by</th>
                    <th className="py-2.5 font-medium">Access</th>
                  </tr>
                </thead>
                <tbody>
                  {list.rows.map((r) => {
                    const v = VIA_BADGE[r.via] ?? { label: r.via, variant: "neutral" as const };
                    return (
                      <tr key={r.id} className="border-b border-border last:border-b-0">
                        <td className="whitespace-nowrap py-2.5 pr-3 text-muted-foreground">{fmtDate(r.accessedAt, true)}</td>
                        <td className="py-2.5 pr-3 font-medium text-foreground">{r.patient.karevoId}</td>
                        <td className="py-2.5 pr-3 text-foreground">{r.record.type}</td>
                        <td className="py-2.5 pr-3 text-foreground">
                          {r.admin ? (
                            <>
                              {r.admin.name}
                              <span className="block text-xs text-muted-foreground">Karevo · {reasonLabel(r.reasonCode)}</span>
                            </>
                          ) : (
                            <>
                              {r.member?.name ?? "—"}
                              <span className="block text-xs text-muted-foreground">{r.org?.name}</span>
                            </>
                          )}
                        </td>
                        <td className="py-2.5">
                          <Badge label={v.label} variant={v.variant} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
      {list.nextCursor && (
        <Button variant="outline" loading={list.loadingMore} onClick={list.loadMore} className="w-full">
          Load more
        </Button>
      )}
    </div>
  );
}

function ConsentList() {
  const [karevoId, setKarevoId] = useState("");
  const [status, setStatus] = useState<ConsentStatus | "">("");
  const fetchPage = useCallback(
    (cursor?: string) =>
      api<Page<AdminConsentView>>("/admin/consents", {
        query: { karevoId: karevoId || undefined, status: status || undefined, limit: 30, cursor },
      }),
    [karevoId, status],
  );
  const list = usePagedList(`${karevoId}|${status}`, fetchPage);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(["", "pending", "active", "declined", "revoked", "expired"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setStatus(s)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                status === s
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {s ? CONSENT_BADGE[s].label : "All"}
            </button>
          ))}
        </div>
        <KarevoIdFilter onApply={setKarevoId} />
      </div>

      {list.error ? (
        <p className="text-sm text-destructive">{list.error.display}</p>
      ) : list.loading && !list.data ? (
        <LoadingSpinner />
      ) : list.rows.length === 0 ? (
        <Card className="rounded-2xl">
          <CardContent>
            <EmptyState
              icon={<HugeiconsIcon icon={Task01Icon} size={20} />}
              title="No consent requests"
              message="Requests organisations send to patients appear here."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {list.rows.map((c) => (
            <Card key={c.id} className="rounded-2xl">
              <CardContent className="space-y-2 py-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-foreground">{c.org.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Patient {c.patient.karevoId} · requested {fmtDate(c.requestedAt, true)}
                    </p>
                  </div>
                  <Badge label={CONSENT_BADGE[c.status].label} variant={CONSENT_BADGE[c.status].variant} />
                </div>
                <p className="text-sm text-foreground">{c.purpose}</p>
                <div className="flex flex-wrap gap-1.5">
                  {c.scope.map((s) => (
                    <span key={s} className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {CATEGORY_LABEL[s] ?? s}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  {c.resolvedAt && <>Resolved {fmtDate(c.resolvedAt, true)} · </>}
                  {c.expiresAt && <>Expires {fmtDate(c.expiresAt)}</>}
                  {c.note && <> · Patient&apos;s note: “{c.note}”</>}
                </p>
              </CardContent>
            </Card>
          ))}
          {list.nextCursor && (
            <Button variant="outline" loading={list.loadingMore} onClick={list.loadMore} className="w-full">
              Load more
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function RecordsContent() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Records & Consent</h1>
        <p className="text-sm text-muted-foreground">
          Who opened which patient record, and on what basis, plus every consent request across organisations. Record
          contents are never shown here.
        </p>
      </div>

      <Tabs defaultValue="audit-log">
        <TabsList>
          <TabsTrigger value="audit-log">Record access log</TabsTrigger>
          <TabsTrigger value="consent">Consent requests</TabsTrigger>
        </TabsList>
        <TabsContent value="audit-log" className="mt-4">
          <AccessLog />
        </TabsContent>
        <TabsContent value="consent" className="mt-4">
          <ConsentList />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function RecordsPage() {
  return (
    <ProtectedRoute module="records_consent">
      <RecordsContent />
    </ProtectedRoute>
  );
}
