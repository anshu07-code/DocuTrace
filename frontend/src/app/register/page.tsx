"use client";

import {
  useEffect,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { AuthShell } from "@/components/auth-shell";
import { useAuth } from "@/components/auth-provider";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  LoaderIcon,
  ShieldCheckIcon,
} from "@/components/icons";
import { apiFetch, ApiError } from "@/lib/api";

type ValidationDetail = {
  field?: string;
  message?: string;
};

function RegisterSkeleton() {
  return (
    <AuthShell>
      <div
        className="space-y-5"
        aria-label="Loading registration"
      >
        <div className="h-3 w-24 animate-pulse rounded-full bg-muted" />
        <div className="h-10 w-3/4 animate-pulse rounded-xl bg-muted" />
        <div className="h-4 w-5/6 animate-pulse rounded-full bg-muted" />
        <div className="space-y-4 pt-2">
          {[0, 1, 2].map((item) => (
            <div key={item} className="space-y-2">
              <div className="h-3.5 w-24 animate-pulse rounded-full bg-muted" />
              <div className="h-11 animate-pulse rounded-xl bg-muted" />
            </div>
          ))}
          <div className="h-11 animate-pulse rounded-xl bg-muted" />
        </div>
      </div>
    </AuthShell>
  );
}

export default function RegisterPage() {
  const router = useRouter();
  const { status } = useAuth();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<
    string | null
  >(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (status === "authenticated") {
      router.replace("/dashboard");
    }
  }, [status, router]);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const result = await apiFetch<{ message: string }>(
        "/auth/register",
        {
          method: "POST",
          body: { displayName, email, password },
          anonymous: true,
          skipAuthRefresh: true,
        }
      );

      setSuccessMessage(result.message);
    } catch (err) {
      if (err instanceof ApiError) {
        const details = Array.isArray(err.details)
          ? (err.details as ValidationDetail[])
          : [];

        if (details.length > 0) {
          setError(
            details
              .map((detail) => detail.message)
              .filter(Boolean)
              .join(" ")
          );
        } else {
          setError(err.message);
        }
      } else {
        setError(
          "We couldn't reach the server. Please check your connection and try again."
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (status === "loading") {
    return <RegisterSkeleton />;
  }

  if (status === "authenticated") {
    return (
      <AuthShell>
        <div className="py-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <LoaderIcon className="h-5 w-5 animate-spin" />
          </div>
          <p className="eyebrow mt-5">Session active</p>
          <h1 className="mt-2 font-display text-3xl tracking-[-0.02em] text-foreground">
            Taking you to your workspace
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Your session is ready. Redirecting to the
            dashboard now.
          </p>
        </div>
      </AuthShell>
    );
  }

  if (successMessage) {
    return (
      <AuthShell>
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sage/10 text-sage">
            <CheckCircleIcon className="h-6 w-6" />
          </div>
          <p className="eyebrow mt-5">One more step</p>
          <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
            Check your inbox
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {successMessage}
          </p>
          <div className="mt-5 rounded-2xl border border-border bg-background/70 px-4 py-3.5 text-left">
            <p className="text-sm leading-6 text-muted-foreground">
              We sent a verification link to{" "}
              <span className="font-medium text-foreground">
                {email}
              </span>
              . Open that link to activate your account, then
              come back to sign in.
            </p>
          </div>
          <Link
            href="/login"
            className="btn-primary mt-6 w-full"
          >
            Continue to sign in
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
          <p className="mt-4 text-xs leading-5 text-muted-foreground">
            The verification link is single-use. If it has
            expired, you can request a new one from the sign-in
            flow.
          </p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div>
        <p className="eyebrow">Create your account</p>
        <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
          Start tracing answers
        </h1>
        <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
          Set up your DocuTrace account. You&apos;ll verify
          your email before signing in.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-7 space-y-4"
      >
        <label className="block">
          <span className="field-label">Display name</span>
          <input
            type="text"
            required
            minLength={2}
            maxLength={100}
            autoComplete="name"
            placeholder="Aarav Sharma"
            value={displayName}
            onChange={(event) =>
              setDisplayName(event.target.value)
            }
            className="field-input"
          />
        </label>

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

        <label className="block">
          <span className="field-label">Password</span>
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
              Creating account…
            </>
          ) : (
            <>
              Create account
              <ArrowRightIcon className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-medium text-foreground underline decoration-border underline-offset-4 transition hover:decoration-accent"
        >
          Sign in
        </Link>
      </div>

      <div className="mt-5 flex items-center justify-center gap-2 text-[11px] text-muted-foreground">
        <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0 text-sage" />
        Real email verification keeps your workspace secure.
      </div>
    </AuthShell>
  );
}
