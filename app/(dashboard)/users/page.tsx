"use client";

import { useCallback, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  CheckmarkCircle01Icon,
  Clock01Icon,
  File01Icon,
  Search01Icon,
  ShieldCheckIcon,
  UserMultiple02Icon,
} from "@hugeicons/core-free-icons";
import { EmptyState } from "@/components/common/EmptyState";
import { Button } from "@/components/common/Button";
import { Badge, type BadgeVariant } from "@/components/common/Badge";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Modal } from "@/components/common/Modal";
import { ProtectedRoute } from "@/components/dashboards/shared/ProtectedRoute";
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
import { api, errorText, fmtDate, type AdminUserView, type NinStatus, type Page } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { cn } from "@/lib/utils";

const NIN_BADGE: Record<NinStatus, { label: string; variant: BadgeVariant }> = {
  pending: { label: "NIN pending", variant: "pending" },
  verified: { label: "NIN verified", variant: "approved" },
  failed: { label: "NIN failed", variant: "declined" },
  not_provided: { label: "No NIN yet", variant: "neutral" },
};

const FILTERS: { value: NinStatus | "all"; label: string }[] = [
  { value: "pending", label: "Awaiting verification" },
  { value: "failed", label: "Failed" },
  { value: "verified", label: "Verified" },
  { value: "not_provided", label: "No NIN yet" },
  { value: "all", label: "All patients" },
];

const KAREVO_ID = /^KV-\d{4}-\d{4}-\d{4}$/i;

function UsersContent() {
  const [filter, setFilter] = useState<NinStatus | "all">("pending");
  const [extra, setExtra] = useState<{ key: string; rows: AdminUserView[]; cursor: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selected, setSelected] = useState<AdminUserView | null>(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [searchError, setSearchError] = useState("");
  const [searching, setSearching] = useState(false);

  const [decision, setDecision] = useState<"verified" | "failed" | null>(null);
  const [reason, setReason] = useState<ReasonValue>(EMPTY_REASON);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchList = useCallback(
    () => api<Page<AdminUserView>>("/admin/users", { query: { ninStatus: filter === "all" ? undefined : filter, limit: 25 } }),
    [filter],
  );
  const list = useApi(fetchList);

  // Rows from "Load more" belong to the current filter only.
  const more = extra?.key === filter ? extra : null;
  const rows = [...(list.data?.data ?? []), ...(more?.rows ?? [])];
  const nextCursor = more ? more.cursor : list.data?.nextCursor ?? null;

  const loadMore = async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await api<Page<AdminUserView>>("/admin/users", {
        query: { ninStatus: filter === "all" ? undefined : filter, limit: 25, cursor: nextCursor },
      });
      setExtra({ key: filter, rows: [...(more?.rows ?? []), ...page.data], cursor: page.nextCursor });
    } catch (e) {
      setSearchError(errorText(e));
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSearch = async () => {
    const id = searchTerm.trim().toUpperCase();
    if (!KAREVO_ID.test(id)) {
      setSearchError("Enter a Karevo ID like KV-1234-5678-9012.");
      return;
    }
    setSearchError("");
    setSearching(true);
    try {
      setSelected(await api<AdminUserView>(`/admin/users/${encodeURIComponent(id)}`));
    } catch (e) {
      setSearchError(errorText(e));
    } finally {
      setSearching(false);
    }
  };

  const openDecision = (d: "verified" | "failed") => {
    setDecision(d);
    setReason({ reasonCode: d === "verified" ? "identity_confirmed" : "identity_mismatch", note: "" });
    setFormError("");
  };

  const submitDecision = async () => {
    if (!selected || !decision) return;
    const err = reasonError(reason);
    if (err) {
      setFormError(err);
      return;
    }
    setSaving(true);
    try {
      const updated = await api<AdminUserView>(`/admin/users/${selected.id}/nin`, {
        method: "POST",
        body: { decision, ...reasonBody(reason) },
      });
      setSelected(updated);
      setDecision(null);
      setExtra(null);
      list.reload();
    } catch (e) {
      setFormError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold text-foreground">Users</h1>
        <p className="text-sm text-muted-foreground">
          Verify new patients&apos; NINs, and look up a patient by Karevo ID. Every lookup and decision is audit-logged.
        </p>
      </div>

      <Card className="rounded-2xl">
        <CardContent className="space-y-3 py-4 sm:py-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Label htmlFor="patient-search">Find a patient by Karevo ID</Label>
              <div className="relative">
                <HugeiconsIcon
                  icon={Search01Icon}
                  size={15}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  id="patient-search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                  placeholder="KV-1234-5678-9012"
                  className="pl-8"
                />
              </div>
            </div>
            <Button disabled={!searchTerm.trim()} loading={searching} onClick={handleSearch} className="w-full sm:w-auto">
              Search
            </Button>
          </div>
          {searchError && <p className="text-xs text-destructive">{searchError}</p>}
        </CardContent>
      </Card>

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

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <Card className="rounded-2xl">
          <CardContent className="space-y-3 py-4">
            {list.error ? (
              <p className="text-sm text-destructive">{list.error.display}</p>
            ) : list.loading && !list.data ? (
              <LoadingSpinner />
            ) : rows.length === 0 ? (
              <EmptyState
                icon={<HugeiconsIcon icon={UserMultiple02Icon} size={20} />}
                title={filter === "pending" ? "No one is waiting" : "No patients here"}
                message={
                  filter === "pending"
                    ? "New sign-ups appear here until their NIN is verified."
                    : "Patients with this status will appear here."
                }
              />
            ) : (
              <>
                {rows.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setSelected(p)}
                    className={cn(
                      "flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors hover:bg-muted",
                      selected?.id === p.id ? "border-primary bg-primary/5" : "border-border bg-background",
                    )}
                  >
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <HugeiconsIcon icon={UserMultiple02Icon} size={18} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="truncate font-medium text-foreground">{p.name}</p>
                        <Badge label={NIN_BADGE[p.ninStatus].label} variant={NIN_BADGE[p.ninStatus].variant} />
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {p.karevoId} · {p.ninMasked ? `NIN ${p.ninMasked}` : "No NIN"}
                      </p>
                      <p className="text-[11px] text-muted-foreground">Joined {fmtDate(p.createdAt, true)}</p>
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

        {selected ? (
          <Card className="rounded-2xl">
            <CardContent className="space-y-5 py-4 sm:py-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <HugeiconsIcon icon={UserMultiple02Icon} size={18} />
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Patient</p>
                    <h2 className="text-lg font-semibold text-foreground">{selected.name}</h2>
                  </div>
                </div>
                <Badge label={NIN_BADGE[selected.ninStatus].label} variant={NIN_BADGE[selected.ninStatus].variant} />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  ["Karevo ID", selected.karevoId],
                  ["NIN", selected.ninMasked ?? "Not added yet"],
                  ["Email", selected.emailMasked],
                  ["Two-factor", selected.twoFactorEnabled ? "On" : "Off"],
                  ["Joined", fmtDate(selected.createdAt, true)],
                  ["Account", selected.deactivatedAt ? `Deactivated ${fmtDate(selected.deactivatedAt)}` : "Active"],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-border bg-muted/40 p-3">
                    <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
                    <p className="mt-1 break-all text-sm font-medium text-foreground">{value}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-border bg-card p-3">
                <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
                  <HugeiconsIcon icon={File01Icon} size={14} />
                  Activity
                </div>
                <p className="text-sm text-foreground">
                  {selected.counts.records} record(s) · {selected.counts.pendingConsents} pending request(s) ·{" "}
                  {selected.counts.activeConsents} active consent(s)
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-3">
                <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
                  <HugeiconsIcon icon={ShieldCheckIcon} size={14} />
                  NIN verification
                </div>
                <p className="mb-3 text-sm text-muted-foreground">
                  {selected.ninStatus === "not_provided"
                    ? "This patient signed up without a NIN. There's nothing to verify until identity checks (KYC) are added."
                    : selected.ninStatus === "pending"
                    ? "Confirm this NIN belongs to the patient (for example against their ID document) before verifying."
                    : selected.ninStatus === "verified"
                      ? "This NIN has been verified. Mark it failed only if you find it doesn't belong to the patient."
                      : "Verification failed. Verify it only after the patient has shown valid proof."}
                </p>
                {selected.ninStatus !== "not_provided" && (
                <div className="flex flex-wrap justify-end gap-2">
                  {selected.ninStatus !== "failed" && (
                    <Button variant="outline" onClick={() => openDecision("failed")}>
                      Mark as failed
                    </Button>
                  )}
                  {selected.ninStatus !== "verified" && (
                    <Button onClick={() => openDecision("verified")}>
                      <HugeiconsIcon icon={CheckmarkCircle01Icon} size={16} />
                      Verify NIN
                    </Button>
                  )}
                </div>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <HugeiconsIcon icon={Clock01Icon} size={14} />
                Record contents and full NINs are never shown here.
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card className="rounded-2xl">
            <CardContent>
              <EmptyState
                icon={<HugeiconsIcon icon={ShieldCheckIcon} size={20} />}
                title="Select a patient"
                message="Pick someone from the list, or search by Karevo ID, to see their account and verify their NIN."
              />
            </CardContent>
          </Card>
        )}
      </div>

      <Modal
        open={!!decision}
        onClose={() => setDecision(null)}
        title={decision === "verified" ? `Verify NIN: ${selected?.name ?? ""}` : `Mark NIN failed: ${selected?.name ?? ""}`}
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {decision === "verified"
              ? "The patient will be able to check in at clinics with their visit QR."
              : "The patient won't be able to check in with a visit QR until their NIN is verified."}
          </p>
          <ReasonFields
            value={reason}
            onChange={setReason}
            options={
              decision === "verified"
                ? ["identity_confirmed", "documents_verified", "support_request"]
                : ["identity_mismatch", "documents_invalid", "duplicate_account", "fraud_suspected"]
            }
          />
          {formError && <p className="text-xs text-destructive">{formError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDecision(null)}>
              Cancel
            </Button>
            <Button loading={saving} onClick={submitDecision}>
              {decision === "verified" ? "Verify NIN" : "Mark as failed"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default function UsersPage() {
  return (
    <ProtectedRoute module="users">
      <UsersContent />
    </ProtectedRoute>
  );
}
