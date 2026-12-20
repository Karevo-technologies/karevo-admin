"use client";

import { useEffect, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { File01Icon } from "@hugeicons/core-free-icons";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiFile, errorText, fmtDate, type AdminOrgDetailView, type OrgDocumentType, type OrgDocumentView } from "@/lib/api";

export const DOCUMENT_LABEL: Record<OrgDocumentType, string> = {
  registration: "Proof of registration",
  licence: "Operating licence",
  representative_id: "ID of the authorised person",
};

type OpenFile = { title: string; name: string; isPdf: boolean; url: string };

/** The documents an organisation uploaded. Opening one is written to the audit log. */
export function OrgDocuments({ org }: { org: AdminOrgDetailView }) {
  const [open, setOpen] = useState<OpenFile | null>(null);
  const [loading, setLoading] = useState<OrgDocumentType | null>(null);
  const [error, setError] = useState("");

  // Let go of the decrypted file as soon as it's closed.
  useEffect(() => {
    if (!open) return;
    return () => URL.revokeObjectURL(open.url);
  }, [open]);

  const view = async (doc: OrgDocumentView) => {
    if (!doc.file) return;
    setError("");
    setLoading(doc.type);
    try {
      const file = await apiFile(`/admin/orgs/${org.id}/documents/${doc.type}`);
      setOpen({
        title: DOCUMENT_LABEL[doc.type],
        name: doc.file.name,
        isPdf: doc.file.mimeType === "application/pdf",
        url: URL.createObjectURL(file),
      });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="space-y-2">
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <HugeiconsIcon icon={File01Icon} size={15} /> Documents
      </p>
      <p className="text-xs text-muted-foreground">
        {org.submittedAt
          ? `Sent for review ${fmtDate(org.submittedAt)}. Each time you open a document, it's logged.`
          : org.status === "pending"
            ? "Not sent for review yet. The organisation can still change these."
            : "Nothing was sent for review."}
      </p>
      {org.reviewMessage && (
        <p className="whitespace-pre-line break-words rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">
          <span className="font-medium">We asked for:</span> {org.reviewMessage}
        </p>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      {org.documents.map((doc) => (
        <div key={doc.type} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
          <div className="min-w-0">
            <p className="font-medium text-foreground">{DOCUMENT_LABEL[doc.type]}</p>
            <p className="truncate text-xs text-muted-foreground">
              {doc.file ? `${doc.file.name} · uploaded ${fmtDate(doc.file.uploadedAt)}` : "Not uploaded"}
            </p>
          </div>
          {doc.file ? (
            <Button size="sm" variant="outline" loading={loading === doc.type} onClick={() => view(doc)}>
              View
            </Button>
          ) : (
            <Badge label={doc.required ? "Missing" : "Optional"} variant={doc.required ? "pending" : "neutral"} />
          )}
        </div>
      ))}

      <Dialog open={!!open} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent className="max-h-[92vh] sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {open?.title} · {org.name}
            </DialogTitle>
          </DialogHeader>
          {open && (
            <>
              {open.isPdf ? (
                <iframe src={open.url} title={open.title} className="h-[70vh] w-full rounded-lg border border-border bg-white" />
              ) : (
                <div className="max-h-[70vh] overflow-auto rounded-lg border border-border bg-muted/40">
                  {/* A blob URL in memory: next/image can't optimise it. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={open.url} alt={open.title} className="mx-auto h-auto max-w-full" />
                </div>
              )}
              <a href={open.url} download={open.name} className="text-sm font-medium text-primary hover:underline">
                Download if it doesn&apos;t show here
              </a>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
