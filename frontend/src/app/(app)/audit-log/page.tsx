"use client";

import { useEffect, useMemo, useState } from "react";

import {
  Badge,
  ErrorBanner,
  EmptyState,
  InlineAlert,
  PageHeader,
  Skeleton,
  Spinner,
  WorkspaceGate,
  type BadgeTone,
} from "@/components/app-ui";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  RefreshIcon,
  ScrollTextIcon,
  ShieldCheckIcon,
} from "@/components/icons";
import { useOrg } from "@/components/org-provider";
import { Select } from "@/components/select";
import { apiFetch } from "@/lib/api";
import {
  collectionVisibilityLabels,
  membershipRoleLabels,
  type CollectionVisibility,
} from "@/lib/documents";
import {
  errorMessage,
  formatDateTime,
  formatRelative,
  titleCase,
} from "@/lib/format";

type AuditLogRecord = {
  id: string;
  orgId: string;
  actorUserId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  requestId: string | null;
  ip: string | null;
  userAgent: string | null;
  metadata: unknown;
  createdAt: string;
  actor: {
    id: string;
    email: string;
    displayName: string;
  } | null;
};

type AuditLogResponse = {
  logs: AuditLogRecord[];
  total: number;
  limit: number;
  offset: number;
};

type MemberOption = {
  userId: string;
  displayName: string;
  email: string;
};

type Filters = {
  action: string;
  actorUserId: string;
  targetType: string;
  targetId: string;
  from: string;
  to: string;
};

const PAGE_SIZE = 25;

const EMPTY_FILTERS: Filters = {
  action: "",
  actorUserId: "",
  targetType: "",
  targetId: "",
  from: "",
  to: "",
};

const ACTION_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "auth.login_succeeded", label: "Login succeeded" },
  { value: "auth.login_failed", label: "Login failed" },
  { value: "auth.logout", label: "Logout" },
  { value: "auth.refresh_succeeded", label: "Session refreshed" },
  {
    value: "auth.refresh_reuse_detected",
    label: "Refresh token reuse detected",
  },
  { value: "user.registered", label: "User registered" },
  { value: "user.email_verified", label: "Email verified" },
  { value: "user.password_reset", label: "Password reset" },
  {
    value: "user.password_reset_requested",
    label: "Password reset requested",
  },
  { value: "user.verification_resent", label: "Verification resent" },
  { value: "organization.created", label: "Organization created" },
  { value: "organization.updated", label: "Organization updated" },
  { value: "organization.suspended", label: "Organization suspended" },
  {
    value: "organization.unsuspended",
    label: "Organization unsuspended",
  },
  { value: "member.role_updated", label: "Member role updated" },
  { value: "member.removed", label: "Member removed" },
  { value: "member.left", label: "Member left" },
  { value: "invitation.created", label: "Invitation created" },
  { value: "invitation.revoked", label: "Invitation revoked" },
  { value: "invitation.accepted", label: "Invitation accepted" },
  { value: "collection.created", label: "Collection created" },
  { value: "collection.updated", label: "Collection updated" },
  { value: "collection.archived", label: "Collection archived" },
  {
    value: "collection.member_added",
    label: "Collection member added",
  },
  {
    value: "collection.member_removed",
    label: "Collection member removed",
  },
  { value: "document.uploaded", label: "Document uploaded" },
  {
    value: "document.version_uploaded",
    label: "Document version uploaded",
  },
  {
    value: "document.version_activated",
    label: "Document version activated",
  },
  {
    value: "document.permissions_updated",
    label: "Document permissions updated",
  },
  { value: "document.updated", label: "Document updated" },
  { value: "document.deleted", label: "Document deleted" },
  { value: "document.downloaded", label: "Document downloaded" },
  { value: "conversation.created", label: "Conversation created" },
  { value: "conversation.renamed", label: "Conversation renamed" },
  { value: "conversation.deleted", label: "Conversation deleted" },
  { value: "chat.asked", label: "Question asked" },
];

const ACTION_LABELS = new Map(
  ACTION_OPTIONS.map((option) => [option.value, option.label])
);

const TARGET_TYPE_OPTIONS = [
  "collection",
  "conversation",
  "document",
  "invitation",
  "organization",
  "refresh_session",
  "user",
];

function actionLabel(action: string): string {
  return (
    ACTION_LABELS.get(action) ??
    titleCase(action.replace(/\./g, " "))
  );
}

function actionTone(action: string): BadgeTone {
  if (
    /(failed|reuse|revoked|deleted|removed|archived|suspended)/.test(
      action
    )
  ) {
    return "danger";
  }

  if (action.startsWith("auth.") || action.startsWith("user.")) {
    return "neutral";
  }

  if (
    action.startsWith("member.") ||
    action.startsWith("invitation.") ||
    action.startsWith("organization.")
  ) {
    return "accent";
  }

  if (action.startsWith("collection.")) {
    return "sage";
  }

  return "gold";
}

function targetSummary(
  targetType: string | null,
  targetId: string | null
): string {
  if (!targetType && !targetId) {
    return "—";
  }

  if (!targetId) {
    return titleCase(targetType ?? "");
  }

  return titleCase(targetType ?? "target");
}

function isMeaningfulMetadata(metadata: unknown): boolean {
  if (
    metadata === null ||
    metadata === undefined ||
    typeof metadata !== "object"
  ) {
    return false;
  }

  return Object.keys(metadata as Record<string, unknown>).length > 0;
}

function describeMetadata(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") {
    return null;
  }

  const record = metadata as Record<string, unknown>;
  const role = record.role;

  if (typeof role === "string" && role in membershipRoleLabels) {
    return `Role: ${
      membershipRoleLabels[
        role as keyof typeof membershipRoleLabels
      ]
    }`;
  }

  const visibility = record.visibility;

  if (
    typeof visibility === "string" &&
    visibility in collectionVisibilityLabels
  ) {
    return `Visibility: ${
      collectionVisibilityLabels[
        visibility as CollectionVisibility
      ]
    }`;
  }

  return null;
}

function AuditLogWorkspace({
  orgId,
  isAdmin,
}: {
  orgId: string;
  isAdmin: boolean;
}) {
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [applied, setApplied] =
    useState<Filters>(EMPTY_FILTERS);
  const [offset, setOffset] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(isAdmin);
  const [error, setError] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);

  const [members, setMembers] = useState<MemberOption[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(
    null
  );
  const [filterError, setFilterError] = useState<string | null>(
    null
  );

  useEffect(() => {
    if (!isAdmin) {
      return;
    }

    let active = true;

    apiFetch<{
      members: Array<{
        userId: string;
        user: { displayName: string; email: string };
      }>;
    }>(`/organizations/${orgId}/members`)
      .then((result) => {
        if (active) {
          setMembers(
            result.members.map((entry) => ({
              userId: entry.userId,
              displayName: entry.user.displayName,
              email: entry.user.email,
            }))
          );
        }
      })
      .catch(() => {
        // Actor filter simply stays limited to "Anyone" if the
        // directory can't be loaded; the log itself is unaffected.
      });

    return () => {
      active = false;
    };
  }, [orgId, isAdmin]);

  useEffect(() => {
    if (!isAdmin) {
      void Promise.resolve().then(() => {
        setLogs([]);
        setTotal(0);
        setLoading(false);
        setError(null);
        setDenied(true);
      });
      return;
    }

    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        setLoading(true);
        setError(null);
      }
    });

    const params = new URLSearchParams();
    params.set("orgId", orgId);
    params.set("limit", String(PAGE_SIZE));
    params.set("offset", String(offset));

    if (applied.action) {
      params.set("action", applied.action);
    }

    if (applied.actorUserId) {
      params.set("actorUserId", applied.actorUserId);
    }

    if (applied.targetType) {
      params.set("targetType", applied.targetType);
    }

    if (applied.targetId.trim()) {
      params.set("targetId", applied.targetId.trim());
    }

    if (applied.from) {
      const parsed = new Date(`${applied.from}T00:00:00`);
      if (!Number.isNaN(parsed.getTime())) {
        params.set("from", parsed.toISOString());
      }
    }

    if (applied.to) {
      const parsed = new Date(`${applied.to}T23:59:59.999`);
      if (!Number.isNaN(parsed.getTime())) {
        params.set("to", parsed.toISOString());
      }
    }

    apiFetch<AuditLogResponse>(
      `/audit-logs?${params.toString()}`
    )
      .then((result) => {
        if (!active) {
          return;
        }

        setLogs(result.logs);
        setTotal(result.total);
        setDenied(false);
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }

        if (
          err instanceof Error &&
          "status" in err &&
          (err as { status?: number }).status === 403
        ) {
          setDenied(true);
          setError(null);
          return;
        }

        setError(
          errorMessage(
            err,
            "We couldn't load the audit log right now. Please try again."
          )
        );
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [orgId, isAdmin, applied, offset, reloadKey]);

  const activeFilterCount = useMemo(
    () =>
      Object.values(applied).filter(
        (value) => value.trim().length > 0
      ).length,
    [applied]
  );

  const rangeStart = total === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(offset + logs.length, total);
  const hasPrevious = offset > 0;
  const hasNext = offset + PAGE_SIZE < total;

  const applyFilters = () => {
    const fromValue = draft.from;
    const toValue = draft.to;

    if (
      fromValue &&
      toValue &&
      fromValue > toValue
    ) {
      setFilterError(
        "The start date must be on or before the end date."
      );
      return;
    }

    setFilterError(null);
    setExpandedId(null);
    setOffset(0);
    setApplied({ ...draft });
  };

  const clearFilters = () => {
    setFilterError(null);
    setDraft(EMPTY_FILTERS);
    setExpandedId(null);
    setOffset(0);
    setApplied(EMPTY_FILTERS);
  };

  const refresh = () => {
    setExpandedId(null);
    setReloadKey((value) => value + 1);
  };

  return (
    <div>
      <PageHeader
        eyebrow="Governance"
        title="Audit log"
        description="A tamper-evident timeline of who did what across this organization — sign-ins, membership changes, document activity, and questions asked."
        actions={
          <button
            type="button"
            onClick={refresh}
            disabled={loading || !isAdmin}
            className="btn-secondary"
          >
            <RefreshIcon
              className={`h-4 w-4 ${
                loading ? "animate-spin" : ""
              }`}
            />
            Refresh
          </button>
        }
      />

      {denied ? (
        <div className="mt-8">
          <EmptyState
            icon={<ShieldCheckIcon className="h-5 w-5" />}
            title="Audit log is for organization admins"
            copy="Only organization admins can review security and activity events for this workspace. Ask an admin if you need an export."
          />
        </div>
      ) : (
        <>
          <section className="surface-card mt-6 min-w-0 p-4 sm:p-5">
            <form
              className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6"
              onSubmit={(event) => {
                event.preventDefault();
                applyFilters();
              }}
            >
              <div className="min-w-0 xl:col-span-2">
                <label
                  htmlFor="audit-action"
                  className="field-label"
                >
                  Action
                </label>
                <Select
                  id="audit-action"
                  value={draft.action}
                  onChange={(next) =>
                    setDraft((previous) => ({
                      ...previous,
                      action: next,
                    }))
                  }
                  size="sm"
                  className="mt-1.5"
                  options={[
                    { value: "", label: "All actions" },
                    ...ACTION_OPTIONS.map((option) => ({
                      value: option.value,
                      label: option.label,
                    })),
                  ]}
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="audit-actor"
                  className="field-label"
                >
                  Actor
                </label>
                <Select
                  id="audit-actor"
                  value={draft.actorUserId}
                  onChange={(next) =>
                    setDraft((previous) => ({
                      ...previous,
                      actorUserId: next,
                    }))
                  }
                  size="sm"
                  className="mt-1.5"
                  options={[
                    { value: "", label: "Anyone" },
                    ...members.map((member) => ({
                      value: member.userId,
                      label: member.displayName,
                    })),
                  ]}
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="audit-target-type"
                  className="field-label"
                >
                  Target type
                </label>
                <Select
                  id="audit-target-type"
                  value={draft.targetType}
                  onChange={(next) =>
                    setDraft((previous) => ({
                      ...previous,
                      targetType: next,
                    }))
                  }
                  size="sm"
                  className="mt-1.5"
                  options={[
                    { value: "", label: "Any target" },
                    ...TARGET_TYPE_OPTIONS.map((type) => ({
                      value: type,
                      label: titleCase(type),
                    })),
                  ]}
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="audit-target-id"
                  className="field-label"
                >
                  Target ID
                </label>
                <input
                  id="audit-target-id"
                  value={draft.targetId}
                  onChange={(event) =>
                    setDraft((previous) => ({
                      ...previous,
                      targetId: event.target.value,
                    }))
                  }
                  placeholder="Exact identifier"
                  className="field-input mt-1.5 py-2 font-mono text-xs"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="audit-from"
                  className="field-label"
                >
                  From
                </label>
                <input
                  id="audit-from"
                  type="date"
                  value={draft.from}
                  onChange={(event) =>
                    setDraft((previous) => ({
                      ...previous,
                      from: event.target.value,
                    }))
                  }
                  className="field-input mt-1.5 py-2 text-xs"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="audit-to"
                  className="field-label"
                >
                  To
                </label>
                <input
                  id="audit-to"
                  type="date"
                  value={draft.to}
                  onChange={(event) =>
                    setDraft((previous) => ({
                      ...previous,
                      to: event.target.value,
                    }))
                  }
                  className="field-input mt-1.5 py-2 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:col-span-2 xl:col-span-6">
                <button
                  type="submit"
                  className="btn-primary py-2 text-xs"
                  disabled={loading}
                >
                  {loading ? (
                    <Spinner className="h-4 w-4" />
                  ) : null}
                  Apply filters
                </button>
                <button
                  type="button"
                  onClick={clearFilters}
                  disabled={
                    activeFilterCount === 0 &&
                    Object.values(draft).every(
                      (value) => !value
                    )
                  }
                  className="btn-secondary py-2 text-xs"
                >
                  Clear
                </button>
                <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                  {activeFilterCount === 0
                    ? "No filters active"
                    : `${activeFilterCount} ${
                        activeFilterCount === 1
                          ? "filter"
                          : "filters"
                      } active`}
                </span>
              </div>
            </form>

            {filterError ? (
              <div className="mt-3">
                <InlineAlert>{filterError}</InlineAlert>
              </div>
            ) : null}
          </section>

          <section className="surface-card mt-5 min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-accent">
                  <ScrollTextIcon className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                    Events
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {loading
                      ? "Loading audit events…"
                      : total === 0
                        ? "No events match the current filters"
                        : `Showing ${rangeStart}–${rangeEnd} of ${total.toLocaleString(
                            "en"
                          )} events, newest first`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={refresh}
                disabled={loading}
                className="btn-ghost px-3 py-2 text-xs"
              >
                <RefreshIcon
                  className={`h-4 w-4 ${
                    loading ? "animate-spin" : ""
                  }`}
                />
                Reload
              </button>
            </div>

            {error ? (
              <div className="p-5">
                <ErrorBanner
                  title="Audit log couldn't be loaded"
                  message={error}
                  onRetry={refresh}
                />
              </div>
            ) : loading && logs.length === 0 ? (
              <div className="space-y-3 p-5 sm:p-6">
                {[0, 1, 2, 3, 4].map((item) => (
                  <div
                    key={item}
                    className="flex items-center gap-3"
                  >
                    <Skeleton className="h-9 w-9 rounded-xl" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-48" />
                      <Skeleton className="h-3 w-64" />
                    </div>
                    <Skeleton className="h-6 w-20 rounded-full" />
                  </div>
                ))}
              </div>
            ) : logs.length === 0 ? (
              <div className="flex flex-col items-center px-5 py-12 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-background text-accent">
                  <ScrollTextIcon className="h-5 w-5" />
                </span>
                <p className="mt-4 font-display text-xl tracking-[-0.015em] text-foreground">
                  {activeFilterCount > 0
                    ? "No matching events"
                    : "No audit events yet"}
                </p>
                <p className="mt-1.5 max-w-md text-sm leading-6 text-muted-foreground">
                  {activeFilterCount > 0
                    ? "Try widening the date range, choosing a different action, or clearing the filters."
                    : "Activity in this organization will appear here as soon as members sign in, manage documents, or ask questions."}
                </p>
                {activeFilterCount > 0 ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="btn-secondary mt-4"
                  >
                    Clear filters
                  </button>
                ) : null}
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {logs.map((entry) => {
                  const expanded = expandedId === entry.id;
                  const hasMetadata = isMeaningfulMetadata(
                    entry.metadata
                  );
                  const metaHint = describeMetadata(
                    entry.metadata
                  );
                  const canExpand =
                    hasMetadata ||
                    Boolean(entry.requestId) ||
                    Boolean(entry.ip) ||
                    Boolean(entry.userAgent);

                  return (
                    <li key={entry.id}>
                      <div className="flex flex-col gap-3 px-5 py-4 sm:px-6 lg:flex-row lg:items-start lg:justify-between">
                        <div className="flex min-w-0 items-start gap-3">
                          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-accent">
                            <ClockIcon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge tone={actionTone(entry.action)}>
                                {actionLabel(entry.action)}
                              </Badge>
                              <span
                                className="font-mono text-[10px] text-muted-foreground"
                                title={entry.action}
                              >
                                {entry.action}
                              </span>
                            </div>
                            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                              <span className="font-medium text-foreground">
                                {entry.actor
                                  ? entry.actor.displayName
                                  : "System"}
                              </span>
                              {entry.actor ? (
                                <span>
                                  {" "}
                                  · {entry.actor.email}
                                </span>
                              ) : null}
                              {" "}·{" "}
                              {entry.targetType ||
                              entry.targetId
                                ? `${
                                    entry.targetType
                                      ? targetSummary(
                                          entry.targetType,
                                          entry.targetId
                                        )
                                      : "Target"
                                  }`
                                : "No target"}
                              {entry.targetId ? (
                                <span
                                  className="ml-1.5 font-mono text-[10px]"
                                  title={entry.targetId}
                                >
                                  {entry.targetId.length > 18
                                    ? `${entry.targetId.slice(
                                        0, 8
                                      )}…${entry.targetId.slice(-6)}`
                                    : entry.targetId}
                                </span>
                              ) : null}
                            </p>
                            {metaHint ? (
                              <p className="mt-1 text-[11px] text-muted-foreground">
                                {metaHint}
                              </p>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2 pl-12 lg:pl-0">
                          <span
                            className="font-mono text-[10px] text-muted-foreground"
                            title={formatDateTime(
                              entry.createdAt
                            )}
                          >
                            {formatRelative(entry.createdAt)}
                          </span>
                          {canExpand ? (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedId(
                                  expanded ? null : entry.id
                                )
                              }
                              aria-expanded={expanded}
                              aria-label={
                                expanded
                                  ? "Hide event details"
                                  : "Show event details"
                              }
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition hover:text-foreground"
                            >
                              {expanded ? (
                                <ChevronDownIcon className="h-4 w-4" />
                              ) : (
                                <ChevronRightIcon className="h-4 w-4" />
                              )}
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {expanded ? (
                        <div className="mx-5 mb-4 rounded-xl border border-border bg-background/55 px-4 py-3 sm:mx-6">
                          <dl className="grid gap-x-6 gap-y-2 text-[11px] sm:grid-cols-2 lg:grid-cols-3">
                            <div>
                              <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                                Timestamp
                              </dt>
                              <dd className="mt-0.5 text-foreground">
                                {formatDateTime(
                                  entry.createdAt
                                )}
                              </dd>
                            </div>
                            <div>
                              <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                                Event ID
                              </dt>
                              <dd
                                className="mt-0.5 truncate font-mono text-foreground"
                                title={entry.id}
                              >
                                {entry.id}
                              </dd>
                            </div>
                            <div>
                              <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                                Target ID
                              </dt>
                              <dd className="mt-0.5 break-all font-mono text-foreground">
                                {entry.targetId ?? "—"}
                              </dd>
                            </div>
                            <div>
                              <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                                Request ID
                              </dt>
                              <dd className="mt-0.5 break-all font-mono text-foreground">
                                {entry.requestId ?? "—"}
                              </dd>
                            </div>
                            <div>
                              <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                                IP address
                              </dt>
                              <dd className="mt-0.5 font-mono text-foreground">
                                {entry.ip ?? "—"}
                              </dd>
                            </div>
                            <div>
                              <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                                User agent
                              </dt>
                              <dd
                                className="mt-0.5 truncate text-foreground"
                                title={entry.userAgent ?? ""}
                              >
                                {entry.userAgent ?? "—"}
                              </dd>
                            </div>
                          </dl>

                          {hasMetadata ? (
                            <div className="mt-3 border-t border-border pt-3">
                              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                                Metadata
                              </p>
                              <pre className="mt-2 max-h-56 overflow-auto rounded-lg border border-border bg-card px-3 py-2.5 font-mono text-[11px] leading-5 text-foreground">
                                {JSON.stringify(
                                  entry.metadata,
                                  null,
                                  2
                                )}
                              </pre>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}

            {!error && total > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background/40 px-5 py-3.5 sm:px-6">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                  Page {Math.floor(offset / PAGE_SIZE) + 1} of{" "}
                  {Math.max(
                    1,
                    Math.ceil(total / PAGE_SIZE)
                  )}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setOffset((value) =>
                        Math.max(0, value - PAGE_SIZE)
                      )
                    }
                    disabled={!hasPrevious || loading}
                    className="btn-secondary py-2 text-xs"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setOffset((value) => value + PAGE_SIZE)
                    }
                    disabled={!hasNext || loading}
                    className="btn-secondary py-2 text-xs"
                  >
                    Next
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}

export default function AuditLogPage() {
  const { currentOrgId, current, loading, error } = useOrg();

  return (
    <WorkspaceGate
      loading={loading}
      error={error}
      hasOrg={Boolean(currentOrgId)}
    >
      {currentOrgId ? (
        <AuditLogWorkspace
          key={currentOrgId}
          orgId={currentOrgId}
          isAdmin={current?.role === "ORG_ADMIN"}
        />
      ) : null}
    </WorkspaceGate>
  );
}
