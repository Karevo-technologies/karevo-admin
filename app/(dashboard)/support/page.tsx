"use client";

import { useCallback, useMemo, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Search01Icon, File01Icon, Megaphone01Icon, Add01Icon, News01Icon } from "@hugeicons/core-free-icons";
import { ProtectedRoute } from "@/components/dashboards/shared/ProtectedRoute";
import { Badge, type BadgeVariant } from "@/components/common/Badge";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Modal } from "@/components/common/Modal";
import { Button } from "@/components/common/Button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/AuthContext";
import {
  api,
  errorText,
  fmtDate,
  type AdminAcceptance,
  type AdminBroadcast,
  type AdminFeatureFlag,
  type AdminFeedPost,
  type AdminLegalOverview,
  type AdminLegalVersion,
  type AdminTicket,
  type AdminTicketSummary,
  type BroadcastAudience,
  type LegalAudience,
  type LegalDocument,
  type TicketStatus,
} from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { cn } from "@/lib/utils";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const STATUS: Record<TicketStatus, { label: string; variant: BadgeVariant }> = {
  open: { label: "Needs a reply", variant: "pending" },
  waiting: { label: "Waiting on them", variant: "viewed" },
  resolved: { label: "Resolved", variant: "approved" },
  closed: { label: "Closed", variant: "neutral" },
};

const STATUS_HELP: Record<TicketStatus, string> = {
  open: "Karevo needs to reply.",
  waiting: "We replied; waiting for them. Their next message moves it back to Needs a reply.",
  resolved: "Sorted. They can still reply, which reopens it.",
  closed: "No more replies. They'd open a new request.",
};

type TicketFilter = "active" | TicketStatus | "all";
const TICKET_FILTERS: { value: TicketFilter; label: string }[] = [
  { value: "active", label: "Needs a reply or waiting" },
  { value: "open", label: "Needs a reply" },
  { value: "waiting", label: "Waiting on them" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
  { value: "all", label: "All" },
];

const AUDIENCE: Record<BroadcastAudience, string> = { patients: "Patients", orgs: "Organisations", everyone: "Everyone" };
const LEGAL_DOC: Record<LegalDocument, string> = { terms: "Terms of Service", privacy: "Privacy Policy" };
const LEGAL_AUDIENCE: Record<LegalAudience, string> = { patients: "Patients", orgs: "Organisations" };
const DAYS = [1, 3, 7, 14, 30];

function requesterLine(t: AdminTicketSummary): string {
  const r = t.requester;
  return r.kind === "patient" ? `${r.name} · Patient` : `${r.name} · ${r.orgName ?? "Organisation"}`;
}

/* ---------------------------------------------------------------- requests */

function TicketModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const fetchTicket = useCallback(() => api<AdminTicket>(`/admin/support/tickets/${id}`), [id]);
  const ticket = useApi(fetchTicket);
  const [shown, setShown] = useState<AdminTicket | null>(null);
  const t = shown ?? ticket.data ?? null;

  const [reply, setReply] = useState("");
  const [status, setStatus] = useState<TicketStatus | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<"reply" | "save" | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  const run = async (kind: "reply" | "save", call: () => Promise<AdminTicket>, done: string) => {
    setError("");
    setSaved("");
    setBusy(kind);
    try {
      const next = await call();
      setShown(next);
      setStatus(null);
      setNote(null);
      if (kind === "reply") setReply("");
      setSaved(done);
      onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const sendReply = () =>
    run(
      "reply",
      () => api<AdminTicket>(`/admin/support/tickets/${id}/messages`, { method: "POST", body: { message: reply.trim() } }),
      "Reply sent. They've been emailed that there's a reply, without its text.",
    );

  const save = () =>
    t &&
    run(
      "save",
      () =>
        api<AdminTicket>(`/admin/support/tickets/${id}`, {
          method: "PATCH",
          body: { ...(status && status !== t.status ? { status } : {}), ...(note !== null ? { note } : {}) },
        }),
      "Saved.",
    );

  const currentStatus = status ?? t?.status ?? "open";
  const currentNote = note ?? t?.note ?? "";
  const dirty = !!t && ((status !== null && status !== t.status) || (note !== null && note !== (t.note ?? "")));

  return (
    <Modal open onClose={onClose} title={t ? `#${t.ref} · ${t.subject}` : "Support request"}>
      {!t ? (
        ticket.error ? (
          <p className="text-sm text-destructive">{ticket.error.display}</p>
        ) : (
          <LoadingSpinner />
        )
      ) : (
        <div className="max-h-[72vh] space-y-5 overflow-y-auto pr-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge label={STATUS[t.status].label} variant={STATUS[t.status].variant} />
            <span className="text-xs text-muted-foreground">Opened {fmtDate(t.createdAt, true)}</span>
          </div>

          <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
            <p className="mb-2 text-xs font-semibold text-muted-foreground uppercase">
              {t.requester.kind === "patient" ? "Patient" : "Organisation staff"}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Field label="Name" value={t.requester.name} />
              <Field label="Email" value={t.requester.email} />
              {t.requester.kind === "patient" ? (
                <Field label="Karevo ID" value={t.requester.karevoId ?? "—"} />
              ) : (
                <>
                  <Field label="Organisation" value={t.requester.orgName ?? "—"} />
                  <Field label="Role · organisation status" value={`${t.requester.orgRole ?? "—"} · ${t.requester.orgStatus ?? "—"}`} />
                </>
              )}
            </div>
          </div>

          <ol className="space-y-3" aria-label="Messages">
            {t.messages.map((m) => (
              <li
                key={m.id}
                className={cn(
                  "max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm",
                  m.from === "staff" ? "ml-auto bg-primary/10" : "bg-muted",
                )}
              >
                <p className="mb-1 text-xs font-semibold text-muted-foreground">
                  {m.from === "staff" ? `${m.staffName ?? "Karevo staff"} (Karevo)` : t.requester.name} · {fmtDate(m.createdAt, true)}
                </p>
                <p className="whitespace-pre-wrap break-words text-foreground">{m.body}</p>
              </li>
            ))}
          </ol>

          {t.status === "closed" ? (
            <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
              This request is closed. Change its status below to reply again.
            </p>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="ticket-reply">Reply</Label>
              <Textarea
                id="ticket-reply"
                rows={4}
                maxLength={5000}
                placeholder={`Write to ${t.requester.name}. They read it in Karevo; the email only says there's a reply.`}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
              />
              <div className="flex justify-end">
                <Button onClick={sendReply} loading={busy === "reply"} disabled={!reply.trim() || busy !== null}>
                  Send reply
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-3 border-t border-border pt-4">
            <div className="space-y-1.5">
              <Label htmlFor="ticket-status">Status</Label>
              <select
                id="ticket-status"
                className={cn(selectClass, "sm:w-60")}
                value={currentStatus}
                onChange={(e) => setStatus(e.target.value as TicketStatus)}
              >
                {(Object.keys(STATUS) as TicketStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS[s].label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">{STATUS_HELP[currentStatus]}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ticket-note">Internal note</Label>
              <Textarea
                id="ticket-note"
                rows={2}
                maxLength={5000}
                placeholder="For Karevo staff only. Never shown to them."
                value={currentNote}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            <div className="flex justify-end">
              <Button variant="outline" onClick={save} loading={busy === "save"} disabled={!dirty || busy !== null}>
                Save status and note
              </Button>
            </div>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
          {saved && <p className="text-sm text-emerald-600 dark:text-emerald-400">{saved}</p>}
        </div>
      )}
    </Modal>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="truncate font-medium text-foreground">{value}</p>
    </div>
  );
}

function RequestsTab() {
  const [filter, setFilter] = useState<TicketFilter>("active");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const fetchTickets = useCallback(() => api<AdminTicketSummary[]>(`/admin/support/tickets?status=${filter}`), [filter]);
  const tickets = useApi(fetchTickets);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^#/, "");
    const list = tickets.data ?? [];
    if (!q) return list;
    return list.filter((t) =>
      `${t.ref} ${t.subject} ${t.requester.name} ${t.requester.email} ${t.requester.orgName ?? ""}`.toLowerCase().includes(q),
    );
  }, [tickets.data, search]);

  return (
    <div className="space-y-4">
      <Card className="rounded-2xl">
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ticket-search">Search</Label>
            <div className="relative">
              <HugeiconsIcon
                icon={Search01Icon}
                size={15}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="ticket-search"
                placeholder="Number, subject, name or organisation"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8"
              />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ticket-filter">Show</Label>
            <select
              id="ticket-filter"
              className={cn(selectClass, "sm:w-56")}
              value={filter}
              onChange={(e) => setFilter(e.target.value as TicketFilter)}
            >
              {TICKET_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardContent className="divide-y divide-border">
          {tickets.error ? (
            <p className="text-sm text-destructive">{tickets.error.display}</p>
          ) : tickets.loading && !tickets.data ? (
            <LoadingSpinner />
          ) : shown.length === 0 ? (
            <EmptyState
              icon={<HugeiconsIcon icon={File01Icon} size={20} />}
              title={search ? "No matching requests" : "No requests here"}
              message={
                search
                  ? "Try a different search or filter."
                  : "Requests from patients and organisations appear here. The oldest unanswered comes first."
              }
            />
          ) : (
            shown.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setOpenId(t.id)}
                className="flex w-full flex-wrap items-center justify-between gap-3 py-3.5 text-left first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    <span className="text-muted-foreground">#{t.ref}</span> {t.subject}
                  </p>
                  <p className="text-[13px] text-muted-foreground">
                    {requesterLine(t)} · last message {fmtDate(t.lastMessageAt, true)}
                  </p>
                </div>
                <Badge label={STATUS[t.status].label} variant={STATUS[t.status].variant} />
              </button>
            ))
          )}
        </CardContent>
      </Card>

      {openId && <TicketModal id={openId} onClose={() => setOpenId(null)} onChanged={tickets.reload} />}
    </div>
  );
}

/* ---------------------------------------------------------------- announcements */

function NewBroadcastModal({ onClose, onDone }: { onClose: () => void; onDone: (list: AdminBroadcast[]) => void }) {
  const [form, setForm] = useState({ title: "", body: "", audience: "everyone" as BroadcastAudience, days: 7 });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setError("");
    setSaving(true);
    try {
      onDone(await api<AdminBroadcast[]>("/admin/broadcasts", { method: "POST", body: { ...form, title: form.title.trim(), body: form.body.trim() } }));
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="New announcement">
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="bc-title">Title</Label>
          <Input id="bc-title" maxLength={80} value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bc-body">Message</Label>
          <Textarea
            id="bc-body"
            rows={3}
            maxLength={500}
            value={form.body}
            onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
          />
          <p className="text-xs text-muted-foreground">Plain text, up to 500 characters. Don&apos;t include health details.</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="bc-audience">Show to</Label>
            <select
              id="bc-audience"
              className={selectClass}
              value={form.audience}
              onChange={(e) => setForm((f) => ({ ...f, audience: e.target.value as BroadcastAudience }))}
            >
              {(Object.keys(AUDIENCE) as BroadcastAudience[]).map((a) => (
                <option key={a} value={a}>
                  {a === "everyone" ? "Everyone (patients and organisations)" : AUDIENCE[a]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bc-days">Show for</Label>
            <select
              id="bc-days"
              className={selectClass}
              value={form.days}
              onChange={(e) => setForm((f) => ({ ...f, days: Number(e.target.value) }))}
            >
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {d === 1 ? "1 day" : `${d} days`}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          It shows as a banner in the app straight away, until it ends or you end it. Each person can dismiss it.
        </p>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={saving} disabled={form.title.trim().length < 3 || form.body.trim().length < 3}>
            Publish announcement
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function BroadcastsTab({ canEdit }: { canEdit: boolean }) {
  const fetchList = useCallback(() => api<AdminBroadcast[]>("/admin/broadcasts"), []);
  const list = useApi(fetchList);
  const [shown, setShown] = useState<AdminBroadcast[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [ending, setEnding] = useState<AdminBroadcast | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const items = shown ?? list.data ?? [];

  const end = async () => {
    if (!ending) return;
    setBusy(true);
    setError("");
    try {
      setShown(await api<AdminBroadcast[]>(`/admin/broadcasts/${ending.id}/end`, { method: "POST" }));
      setEnding(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Banners in the patient app and the organisation dashboard.</p>
        {canEdit && (
          <Button onClick={() => setCreating(true)}>
            <HugeiconsIcon icon={Megaphone01Icon} size={15} />
            New announcement
          </Button>
        )}
      </div>
      <Card className="rounded-2xl">
        <CardContent className="divide-y divide-border">
          {list.error ? (
            <p className="text-sm text-destructive">{list.error.display}</p>
          ) : list.loading && !list.data ? (
            <LoadingSpinner />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<HugeiconsIcon icon={Megaphone01Icon} size={20} />}
              title="No announcements yet"
              message="Announcements you publish appear here."
            />
          ) : (
            items.map((b) => (
              <div key={b.id} className="flex flex-col gap-1.5 py-3.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-foreground">{b.title}</p>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {AUDIENCE[b.audience]}
                    </span>
                    {b.active ? <Badge label="Showing" variant="approved" /> : <Badge label="Ended" variant="neutral" />}
                  </div>
                  {canEdit && b.active && (
                    <Button size="sm" variant="outline" onClick={() => setEnding(b)}>
                      End now
                    </Button>
                  )}
                </div>
                <p className="whitespace-pre-wrap text-[13px] text-muted-foreground">{b.body}</p>
                <p className="text-xs text-muted-foreground/70">
                  Published {fmtDate(b.createdAt, true)} by {b.createdByName} ·{" "}
                  {b.endedAt
                    ? `ended ${fmtDate(b.endedAt, true)}`
                    : b.active
                      ? `shows until ${fmtDate(b.expiresAt, true)}`
                      : `ran until ${fmtDate(b.expiresAt, true)}`}
                </p>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {creating && <NewBroadcastModal onClose={() => setCreating(false)} onDone={setShown} />}
      {ending && (
        <Modal open onClose={() => setEnding(null)} title="End this announcement?">
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              &ldquo;{ending.title}&rdquo; stops showing in the app straight away. You can&apos;t restart it; publish a new one instead.
            </p>
            {error && <p className="text-xs text-destructive">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEnding(null)}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={end} loading={busy}>
                End now
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- feed */

function FeedPostModal({
  post,
  onClose,
  onDone,
}: {
  /** Null writes a new post. */
  post: AdminFeedPost | null;
  onClose: () => void;
  onDone: (list: AdminFeedPost[]) => void;
}) {
  const [form, setForm] = useState({ title: post?.title ?? "", body: post?.body ?? "", linkUrl: post?.linkUrl ?? "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<"draft" | "publish" | "save" | null>(null);
  const link = form.linkUrl.trim();
  const linkOk = link === "" || /^https:\/\/\S+$/i.test(link);
  const ready = form.title.trim().length >= 3 && form.body.trim().length >= 3 && linkOk && saving === null;

  const submit = async (mode: "draft" | "publish" | "save") => {
    setError("");
    setSaving(mode);
    const fields = { title: form.title.trim(), body: form.body.trim(), linkUrl: link || null };
    try {
      onDone(
        post
          ? await api<AdminFeedPost[]>(`/admin/feed-posts/${post.id}`, { method: "PUT", body: fields })
          : await api<AdminFeedPost[]>("/admin/feed-posts", { method: "POST", body: { ...fields, publish: mode === "publish" } }),
      );
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(null);
    }
  };

  return (
    <Modal open onClose={onClose} title={post ? "Edit post" : "New Feed post"}>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="fp-title">Title</Label>
          <Input id="fp-title" maxLength={120} value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fp-body">Post</Label>
          <Textarea
            id="fp-body"
            rows={7}
            maxLength={3000}
            value={form.body}
            onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
          />
          <p className="text-xs text-muted-foreground">
            Plain text, up to 3,000 characters. Line breaks are kept. Don&apos;t include anyone&apos;s health details.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="fp-link">Link (optional)</Label>
          <Input
            id="fp-link"
            type="url"
            inputMode="url"
            maxLength={500}
            aria-invalid={!linkOk}
            value={form.linkUrl}
            onChange={(e) => setForm((f) => ({ ...f, linkUrl: e.target.value }))}
          />
          <p className={cn("text-xs", linkOk ? "text-muted-foreground" : "text-destructive")}>
            {linkOk
              ? "Shown under the post as “Learn more”. Use a full address starting with https://."
              : "Use a full address starting with https://."}
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          {post?.publishedAt
            ? "This post is published: your changes show in the app straight away."
            : post
              ? "This is a draft: it only shows here until you publish it."
              : "Publish shows it in every patient's Feed straight away. A draft only shows here until you publish it."}
        </p>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {post ? (
            <Button onClick={() => submit("save")} loading={saving === "save"} disabled={!ready}>
              Save changes
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => submit("draft")} loading={saving === "draft"} disabled={!ready}>
                Save draft
              </Button>
              <Button onClick={() => submit("publish")} loading={saving === "publish"} disabled={!ready}>
                Publish
              </Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

function FeedTab({ canEdit }: { canEdit: boolean }) {
  const fetchList = useCallback(() => api<AdminFeedPost[]>("/admin/feed-posts"), []);
  const list = useApi(fetchList);
  const [shown, setShown] = useState<AdminFeedPost[] | null>(null);
  const [editing, setEditing] = useState<AdminFeedPost | "new" | null>(null);
  const [deleting, setDeleting] = useState<AdminFeedPost | null>(null);
  /** "<post id>:<action>" while a request runs. */
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const items = shown ?? list.data ?? [];

  const act = async (post: AdminFeedPost, action: "publish" | "unpublish" | "delete") => {
    setBusy(`${post.id}:${action}`);
    setError("");
    try {
      setShown(
        await api<AdminFeedPost[]>(action === "delete" ? `/admin/feed-posts/${post.id}` : `/admin/feed-posts/${post.id}/${action}`, {
          method: action === "delete" ? "DELETE" : "POST",
        }),
      );
      if (action === "delete") setDeleting(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">
          Posts from the Karevo team in the patient app&apos;s Feed, shown with the health news. Health news itself is turned on or off
          under Feature switches.
        </p>
        {canEdit && (
          <Button onClick={() => setEditing("new")}>
            <HugeiconsIcon icon={News01Icon} size={15} />
            New post
          </Button>
        )}
      </div>
      {error && !deleting && <p className="text-sm text-destructive">{error}</p>}
      <Card className="rounded-2xl">
        <CardContent className="divide-y divide-border">
          {list.error ? (
            <p className="text-sm text-destructive">{list.error.display}</p>
          ) : list.loading && !list.data ? (
            <LoadingSpinner />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<HugeiconsIcon icon={News01Icon} size={20} />}
              title="No posts yet"
              message={canEdit ? "Posts you write appear here. Publish one to show it in the patient app." : "Posts the team writes appear here."}
            />
          ) : (
            items.map((p) => (
              <div key={p.id} className="flex flex-col gap-1.5 py-3.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{p.title}</p>
                    {p.publishedAt ? <Badge label="Published" variant="approved" /> : <Badge label="Draft" variant="pending" />}
                  </div>
                  {canEdit && (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setEditing(p)}>
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy !== null}
                        loading={busy === `${p.id}:publish` || busy === `${p.id}:unpublish`}
                        onClick={() => act(p, p.publishedAt ? "unpublish" : "publish")}
                      >
                        {p.publishedAt ? "Unpublish" : "Publish"}
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busy !== null}
                        onClick={() => {
                          setError("");
                          setDeleting(p);
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  )}
                </div>
                <p className="line-clamp-4 whitespace-pre-wrap text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{p.body}</p>
                {p.linkUrl && (
                  <a
                    href={p.linkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block w-fit max-w-full truncate text-xs font-medium text-primary hover:underline"
                  >
                    {p.linkUrl}
                  </a>
                )}
                <p className="text-xs text-muted-foreground/70">
                  {p.publishedAt ? `Published ${fmtDate(p.publishedAt, true)}` : `Draft saved ${fmtDate(p.updatedAt, true)}`} · written by{" "}
                  {p.createdByName}
                </p>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {editing && <FeedPostModal post={editing === "new" ? null : editing} onClose={() => setEditing(null)} onDone={setShown} />}
      {deleting && (
        <Modal open onClose={() => setDeleting(null)} title="Delete this post?">
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              &ldquo;{deleting.title}&rdquo; is deleted for good{deleting.publishedAt ? " and leaves the patient app straight away" : ""}.
              To hide it for a while instead, unpublish it.
            </p>
            {error && <p className="text-xs text-destructive">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleting(null)}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={() => act(deleting, "delete")} loading={busy === `${deleting.id}:delete`}>
                Delete post
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- terms */

function PublishLegalModal({ onClose, onDone }: { onClose: () => void; onDone: (o: AdminLegalOverview) => void }) {
  const [form, setForm] = useState({ document: "terms" as LegalDocument, audience: "patients" as LegalAudience, version: "", summary: "", body: "" });
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  const publish = async () => {
    setError("");
    setSaving(true);
    try {
      onDone(
        await api<AdminLegalOverview>("/admin/legal", {
          method: "POST",
          body: { ...form, version: form.version.trim(), summary: form.summary.trim(), body: form.body.trim() },
        }),
      );
      onClose();
    } catch (e) {
      setError(errorText(e));
      setConfirming(false);
    } finally {
      setSaving(false);
    }
  };

  const ready = form.version.trim() && form.summary.trim().length >= 3 && form.body.trim().length >= 50;
  const who = form.audience === "patients" ? "every patient" : "every organisation staff member";

  return (
    <Modal open onClose={onClose} title="Publish a new version">
      <div className="max-h-[72vh] space-y-4 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="legal-doc">Document</Label>
            <select id="legal-doc" className={selectClass} value={form.document} onChange={(e) => setForm((f) => ({ ...f, document: e.target.value as LegalDocument }))}>
              {(Object.keys(LEGAL_DOC) as LegalDocument[]).map((d) => (
                <option key={d} value={d}>
                  {LEGAL_DOC[d]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="legal-audience">For</Label>
            <select id="legal-audience" className={selectClass} value={form.audience} onChange={(e) => setForm((f) => ({ ...f, audience: e.target.value as LegalAudience }))}>
              {(Object.keys(LEGAL_AUDIENCE) as LegalAudience[]).map((a) => (
                <option key={a} value={a}>
                  {LEGAL_AUDIENCE[a]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="legal-version">Version</Label>
            <Input id="legal-version" placeholder="e.g. 2.0" maxLength={20} value={form.version} onChange={(e) => setForm((f) => ({ ...f, version: e.target.value }))} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="legal-summary">What changed</Label>
          <Textarea id="legal-summary" rows={2} maxLength={500} value={form.summary} onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))} />
          <p className="text-xs text-muted-foreground">Shown above the text when people are asked to accept it.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="legal-body">Full text</Label>
          <Textarea id="legal-body" rows={10} maxLength={100000} value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} />
          <p className="text-xs text-muted-foreground">Plain text. Blank lines separate paragraphs.</p>
        </div>
        {confirming ? (
          <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-400/30 dark:bg-amber-400/10">
            <p className="text-foreground">
              Publishing makes {LEGAL_DOC[form.document]} {form.version.trim()} current straight away. {who[0].toUpperCase() + who.slice(1)} is
              asked to accept it on their next visit. A published version can&apos;t be edited or removed.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirming(false)}>
                Back
              </Button>
              <Button onClick={publish} loading={saving}>
                Publish
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={() => setConfirming(true)} disabled={!ready}>
              Continue
            </Button>
          </div>
        )}
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    </Modal>
  );
}

function LegalTab({ canEdit }: { canEdit: boolean }) {
  const fetchOverview = useCallback(() => api<AdminLegalOverview>("/admin/legal"), []);
  const overview = useApi(fetchOverview);
  const [shown, setShown] = useState<AdminLegalOverview | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [reading, setReading] = useState<AdminLegalVersion | null>(null);
  const [docFilter, setDocFilter] = useState<"" | `${LegalDocument}:${LegalAudience}`>("");
  const fetchAcceptances = useCallback(() => {
    const [document, audience] = docFilter ? docFilter.split(":") : [];
    const q = document ? `?document=${document}&audience=${audience}` : "";
    return api<AdminAcceptance[]>(`/admin/legal/acceptances${q}`);
  }, [docFilter]);
  const acceptances = useApi(fetchAcceptances);
  const data = shown ?? overview.data ?? null;

  const published = (o: AdminLegalOverview) => {
    setShown(o);
    acceptances.reload();
  };

  const current = data?.versions.filter((v) => v.current) ?? [];
  const older = data?.versions.filter((v) => !v.current) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          The newest version is current. Anyone who hasn&apos;t accepted it is asked to in the app.
        </p>
        {canEdit && (
          <Button onClick={() => setPublishing(true)}>
            <HugeiconsIcon icon={Add01Icon} size={15} />
            Publish new version
          </Button>
        )}
      </div>

      <Card className="rounded-2xl">
        <CardContent className="space-y-3">
          <p className="text-xs font-semibold text-muted-foreground uppercase">Current versions</p>
          {overview.error ? (
            <p className="text-sm text-destructive">{overview.error.display}</p>
          ) : !data ? (
            <LoadingSpinner />
          ) : current.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing published yet. Until you publish a version, nobody is asked to accept anything, and new patients agree to the text
              built into the app.
            </p>
          ) : (
            current.map((v) => {
              const total = v.audience === "patients" ? data.totals.patients : data.totals.orgs;
              return (
                <div key={v.id} className="rounded-lg border border-border px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-foreground">
                      {LEGAL_DOC[v.document]} {v.version} · {LEGAL_AUDIENCE[v.audience]}
                    </p>
                    <Button size="sm" variant="ghost" onClick={() => setReading(v)}>
                      Read
                    </Button>
                  </div>
                  <p className="mt-1 text-[13px] text-muted-foreground">{v.summary}</p>
                  <p className="mt-1 text-xs text-muted-foreground/70">
                    Published {fmtDate(v.publishedAt)} by {v.publishedByName} · accepted by {v.acceptedCount} of {total}{" "}
                    {v.audience === "patients" ? "patients" : "active staff"}
                  </p>
                </div>
              );
            })
          )}
          {older.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">Earlier versions ({older.length})</summary>
              <ul className="mt-2 space-y-1">
                {older.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground">
                    <span>
                      {LEGAL_DOC[v.document]} {v.version} · {LEGAL_AUDIENCE[v.audience]} · {fmtDate(v.publishedAt)} · {v.acceptedCount} accepted
                    </span>
                    <Button size="sm" variant="ghost" onClick={() => setReading(v)}>
                      Read
                    </Button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-semibold text-muted-foreground uppercase">Who accepted, newest first</p>
            <select
              aria-label="Document"
              className={cn(selectClass, "sm:w-64")}
              value={docFilter}
              onChange={(e) => setDocFilter(e.target.value as typeof docFilter)}
            >
              <option value="">All documents</option>
              {(["terms", "privacy"] as LegalDocument[]).flatMap((d) =>
                (["patients", "orgs"] as LegalAudience[]).map((a) => (
                  <option key={`${d}:${a}`} value={`${d}:${a}`}>
                    {LEGAL_DOC[d]} · {LEGAL_AUDIENCE[a]}
                  </option>
                )),
              )}
            </select>
          </div>
          {acceptances.error ? (
            <p className="text-sm text-destructive">{acceptances.error.display}</p>
          ) : acceptances.loading && !acceptances.data ? (
            <LoadingSpinner />
          ) : (acceptances.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No acceptances yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {(acceptances.data ?? []).map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div>
                    <p className="text-sm font-semibold text-foreground">{a.accountName}</p>
                    <p className="text-[13px] text-muted-foreground">
                      {a.orgName ? `${a.orgName} · ` : "Patient · "}
                      {LEGAL_DOC[a.document]} {a.version}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">{fmtDate(a.acceptedAt, true)}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {publishing && <PublishLegalModal onClose={() => setPublishing(false)} onDone={published} />}
      {reading && (
        <Modal open onClose={() => setReading(null)} title={`${LEGAL_DOC[reading.document]} ${reading.version} · ${LEGAL_AUDIENCE[reading.audience]}`}>
          <div className="max-h-[70vh] space-y-3 overflow-y-auto pr-1 text-sm">
            <p className="rounded-lg bg-muted p-3 text-muted-foreground">{reading.summary}</p>
            <p className="whitespace-pre-wrap text-foreground">{reading.body}</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- switches */

function FlagsTab({ canEdit }: { canEdit: boolean }) {
  const fetchFlags = useCallback(() => api<AdminFeatureFlag[]>("/admin/flags"), []);
  const flags = useApi(fetchFlags);
  const [shown, setShown] = useState<AdminFeatureFlag[] | null>(null);
  const [changing, setChanging] = useState<AdminFeatureFlag | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const items = shown ?? flags.data ?? [];

  const flip = async () => {
    if (!changing) return;
    setBusy(true);
    setError("");
    try {
      setShown(await api<AdminFeatureFlag[]>(`/admin/flags/${changing.key}`, { method: "PUT", body: { enabled: !changing.enabled } }));
      setChanging(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Switches to pause part of Karevo, for example during an incident. The server enforces them, so they can&apos;t be got round.
        {!canEdit && " Only super admins can change them."}
      </p>
      <Card className="rounded-2xl">
        <CardContent className="divide-y divide-border">
          {flags.error ? (
            <p className="text-sm text-destructive">{flags.error.display}</p>
          ) : flags.loading && !flags.data ? (
            <LoadingSpinner />
          ) : (
            items.map((f) => (
              <div key={f.key} className="flex flex-wrap items-start justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
                <div className="max-w-md">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-foreground">{f.label}</p>
                    {f.enabled ? <Badge label="On" variant="approved" /> : <Badge label="Paused" variant="declined" />}
                  </div>
                  <p className="text-[13px] text-muted-foreground">{f.description}</p>
                  <p className="mt-1.5 text-xs text-muted-foreground/70">
                    {f.updatedAt ? `Changed ${fmtDate(f.updatedAt, true)} by ${f.updatedByName ?? "a removed admin"}` : "Never changed"}
                  </p>
                </div>
                {canEdit && (
                  <Button size="sm" variant={f.enabled ? "outline" : "default"} onClick={() => setChanging(f)}>
                    {f.enabled ? "Pause" : "Turn back on"}
                  </Button>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {changing && (
        <Modal open onClose={() => setChanging(null)} title={changing.enabled ? `Pause ${changing.label.toLowerCase()}?` : `Turn ${changing.label.toLowerCase()} back on?`}>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {changing.enabled
                ? `${changing.description} While paused, people trying it see a message asking them to try again later. It takes effect straight away and is recorded in the audit log.`
                : "It works again straight away. The change is recorded in the audit log."}
            </p>
            {error && <p className="text-xs text-destructive">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setChanging(null)}>
                Cancel
              </Button>
              <Button variant={changing.enabled ? "destructive" : "default"} onClick={flip} loading={busy}>
                {changing.enabled ? "Pause" : "Turn back on"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- page */

function SupportContent() {
  const { user } = useAuth();
  const isSuper = user?.role === "super_admin";
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Support</h1>
        <p className="text-sm text-muted-foreground">
          Requests from patients and organisations, announcements, Feed posts, terms versions and feature switches.
        </p>
      </div>

      <Tabs defaultValue="requests">
        <TabsList className="flex-wrap">
          <TabsTrigger value="requests">Requests</TabsTrigger>
          <TabsTrigger value="announcements">Announcements</TabsTrigger>
          <TabsTrigger value="feed">Feed</TabsTrigger>
          <TabsTrigger value="terms">Terms &amp; Privacy</TabsTrigger>
          <TabsTrigger value="switches">Feature switches</TabsTrigger>
        </TabsList>
        <TabsContent value="requests" className="mt-4">
          <RequestsTab />
        </TabsContent>
        <TabsContent value="announcements" className="mt-4">
          <BroadcastsTab canEdit={isSuper} />
        </TabsContent>
        <TabsContent value="feed" className="mt-4">
          <FeedTab canEdit={isSuper} />
        </TabsContent>
        <TabsContent value="terms" className="mt-4">
          <LegalTab canEdit={isSuper} />
        </TabsContent>
        <TabsContent value="switches" className="mt-4">
          <FlagsTab canEdit={isSuper} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function SupportPage() {
  return (
    <ProtectedRoute module="support_config">
      <SupportContent />
    </ProtectedRoute>
  );
}
