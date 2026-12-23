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
  LoaderIcon,
  ShieldCheckIcon,
} from "@/components/icons";
import { ApiError } from "@/lib/api";

function resolveNextPath(): string {
  const next = new URLSearchParams(window.location.search).get(
    "next"
  );

  if (
    next &&
    next.startsWith("/") &&
    !next.startsWith("//") &&
    !next.startsWith("/login") &&
    !next.startsWith("/register")
  ) {
    return next;
  }

  return "/dashboard";
}

function LoginSkeleton() {
  return (
    <AuthShell>
      <div className="space-y-5" aria-label="Loading sign in">
        <div className="h-3 w-24 animate-pulse rounded-full bg-muted" />
        <div className="h-10 w-3/4 animate-pulse rounded-xl bg-muted" />
        <div className="h-4 w-5/6 animate-pulse rounded-full bg-muted" />
        <div className="space-y-4 pt-2">
          <div className="space-y-2">
            <div className="h-3.5 w-20 animate-pulse rounded-full bg-muted" />
            <div className="h-11 animate-pulse rounded-xl bg-muted" />
          </div>
          <div className="space-y-2">
            <div className="h-3.5 w-16 animate-pulse rounded-full bg-muted" />
            <div className="h-11 animate-pulse rounded-xl bg-muted" />
          </div>
          <div className="h-11 animate-pulse rounded-xl bg-muted" />
        </div>
      </div>
    </AuthShell>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const { login, status } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<
    string | null
  >(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (status === "authenticated") {
      router.replace(resolveNextPath());
    }
  }, [status, router]);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setError(null);
    setUnverifiedEmail(null);
    setSubmitting(true);

    try {
      await login({ email, password });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "EMAIL_NOT_VERIFIED") {
          setError(
            "Please verify your email address before signing in."
          );
          setUnverifiedEmail(email.trim());
        } else if (err.code === "INVALID_CREDENTIALS") {
          setError(
            "The email or password you entered is incorrect."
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
    return <LoginSkeleton />;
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

  return (
    <AuthShell>
      <div>
        <p className="eyebrow">Welcome back</p>
        <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
          Sign in to DocuTrace
        </h1>
        <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
          Continue to your workspace and pick up where you
          left off.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-7 space-y-4"
      >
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

        <div className="block">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="login-password" className="field-label">
              Password
            </label>
            <Link
              href="/forgot-password"
              className="mb-[0.45rem] text-xs font-medium text-muted-foreground underline decoration-border underline-offset-4 transition hover:text-foreground hover:decoration-accent"
            >
              Forgot password?
            </Link>
          </div>
          <input
            id="login-password"
            type="password"
            required
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(event) =>
              setPassword(event.target.value)
            }
            className="field-input"
          />
        </div>

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm leading-5 text-red-700 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
          >
            <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <span>{error}</span>
              {unverifiedEmail ? (
                <Link
                  href={`/resend-verification?email=${encodeURIComponent(
                    unverifiedEmail
                  )}`}
                  className="mt-1 block font-medium underline decoration-current/40 underline-offset-4 transition hover:decoration-current"
                >
                  Resend verification email
                </Link>
              ) : null}
            </div>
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
              Signing in…
            </>
          ) : (
            <>
              Sign in
              <ArrowRightIcon className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
        New to DocuTrace?{" "}
        <Link
          href="/register"
          className="font-medium text-foreground underline decoration-border underline-offset-4 transition hover:decoration-accent"
        >
          Create an account
        </Link>
      </div>

      <div className="mt-5 flex items-center justify-center gap-2 text-[11px] text-muted-foreground">
        <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0 text-sage" />
        Protected by rotating sessions and email verification.
      </div>
    </AuthShell>
  );
}
