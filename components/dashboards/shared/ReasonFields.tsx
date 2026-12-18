"use client";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { REASON_LABEL, type ReasonCode } from "@/lib/api";

export interface ReasonValue {
  reasonCode: ReasonCode | "";
  note: string;
}

export const EMPTY_REASON: ReasonValue = { reasonCode: "", note: "" };

/** Every state-changing admin action carries a reason code; "other" needs a note. */
export function reasonError(v: ReasonValue): string | null {
  if (!v.reasonCode) return "Choose a reason.";
  if (v.reasonCode === "other" && v.note.trim().length < 3) return 'Add a note (at least 3 characters) when the reason is "Other".';
  if (v.note.trim() && v.note.trim().length < 3) return "Notes need at least 3 characters.";
  return null;
}

/** Request body fields for a reason-coded action. */
export function reasonBody(v: ReasonValue) {
  return { reasonCode: v.reasonCode, ...(v.note.trim() ? { note: v.note.trim() } : {}) };
}

export function ReasonFields({
  value,
  onChange,
  options,
}: {
  value: ReasonValue;
  onChange: (v: ReasonValue) => void;
  /** Reason codes that fit this action; "other" is always offered. */
  options: ReasonCode[];
}) {
  const codes = options.includes("other") ? options : [...options, "other" as const];
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="reason-code">Reason</Label>
        <select
          id="reason-code"
          value={value.reasonCode}
          onChange={(e) => onChange({ ...value, reasonCode: e.target.value as ReasonCode })}
          className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground"
        >
          <option value="" disabled>
            Select a reason
          </option>
          {codes.map((c) => (
            <option key={c} value={c}>
              {REASON_LABEL[c]}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="reason-note">Note {value.reasonCode === "other" ? "" : "(optional)"}</Label>
        <Textarea
          id="reason-note"
          rows={2}
          maxLength={1000}
          value={value.note}
          onChange={(e) => onChange({ ...value, note: e.target.value })}
          placeholder="What did you check? This goes into the audit log."
        />
      </div>
    </div>
  );
}
