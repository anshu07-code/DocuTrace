"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

import { AuthShell } from "@/components/auth-shell";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  LoaderIcon,
  MailIcon,
} from "@/components/icons";
import { apiFetch, ApiError } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(
    null
  );

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const result = await apiFetch<{ message: string }>(
        "/auth/forgot-password",
        {
          method: "POST",
          body: { email },
          anonymous: true,
          skipAuthRefresh: true,
        }
      );

      setSentMessage(
        result.message ||
          "If an account exists for this email, a password reset link has been sent."
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "We couldn't send the reset link. Please check your connection and try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (sentMessage) {
    return (
      <AuthShell>
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sage/10 text-sage">
            <CheckCircleIcon className="h-6 w-6" />
          </div>
          <p className="eyebrow mt-5">Check your inbox</p>
          <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
            Reset link requested
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {sentMessage}
          </p>

          <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-border bg-background/70 px-4 py-3.5 text-left">
            <MailIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            <p className="text-xs leading-5 text-muted-foreground">
              The link is single-use and expires shortly. If you
              don&apos;t see the email, check your spam folder or
              try again in a few minutes.
            </p>
          </div>

          <Link href="/login" className="btn-primary mt-6 w-full">
            Back to sign in
            <ArrowRightIcon className="h-4 w-4" />
          </Link>

          <button
            type="button"
            onClick={() => {
              setSentMessage(null);
              setError(null);
            }}
            className="btn-ghost mt-2 w-full"
          >
            Use a different email
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div>
        <p className="eyebrow">Account recovery</p>
        <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
          Forgot your password?
        </h1>
        <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
          Enter the email associated with your account. We&apos;ll
          send you a secure link to choose a new password.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-7 space-y-4">
        <label className="block">
          <span className="field-label">Email address</span>
          <input
            type="email"
            required
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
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
              Sending reset link…
            </>
          ) : (
            <>
              Send reset link
              <ArrowRightIcon className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link
          href="/login"
          className="font-medium text-foreground underline decoration-border underline-offset-4 transition hover:decoration-accent"
        >
          Back to sign in
        </Link>
      </div>
    </AuthShell>
  );
}
