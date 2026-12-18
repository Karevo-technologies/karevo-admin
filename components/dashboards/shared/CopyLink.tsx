"use client";

import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Copy01Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/common/Button";

// An invite link with a copy button. Email isn't sent yet, so the admin passes the link on themselves.
export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 p-2">
        <code className="min-w-0 flex-1 truncate text-xs text-foreground">{url}</code>
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
            } catch {
              /* clipboard blocked: the link is still selectable */
            }
          }}
        >
          <HugeiconsIcon icon={Copy01Icon} size={14} />
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Send this link to them yourself (email or WhatsApp). It&apos;s shown only once and lets them set their password.
      </p>
    </div>
  );
}
