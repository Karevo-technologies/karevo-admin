import { formatDateOnly } from "@/utils/formatDate";

/** Confirms an emailed invite. The link itself goes only to the invitee's inbox, never to this page (D-26). */
export function InviteSent({ name, email, expiresAt }: { name: string; email: string; expiresAt: string }) {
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
