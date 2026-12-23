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
  MailIcon,
} from "@/components/icons";
import { apiFetch, ApiError } from "@/lib/api";

export default function ResendVerificationPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(
    null
  );
  const prefillRef = useRef(false);

  useEffect(() => {
    if (prefillRef.current) {
      return;
    }

    prefillRef.current = true;

    const prefill = new URLSearchParams(
      window.location.search
    ).get("email");

    if (prefill) {
      void Promise.resolve().then(() => {
        setEmail(prefill);
      });
    }
  }, []);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const result = await apiFetch<{ message: string }>(
        "/auth/resend-verification",
        {
          method: "POST",
          body: { email },
          anonymous: true,
          skipAuthRefresh: true,
        }
      );

      setSentMessage(
        result.message ||
          "If the account exists and is unverified, a verification email has been sent."
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "We couldn't resend the verification email. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell>
      {sentMessage ? (
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sage/10 text-sage">
            <CheckCircleIcon className="h-6 w-6" />
          </div>
          <p className="eyebrow mt-5">Email on its way</p>
          <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
            Verification sent
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {sentMessage}
          </p>

          <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-border bg-background/70 px-4 py-3.5 text-left">
            <MailIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            <p className="text-xs leading-5 text-muted-foreground">
              Open the new link from your inbox to activate your
              account. Older links stop working once a new one is
              requested.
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
            Resend to another address
          </button>
        </div>
      ) : (
        <>
          <div>
            <p className="eyebrow">Email verification</p>
            <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
              Resend verification email
            </h1>
            <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
              Didn&apos;t receive the link, or has it expired? Enter
              your email and we&apos;ll send a fresh verification
              link.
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
                onChange={(event) =>
                  setEmail(event.target.value)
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
                  Sending verification…
                </>
              ) : (
                <>
                  Send verification email
                  <ArrowRightIcon className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
            Already verified?{" "}
            <Link
              href="/login"
              className="font-medium text-foreground underline decoration-border underline-offset-4 transition hover:decoration-accent"
            >
              Sign in
            </Link>
          </div>
        </>
      )}
    </AuthShell>
  );
}
