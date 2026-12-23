"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";

import { AuthShell } from "@/components/auth-shell";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  LoaderIcon,
  ShieldCheckIcon,
} from "@/components/icons";
import { apiFetch, ApiError } from "@/lib/api";

type PageState = "ready" | "missing" | "success";

export default function ResetPasswordPage() {
  const [state, setState] = useState<PageState>("ready");
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] =
    useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const readRef = useRef(false);

  useEffect(() => {
    if (readRef.current) {
      return;
    }

    readRef.current = true;

    const resolved = new URLSearchParams(
      window.location.search
    ).get("token");

    void Promise.resolve().then(() => {
      if (!resolved) {
        setState("missing");
        return;
      }

      setToken(resolved);
    });
  }, []);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setError(null);

    if (password.length < 10) {
      setError("Password must be at least 10 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("The two passwords don't match.");
      return;
    }

    if (!token) {
      setState("missing");
      return;
    }

    setSubmitting(true);

    try {
      await apiFetch<{ message: string }>("/auth/reset-password", {
        method: "POST",
        body: { token, password },
        anonymous: true,
        skipAuthRefresh: true,
      });

      setState("success");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "We couldn't reset your password. The link may be invalid or expired."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (state === "missing") {
    return (
      <AuthShell>
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <AlertCircleIcon className="h-6 w-6" />
          </div>
          <p className="eyebrow mt-5">Incomplete link</p>
          <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
            Reset link is incomplete
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            This URL doesn&apos;t include a reset token. Request
            a fresh password reset link and open it from your
            email.
          </p>
          <Link
            href="/forgot-password"
            className="btn-primary mt-6 w-full"
          >
            Request a new link
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
          <Link
            href="/login"
            className="btn-ghost mt-2 w-full"
          >
            Back to sign in
          </Link>
        </div>
      </AuthShell>
    );
  }

  if (state === "success") {
    return (
      <AuthShell>
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sage/10 text-sage">
            <CheckCircleIcon className="h-6 w-6" />
          </div>
          <p className="eyebrow mt-5">Password updated</p>
          <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
            You&apos;re all set
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Your password has been changed and existing sessions
            were signed out. Sign in with your new password.
          </p>
          <Link
            href="/login"
            className="btn-primary mt-6 w-full"
          >
            Continue to sign in
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div>
        <p className="eyebrow">Choose a new password</p>
        <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
          Reset your password
        </h1>
        <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
          Pick a strong password you haven&apos;t used before. All
          other devices will be signed out.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-7 space-y-4">
        <label className="block">
          <span className="field-label">New password</span>
          <input
            type="password"
            required
            minLength={10}
            maxLength={128}
            autoComplete="new-password"
            placeholder="At least 10 characters"
            value={password}
            onChange={(event) =>
              setPassword(event.target.value)
            }
            className="field-input"
          />
          <span className="mt-1.5 block text-xs leading-5 text-muted-foreground">
            Use at least 10 characters.
          </span>
        </label>

        <label className="block">
          <span className="field-label">Confirm password</span>
          <input
            type="password"
            required
            minLength={10}
            maxLength={128}
            autoComplete="new-password"
            placeholder="Repeat your new password"
            value={confirmPassword}
            onChange={(event) =>
              setConfirmPassword(event.target.value)
            }
            className="field-input"
          />
        </label>

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm leading-5 text-red-700 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
          >
            <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="btn-primary mt-1 w-full"
        >
          {submitting ? (
            <>
              <LoaderIcon className="h-4 w-4 animate-spin" />
              Updating password…
            </>
          ) : (
            <>
              Update password
              <ArrowRightIcon className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-5 flex items-center justify-center gap-2 text-[11px] text-muted-foreground">
        <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0 text-sage" />
        Reset links are single-use and expire automatically.
      </div>

      <div className="mt-5 border-t border-border pt-5 text-center text-sm text-muted-foreground">
        Link expired?{" "}
        <Link
          href="/forgot-password"
          className="font-medium text-foreground underline decoration-border underline-offset-4 transition hover:decoration-accent"
        >
          Request a new one
        </Link>
      </div>
    </AuthShell>
  );
}
