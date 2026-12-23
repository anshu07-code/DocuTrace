"use client";

import { useEffect, useRef, type ReactNode } from "react";

import {
  AlertCircleIcon,
  CheckCircleIcon,
  LoaderIcon,
  XIcon,
} from "@/components/icons";

export type BadgeTone =
  | "neutral"
  | "accent"
  | "sage"
  | "gold"
  | "danger";

const badgeToneClasses: Record<BadgeTone, string> = {
  neutral: "border-border bg-background text-muted-foreground",
  accent: "border-accent/25 bg-accent-soft text-accent",
  sage: "border-sage/25 bg-sage/10 text-sage",
  gold: "border-gold/30 bg-gold/10 text-gold",
  danger:
    "border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300",
};

export function Badge({
  tone = "neutral",
  children,
  className = "",
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium ${badgeToneClasses[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  const headerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = headerRef.current;

    if (!node || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];

        if (!entry) {
          return;
        }

        window.dispatchEvent(
          new CustomEvent("docutrace:page-header-visibility", {
            detail: { visible: entry.isIntersecting },
          })
        );
      },
      { rootMargin: "-64px 0px 0px 0px", threshold: 0 }
    );

    observer.observe(node);

    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={headerRef}
      data-page-header
      className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between"
    >
      <div className="min-w-0">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1 className="text-balance mt-3 font-display text-[2.15rem] leading-[1.03] tracking-[-0.02em] text-foreground sm:text-[2.75rem]">
          {title}
        </h1>
        {description ? (
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-[15px]">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
  title = "Something went wrong",
}: {
  message: string;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
    >
      <div className="flex items-start gap-3">
        <AlertCircleIcon className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-semibold">{title}</p>
          <p className="mt-1 text-sm leading-6 opacity-90">
            {message}
          </p>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="btn-secondary mt-4"
            >
              Try again
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function InlineAlert({
  tone = "error",
  children,
}: {
  tone?: "error" | "success" | "info";
  children: ReactNode;
}) {
  if (tone === "success") {
    return (
      <div
        role="status"
        className="flex items-start gap-2.5 rounded-xl border border-sage/25 bg-sage/10 px-3.5 py-3 text-sm leading-5 text-foreground"
      >
        <CheckCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-sage" />
        <span>{children}</span>
      </div>
    );
  }

  if (tone === "info") {
    return (
      <div
        role="status"
        className="flex items-start gap-2.5 rounded-xl border border-border bg-background/70 px-3.5 py-3 text-sm leading-5 text-muted-foreground"
      >
        <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
        <span>{children}</span>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm leading-5 text-red-700 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
    >
      <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  copy,
  action,
  className = "",
}: {
  icon: ReactNode;
  title: string;
  copy: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`surface-card flex flex-col items-center px-6 py-12 text-center sm:px-10 ${className}`}
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-background text-accent">
        {icon}
      </span>
      <h2 className="mt-4 font-display text-xl tracking-[-0.015em] text-foreground">
        {title}
      </h2>
      <p className="mt-1.5 max-w-md text-sm leading-6 text-muted-foreground">
        {copy}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Spinner({
  className = "h-4 w-4",
}: {
  className?: string;
}) {
  return (
    <LoaderIcon
      className={`${className} animate-spin`}
      aria-hidden="true"
    />
  );
}

export function Skeleton({
  className = "",
}: {
  className?: string;
}) {
  return (
    <div
      className={`animate-pulse rounded-xl bg-muted ${className}`}
      aria-hidden="true"
    />
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
}) {
  useEffect(() => {
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const maxWidth =
    size === "sm"
      ? "max-w-md"
      : size === "lg"
        ? "max-w-2xl"
        : "max-w-lg";

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Close dialog"
        onClick={onClose}
        className="animate-fade-in absolute inset-0 bg-black/50 backdrop-blur-sm"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`animate-rise relative flex max-h-[92vh] w-full ${maxWidth} flex-col overflow-hidden rounded-t-3xl border border-border bg-card text-card-foreground shadow-[var(--shadow-lift)] sm:rounded-3xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="font-display text-xl tracking-[-0.015em] text-foreground">
              {title}
            </h2>
            {description ? (
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {children}
        </div>

        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-background/50 px-5 py-4 sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function WorkspaceGate({
  loading,
  error,
  hasOrg,
  children,
}: {
  loading: boolean;
  error: string | null;
  hasOrg: boolean;
  children: ReactNode;
}) {
  if (loading && !hasOrg) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (error && !hasOrg) {
    return (
      <ErrorBanner
        title="Workspace couldn't be loaded"
        message={error}
      />
    );
  }

  if (!hasOrg) {
    return (
      <EmptyState
        icon={<AlertCircleIcon className="h-5 w-5" />}
        title="No workspace selected"
        copy="Create or join an organization from the dashboard to start using this area."
      />
    );
  }

  return <>{children}</>;
}
