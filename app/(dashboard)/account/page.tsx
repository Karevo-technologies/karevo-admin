"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/common/Button";
import { ProtectedRoute } from "@/components/dashboards/shared/ProtectedRoute";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/context/AuthContext";
import { ADMIN_PASSWORD_MIN, ApiError, api, errorText } from "@/lib/api";
import { ADMIN_ROLE_LABELS } from "@/lib/rbac";

const EMPTY = { current: "", next: "", confirm: "" };

function AccountContent() {
  const { user } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setDone(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.current) return setError("Enter your current password.");
    if (form.next.length < ADMIN_PASSWORD_MIN) return setError(`Your new password needs at least ${ADMIN_PASSWORD_MIN} characters.`);
    if (form.next !== form.confirm) return setError("The new passwords don't match.");
    setError("");
    setSaving(true);
    try {
      await api("/admin/me/password", {
        method: "PUT",
        body: { currentPassword: form.current, newPassword: form.next },
      });
      setForm(EMPTY);
      setDone(true);
    } catch (err) {
      const fields = err instanceof ApiError ? err.fields : undefined;
      setError(fields?.currentPassword ?? fields?.newPassword ?? errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-foreground">My account</h1>
        <p className="text-sm text-muted-foreground">Your sign-in details for the Karevo admin dashboard.</p>
      </div>

      {user && (
        <Card>
          <CardContent className="grid gap-3 p-5 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">Name</p>
              <p className="font-medium text-foreground">{user.name}</p>
            </div>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Email</p>
              <p className="truncate font-medium text-foreground">{user.email}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Role</p>
              <p className="font-medium text-foreground">{ADMIN_ROLE_LABELS[user.role]}</p>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-5">
          <h2 className="mb-1 font-semibold text-foreground">Change password</h2>
          <p className="mb-4 text-sm text-muted-foreground">
            At least {ADMIN_PASSWORD_MIN} characters. Your other signed-in devices are signed out when you change it.
          </p>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="pw-current">Current password</Label>
              <Input id="pw-current" type="password" autoComplete="current-password" value={form.current} onChange={set("current")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pw-new">New password</Label>
              <Input id="pw-new" type="password" autoComplete="new-password" value={form.next} onChange={set("next")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pw-confirm">Confirm new password</Label>
              <Input id="pw-confirm" type="password" autoComplete="new-password" value={form.confirm} onChange={set("confirm")} />
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}
            {done && <p className="text-xs text-primary">Password changed. Use it the next time you sign in.</p>}
            <div className="flex justify-end">
              <Button type="submit" loading={saving}>
                Change password
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Lost the phone with your authenticator app? Ask another super admin to reset it from the Team page.
      </p>
    </div>
  );
}

export default function AccountPage() {
  return (
    <ProtectedRoute module="account">
      <AccountContent />
    </ProtectedRoute>
  );
}
