"use client";

import { Suspense, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ADMIN_PASSWORD_MIN, ApiError, api, errorText } from "@/lib/api";

function AcceptInviteForm() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < ADMIN_PASSWORD_MIN) return setError(`Use at least ${ADMIN_PASSWORD_MIN} characters.`);
    if (password !== confirm) return setError("The passwords don't match.");
    setError("");
    setSaving(true);
    try {
      const res = await api<{ email: string }>("/admin/auth/invite/accept", {
        method: "POST",
        body: { token, password },
        noRetry: true,
      });
      router.replace(`/auth/login?invited=1&email=${encodeURIComponent(res.email)}`);
    } catch (err) {
      const fields = err instanceof ApiError ? err.fields : undefined;
      setError(fields?.token ?? fields?.password ?? errorText(err));
      setSaving(false);
    }
  };

  if (!token) {
    return (
      <p className="text-center text-sm text-muted-foreground">
        This link is missing its invite code. Open the full link you were sent, or ask a super admin for a new one.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">Choose a password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="h-11 rounded-full"
        />
        <p className="text-xs text-muted-foreground">At least {ADMIN_PASSWORD_MIN} characters. A password manager helps.</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="confirm">Type it again</Label>
        <Input
          id="confirm"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className="h-11 rounded-full"
        />
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <Button type="submit" loading={saving} className="h-auto w-full rounded-full py-2.5">
        {!saving && "Set password"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Next you&apos;ll sign in and set up an authenticator app (Google Authenticator, Microsoft Authenticator or
        1Password).
      </p>
    </form>
  );
}

export default function AcceptInvitePage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-4 flex size-11 items-center justify-center rounded-full bg-primary">
            <Image src="/karevo-mark.png" alt="" width={22} height={22} />
          </span>
          <h1 className="mb-1.5 text-2xl font-semibold text-foreground">Join the Karevo admin team</h1>
          <p className="text-sm text-muted-foreground">Set your password to finish creating your account.</p>
        </div>
        <Suspense fallback={null}>
          <AcceptInviteForm />
        </Suspense>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          Already set up?{" "}
          <Link href="/auth/login" className="font-medium text-foreground hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
