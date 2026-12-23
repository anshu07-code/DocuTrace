"use client";

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";

import { AuthShell } from "@/components/auth-shell";
import { useAuth } from "@/components/auth-provider";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  LoaderIcon,
  UsersIcon,
} from "@/components/icons";
import { useOrg } from "@/components/org-provider";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/format";

type InvitationRole = "ORG_ADMIN" | "MANAGER" | "EMPLOYEE";

type AcceptResult = {
  message: string;
  organizationId: string;
  role: InvitationRole;
};

const roleLabels: Record<InvitationRole, string> = {
  ORG_ADMIN: "Organization admin",
  MANAGER: "Manager",
  EMPLOYEE: "Employee",
};

function ShellMessage({
  icon,
  eyebrow,
  title,
  children,
}: {
  icon: ReactNode;
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <AuthShell>
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          {icon}
        </div>
        <p className="eyebrow mt-5">{eyebrow}</p>
        <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
          {title}
        </h1>
        {children}
      </div>
    </AuthShell>
  );
}

export default function AcceptInvitationPage() {
  const { status } = useAuth();
  const { reload } = useOrg();

  const [token, setToken] = useState<string | null>(null);
  const [tokenReady, setTokenReady] = useState(false);
  const [phase, setPhase] = useState<
    "idle" | "accepting" | "success" | "error"
  >("idle");
  const [result, setResult] = useState<AcceptResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attemptKey, setAttemptKey] = useState(0);
  const readRef = useRef(false);
  const lastAttemptRef = useRef(-1);

  useEffect(() => {
    if (readRef.current) {
      return;
    }

    readRef.current = true;

    const resolved = new URLSearchParams(
      window.location.search
    ).get("token");

    setToken(resolved);
    setTokenReady(true);
  }, []);

  useEffect(() => {
    if (!tokenReady || !token || status !== "authenticated") {
      return;
    }

    if (lastAttemptRef.current === attemptKey) {
      return;
    }

    lastAttemptRef.current = attemptKey;
    setPhase("accepting");
    setError(null);

    apiFetch<AcceptResult>("/invitations/accept", {
      method: "POST",
      body: { token },
    })
      .then((response) => {
        setResult(response);
        setPhase("success");
        reload();
      })
      .catch((err: unknown) => {
        setError(
          errorMessage(
            err,
            "We couldn't accept this invitation. It may be invalid, expired, or sent to a different email address."
          )
        );
        setPhase("error");
      });
  }, [tokenReady, token, status, attemptKey, reload]);

  if (tokenReady && !token) {
    return (
      <ShellMessage
        icon={<AlertCircleIcon className="h-6 w-6" />}
        eyebrow="Incomplete link"
        title="Invitation link is incomplete"
      >
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          This URL doesn&apos;t include an invitation token. Open
          the link from your invitation email again, or ask your
          workspace admin for a new invite.
        </p>
        <Link href="/login" className="btn-secondary mt-6 w-full">
          Back to sign in
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </ShellMessage>
    );
  }

  if (!tokenReady || status === "loading") {
    return (
      <AuthShell>
        <div className="py-4 text-center" aria-live="polite">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <LoaderIcon className="h-5 w-5 animate-spin" />
          </div>
          <p className="eyebrow mt-5">Invitation</p>
          <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
            Checking your session
          </h1>
          <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
            Hold on while we prepare your invitation.
          </p>
        </div>
      </AuthShell>
    );
  }

  if (status === "guest") {
    const nextPath = `/accept-invitation?token=${encodeURIComponent(
      token ?? ""
    )}`;
    const loginHref = `/login?next=${encodeURIComponent(nextPath)}`;

    return (
      <AuthShell>
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <UsersIcon className="h-5 w-5" />
          </div>
          <p className="eyebrow mt-5">You&apos;re invited</p>
          <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
            Sign in to accept
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Sign in with the email address that received the
            invitation. After signing in, you&apos;ll be taken
            straight back here to join the workspace.
          </p>
          <Link
            href={loginHref}
            className="btn-primary mt-6 w-full"
          >
            Sign in and continue
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
          <p className="mt-5 border-t border-border pt-5 text-sm leading-6 text-muted-foreground">
            New to DocuTrace?{" "}
            <Link
              href="/register"
              className="font-medium text-foreground underline decoration-border underline-offset-4 transition hover:decoration-accent"
            >
              Create an account
            </Link>
            , verify your email, then open this invitation link
            again.
          </p>
        </div>
      </AuthShell>
    );
  }

  if (phase === "success" && result) {
    return (
      <AuthShell>
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sage/10 text-sage">
            <CheckCircleIcon className="h-6 w-6" />
          </div>
          <p className="eyebrow mt-5">Invitation accepted</p>
          <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
            Welcome to the workspace
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {result.message ||
              "You now have access to this workspace."}
          </p>
          <div className="mt-5 rounded-2xl border border-border bg-background/70 px-4 py-3.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              Your role
            </p>
            <p className="mt-1 text-sm font-medium text-foreground">
              {roleLabels[result.role] ?? result.role}
            </p>
          </div>
          <Link
            href="/dashboard"
            className="btn-primary mt-6 w-full"
          >
            Open dashboard
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>
      </AuthShell>
    );
  }

  if (phase === "error") {
    return (
      <AuthShell>
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-300">
            <AlertCircleIcon className="h-6 w-6" />
          </div>
          <p className="eyebrow mt-5">Invitation problem</p>
          <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
            Invitation couldn&apos;t be accepted
          </h1>
          <p
            role="alert"
            className="mt-3 text-sm leading-6 text-muted-foreground"
          >
            {error}
          </p>
          <div className="mt-6 space-y-2">
            <button
              type="button"
              onClick={() => setAttemptKey((value) => value + 1)}
              className="btn-primary w-full"
            >
              Try again
            </button>
            <Link
              href="/dashboard"
              className="btn-secondary w-full"
            >
              Back to dashboard
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className="py-4 text-center" aria-live="polite">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          <LoaderIcon className="h-5 w-5 animate-spin" />
        </div>
        <p className="eyebrow mt-5">Joining workspace</p>
        <h1 className="mt-2 font-display text-[2.15rem] leading-[1.05] tracking-[-0.02em] text-foreground sm:text-4xl">
          Accepting invitation
        </h1>
        <p className="mt-2.5 text-sm leading-6 text-muted-foreground">
          Hold on while we add you to the workspace.
        </p>
      </div>
    </AuthShell>
  );
}
