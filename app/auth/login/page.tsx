"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Mail01Icon,
  LockPasswordIcon,
  ViewIcon,
  ViewOffSlashIcon,
  ArrowRight01Icon,
  ShieldCheckIcon,
} from "@hugeicons/core-free-icons";
import { useAuth } from "@/context/AuthContext";
import { ApiError, type AdminChallengeResponse } from "@/lib/api";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/common/Button";

const NOTICE = "This dashboard is restricted to authorised Karevo staff and is logged and audited.";

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const { login, verifyCode, isAuthenticated } = useAuth();
  const router = useRouter();
  // Arriving from an accepted invite: /auth/login?invited=1&email=…
  const params = useSearchParams();
  const invited = !!params.get("invited");
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [challenge, setChallenge] = useState<AdminChallengeResponse | null>(null);
  const [code, setCode] = useState("");

  useEffect(() => {
    if (isAuthenticated) router.replace("/");
  }, [isAuthenticated, router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!email.trim() || !password) {
      setError("Email and password are both required.");
      return;
    }

    setError("");
    setLoading(true);
    try {
      setChallenge(await login(email.trim(), password));
    } catch (err) {
      setError(
        err instanceof ApiError && err.status !== 401 ? err.display : "Incorrect email or password.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    if (!challenge) return;
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      await verifyCode(challenge.challengeToken, code);
      router.replace("/");
    } catch (err) {
      const expired = err instanceof ApiError && err.status === 401;
      setError(expired ? "That code didn't work, or the sign-in timed out. Check the code, or start again." : err instanceof ApiError ? err.display : "Something went wrong.");
      setLoading(false);
    }
  };

  const startOver = () => {
    setChallenge(null);
    setCode("");
    setPassword("");
    setError("");
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-4 flex size-11 items-center justify-center rounded-full bg-primary">
            <Image src="/karevo-mark.png" alt="" width={22} height={22} />
          </span>
          <h1 className="mb-1.5 text-2xl font-semibold text-foreground">Super Admin sign in</h1>
          <p className="text-sm text-muted-foreground">{NOTICE}</p>
        </div>

        {challenge ? (
          <form onSubmit={handleVerify} className="flex flex-col gap-5">
            {challenge.mfaSetupRequired && challenge.setupUri && (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-card p-4 text-center">
                <p className="text-sm font-medium text-foreground">Set up two-factor sign-in</p>
                <p className="text-xs text-muted-foreground">
                  Scan this with Google Authenticator, Microsoft Authenticator or 1Password, then enter the 6-digit code it shows.
                </p>
                <div className="rounded-xl bg-white p-3">
                  <QRCodeSVG value={challenge.setupUri} size={176} />
                </div>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="code">Authenticator code</Label>
              <Input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                className="h-11 rounded-full text-center tracking-[0.4em]"
              />
            </div>

            {error && <p className="text-xs text-destructive">{error}</p>}

            <Button type="submit" loading={loading} className="h-auto w-full rounded-full py-2.5">
              {!loading && "Verify and sign in"}
            </Button>
            <button type="button" onClick={startOver} className="text-xs text-muted-foreground hover:text-foreground">
              Start again
            </button>
          </form>
        ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          {invited && (
            <p className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs text-foreground">
              Password set. Sign in now, then set up your authenticator app.
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="email">Email address</Label>
            <div className="relative">
              <HugeiconsIcon
                icon={Mail01Icon}
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="email"
                type="email"
                name="email"
                autoComplete="email"
                placeholder="you@karevo.app"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-11 rounded-full pl-9"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <HugeiconsIcon
                icon={LockPasswordIcon}
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 rounded-full pl-9 pr-9"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
              >
                <HugeiconsIcon icon={showPassword ? ViewOffSlashIcon : ViewIcon} size={16} />
              </button>
            </div>
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <Button
            type="submit"
            loading={loading}
            className="h-auto w-full rounded-full py-2.5"
          >
            {!loading && "Sign in"}
            {!loading && <HugeiconsIcon icon={ArrowRight01Icon} size={16} />}
          </Button>
        </form>
        )}

        <div className="mt-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <HugeiconsIcon icon={ShieldCheckIcon} size={14} />
          MFA required · Access is reason-coded and audited
        </div>
      </div>
    </div>
  );
}
