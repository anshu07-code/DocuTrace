"use client";

import { useEffect, useRef, useState } from "react";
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

type VerifyState =
  | "verifying"
  | "success"
  | "error"
  | "missing";

export default function VerifyEmailPage() {
  const [state, setState] = useState<VerifyState>("verifying");
  const [message, setMessage] = useState("");
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) {
      return;
    }

    startedRef.current = true;

    void (async () => {
      const token = new URLSearchParams(
        window.location.search
      ).get("token");

      if (!token) {
        setState("missing");
        return;
      }

      try {
        const result = await apiFetch<{ message: string }>(
          "/auth/verify-email",
          {
            method: "POST",
            body: { token },
            anonymous: true,
            skipAuthRefresh: true,
          }
        );

        setMessage(result.message);
        setState("success");
      } catch (err) {
        setMessage(
          err instanceof ApiError
            ? err.message
            : "We couldn't verify your email address. The link may be invalid or expired."
        );
        setState("error");
      }
    })();
  }, []);

  if (state === "verifying") {
    return (
      <AuthShell>
        <div
          className="py-4 text-center"
          aria-live="polite"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <LoaderIcon className="h-5 w-5 animate-spin" />
          </div>
          <p className="eyebrow mt-5">Verifying email</p>
          <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
            Checking your link
          </h1>
          <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
            Hold on while we confirm your email address.
          </p>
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
          <p className="eyebrow mt-5">All set</p>
          <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
            Email verified
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {message ||
              "Your email address is verified. You can sign in now."}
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

  if (state === "missing") {
    return (
      <AuthShell>
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <MailIcon className="h-5 w-5" />
          </div>
          <p className="eyebrow mt-5">Incomplete link</p>
          <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
            Verification link is incomplete
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            This URL doesn&apos;t include a verification
            token. Open the link from your email again, or
            return to sign in.
          </p>
          <Link
            href="/resend-verification"
            className="btn-primary mt-6 w-full"
          >
            Resend verification email
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
          <Link
            href="/login"
            className="btn-secondary mt-2 w-full"
          >
            Back to sign in
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-300">
          <AlertCircleIcon className="h-6 w-6" />
        </div>
        <p className="eyebrow mt-5">Link problem</p>
        <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
          Verification failed
        </h1>
        <p
          role="alert"
          className="mt-3 text-sm leading-6 text-muted-foreground"
        >
          {message}
        </p>
        <Link
          href="/resend-verification"
          className="btn-primary mt-6 w-full"
        >
          Resend verification email
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
        <Link
          href="/login"
          className="btn-secondary mt-2 w-full"
        >
          Back to sign in
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
    </AuthShell>
  );
}
