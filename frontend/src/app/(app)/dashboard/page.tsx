"use client";

import {
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";

import {
  Badge,
  ErrorBanner,
  InlineAlert,
  PageHeader,
  Skeleton,
  Spinner,
  type BadgeTone,
} from "@/components/app-ui";
import { useAuth } from "@/components/auth-provider";
import {
  AlertCircleIcon,
  ArrowUpRightIcon,
  BookOpenIcon,
  FileTextIcon,
  FolderIcon,
  MessageSquareIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  TargetIcon,
  UploadIcon,
  UsersIcon,
} from "@/components/icons";
import { BrandMark } from "@/components/logo";
import {
  CollectionPieChart,
  type CollectionPieDatum,
} from "@/components/collection-pie-chart";
import { useOrg } from "@/components/org-provider";
import type { OrganizationMembership } from "@/components/org-provider";
import {
  ParticleBarChart,
  type ParticleBarDatum,
} from "@/components/particle-bar-chart";
import { apiFetch, ApiError } from "@/lib/api";
import {
  collectionVisibilityLabels,
  membershipRoleLabels,
  type CollectionRecord,
  type DocumentRecord,
  type DocumentStatus,
  type OrgMemberRecord,
} from "@/lib/documents";
import {
  errorMessage,
  formatBytes,
  formatDate,
  formatMs,
  formatNumber,
  formatPercent,
  formatRelative,
  formatUsd,
} from "@/lib/format";

type QueueDepth = {
  available: boolean;
  waiting: number;
  active: number;
  delayed: number;
  total: number;
  truncated: boolean;
};

type OverviewResponse = {
  generatedAt: string;
  scope: { kind: string; collectionIds: string[] | null };
  range: { days: number; from: string; to: string };
  documents: {
    total: number;
    indexed: number;
    indexedPercent: number;
    lowText: number;
    failed: number;
    processing: number;
  };
  storage: { usedBytes: number };
  questions: {
    total: number;
    perDay: number;
    abstained: number;
    abstentionRate: number;
  };
  latency: {
    p50Ms: number | null;
    p95Ms: number | null;
    averageMs: number | null;
    sampleCount: number;
  };
  ingestion: {
    queueDepth: QueueDepth;
    failedVersions: number;
    failuresByReason: Array<{ reason: string; count: number }>;
    slowestDocuments: Array<{
      documentId: string;
      title: string;
      versionId: string;
      versionNumber: number;
      durationMs: number;
      pageCount: number | null;
      chunkCount: number | null;
      status: string;
    }>;
  };
};

type UsageBucket = {
  requests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
};

type UsageResponse = {
  generatedAt: string;
  currency: string;
  perUserAvailable: boolean;
  totals: UsageBucket;
  daily: Array<UsageBucket & { date: string }>;
  byModel: Array<UsageBucket & { model: string | null }>;
  byUser: Array<
    UsageBucket & {
      userId: string;
      email: string;
      displayName: string;
    }
  >;
};

type ConversationRecord = {
  id: string;
  orgId: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

type AuditLogRecord = {
  id: string;
  orgId: string;
  actorUserId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: unknown;
  createdAt: string;
  actor: {
    id: string;
    email: string;
    displayName: string;
  } | null;
};

type DocumentsResponse = {
  documents: DocumentRecord[];
  total: number;
  limit: number;
  offset: number;
};

type CollectionsResponse = {
  collections: CollectionRecord[];
};

type ConversationsResponse = {
  conversations: ConversationRecord[];
  total: number;
};

type MembersResponse = {
  members: OrgMemberRecord[];
};

type AuditLogsResponse = {
  logs: AuditLogRecord[];
  total: number;
  limit: number;
  offset: number;
};

type DashboardData = {
  documents: DocumentRecord[];
  documentsTotal: number;
  collections: CollectionRecord[];
  conversations: ConversationRecord[];
  conversationsTotal: number;
  overview: OverviewResponse | null;
  usage: UsageResponse | null;
  members: OrgMemberRecord[] | null;
  auditLogs: AuditLogRecord[] | null;
  auditTotal: number;
};

const WINDOW_DAYS = 14;

const DOCUMENT_STATUS_META: Record<
  DocumentStatus,
  { label: string; tone: BadgeTone }
> = {
  UPLOADED: { label: "Uploaded", tone: "neutral" },
  QUEUED: { label: "Queued", tone: "neutral" },
  PROCESSING: { label: "Processing", tone: "accent" },
  INDEXED: { label: "Indexed", tone: "sage" },
  INDEXED_LOW_TEXT: { label: "Low text", tone: "gold" },
  FAILED: { label: "Failed", tone: "danger" },
  SUPERSEDED: { label: "Superseded", tone: "neutral" },
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  "user.registered": "registered an account",
  "user.email_verified": "verified their email",
  "user.password_reset": "reset their password",
  "user.password_reset_requested": "requested a password reset",
  "user.profile_updated": "updated their profile",
  "auth.login_succeeded": "signed in",
  "auth.login_failed": "had a failed sign-in",
  "auth.logout": "signed out",
  "organization.created": "created the organization",
  "organization.updated": "updated organization settings",
  "organization.suspended": "suspended the organization",
  "organization.unsuspended": "restored the organization",
  "member.role_updated": "changed a member role",
  "member.removed": "removed a member",
  "member.left": "left the organization",
  "invitation.created": "sent an invitation",
  "invitation.revoked": "revoked an invitation",
  "invitation.accepted": "accepted an invitation",
  "collection.created": "created a collection",
  "collection.updated": "updated a collection",
  "collection.archived": "archived a collection",
  "collection.member_added": "added a collection member",
  "collection.member_removed": "removed a collection member",
  "document.uploaded": "uploaded a document",
  "document.version_uploaded": "uploaded a new version",
  "document.version_activated": "activated a document version",
  "document.permissions_updated": "updated document permissions",
  "document.updated": "updated a document",
  "document.deleted": "deleted a document",
};

function titleCase(value: string): string {
  return value
    .replace(/[._-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function humanizeTarget(targetType: string | null): string {
  if (!targetType) {
    return "Workspace";
  }

  return titleCase(targetType);
}

function formatDayKey(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00Z`);

  if (Number.isNaN(date.getTime())) {
    return dateKey;
  }

  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function localDayKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function lastLocalDays(count: number): string[] {
  const days: string[] = [];
  const today = new Date();

  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const day = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - offset,
      12
    );
    days.push(localDayKey(day));
  }

  return days;
}

function buildUsageChart(
  usage: UsageResponse | null
): ParticleBarDatum[] {
  if (!usage || usage.daily.length === 0) {
    return [];
  }

  return usage.daily.map((entry) => {
    const label = formatDayKey(entry.date);

    return {
      label,
      shortLabel: label,
      value: entry.requests,
      tooltip: `${formatNumber(entry.totalTokens)} tokens · ${formatUsd(
        entry.estimatedCostUsd
      )}`,
    };
  });
}

function buildCollectionPieData(
  documents: DocumentRecord[]
): CollectionPieDatum[] {
  const counts = new Map<string, number>();

  for (const document of documents) {
    const name = document.collection?.name ?? "Unfiled";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  const sorted = [...counts.entries()].sort(
    (first, second) =>
      second[1] - first[1] || first[0].localeCompare(second[0])
  );

  if (sorted.length === 0) {
    return [];
  }

  const top = sorted.slice(0, 6);
  const remaining = sorted
    .slice(6)
    .reduce((sum, [, count]) => sum + count, 0);
  const entries: Array<[string, number]> =
    remaining > 0 ? [...top, ["Other collections", remaining]] : top;

  return entries.map(([name, count]) => ({
    label: name,
    value: count,
    tooltip: `${formatNumber(count)} ${
      count === 1 ? "document" : "documents"
    }`,
  }));
}

function buildConversationChart(
  conversations: ConversationRecord[]
): ParticleBarDatum[] {
  if (conversations.length === 0) {
    return [];
  }

  const days = lastLocalDays(WINDOW_DAYS);
  const counts = new Map(days.map((day) => [day, 0]));

  for (const conversation of conversations) {
    const date = new Date(conversation.updatedAt);

    if (Number.isNaN(date.getTime())) {
      continue;
    }

    const key = localDayKey(date);

    if (counts.has(key)) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }

  return days.map((key) => {
    const date = new Date(`${key}T12:00:00`);
    const label = new Intl.DateTimeFormat("en", {
      month: "short",
      day: "numeric",
    }).format(date);
    const count = counts.get(key) ?? 0;

    return {
      label,
      shortLabel: label,
      value: count,
      tooltip:
        count === 0
          ? "No conversation updates"
          : `${count} ${
              count === 1 ? "conversation" : "conversations"
            } updated`,
    };
  });
}

function documentStatus(document: DocumentRecord): DocumentStatus {
  return document.activeVersion?.status ?? "UPLOADED";
}

function statusMeta(document: DocumentRecord): {
  label: string;
  tone: BadgeTone;
} {
  return DOCUMENT_STATUS_META[documentStatus(document)];
}

function isReadyToCite(document: DocumentRecord): boolean {
  const status = documentStatus(document);
  return status === "INDEXED" || status === "INDEXED_LOW_TEXT";
}

function isInProgress(document: DocumentRecord): boolean {
  const status = documentStatus(document);
  return (
    status === "UPLOADED" ||
    status === "QUEUED" ||
    status === "PROCESSING"
  );
}

function sortByUpdated<T extends { updatedAt: string }>(
  records: T[]
): T[] {
  return [...records].sort(
    (first, second) =>
      new Date(second.updatedAt).getTime() -
      new Date(first.updatedAt).getTime()
  );
}

function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "accent",
}: {
  label: string;
  value: string;
  hint: string;
  icon: typeof FileTextIcon;
  tone?: "accent" | "sage" | "gold";
}) {
  const toneClasses = {
    accent: "border-accent/20 bg-accent-soft text-accent",
    sage: "border-sage/25 bg-sage/10 text-sage",
    gold: "border-gold/25 bg-gold/10 text-gold",
  } as const;
  const glowClasses = {
    accent: "bg-accent/15",
    sage: "bg-sage/15",
    gold: "bg-gold/15",
  } as const;

  return (
    <article
      data-kpi-card
      className="surface-card relative min-w-0 overflow-hidden p-5"
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -right-9 -top-10 h-28 w-28 rounded-full blur-2xl ${glowClasses[tone]}`}
      />
      <div className="relative flex items-start justify-between gap-3">
        <p className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
          {label}
        </p>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${toneClasses[tone]}`}
        >
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className="relative mt-4 font-display text-[2.05rem] leading-none tracking-[-0.025em] text-foreground">
        {value}
      </p>
      <p className="relative mt-2.5 text-xs leading-5 text-muted-foreground">
        {hint}
      </p>
    </article>
  );
}

function DashboardPanel({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      data-dashboard-panel
      className={`surface-card min-w-0 overflow-hidden ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-1 max-w-xl text-xs leading-5 text-muted-foreground">
              {subtitle}
            </p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div className="px-5 pb-5 sm:px-6">{children}</div>
    </section>
  );
}

function CoverageRing({
  percent,
  label,
  tone = "sage",
}: {
  percent: number;
  label: string;
  tone?: "accent" | "sage";
}) {
  const safePercent = Math.max(0, Math.min(100, percent));
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const dash = (safePercent / 100) * circumference;
  const stroke = tone === "accent" ? "var(--accent)" : "var(--sage)";

  return (
    <div
      data-coverage-ring
      role="img"
      aria-label={`${label}: ${formatPercent(safePercent, 0)}`}
      className="relative h-32 w-32 shrink-0"
    >
      <svg viewBox="0 0 96 96" className="h-full w-full">
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke="var(--border)"
          strokeWidth="7"
        />
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference}`}
          transform="rotate(-90 48 48)"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-2xl leading-none tracking-[-0.02em] text-foreground">
          {formatPercent(safePercent, 0)}
        </span>
        <span className="mt-1.5 max-w-[5.5rem] text-center font-mono text-[9px] uppercase leading-3 tracking-[0.12em] text-muted-foreground">
          {label}
        </span>
      </div>
    </div>
  );
}

function DetailRow({
  label,
  value,
  hint,
  warn = false,
}: {
  label: string;
  value: string;
  hint?: string;
  warn?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        {hint ? (
          <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground/80">
            {hint}
          </p>
        ) : null}
      </div>
      <dd
        className={`shrink-0 text-right text-xs font-semibold ${
          warn ? "text-gold" : "text-foreground"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

function PanelEmpty({
  icon: Icon,
  title,
  copy,
  action,
}: {
  icon: typeof FileTextIcon;
  title: string;
  copy: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-background/40 px-5 py-8 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-accent">
        <Icon className="h-4 w-4" />
      </span>
      <p className="mt-3 text-sm font-medium text-foreground">
        {title}
      </p>
      <p className="mt-1 max-w-xs text-xs leading-5 text-muted-foreground">
        {copy}
      </p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

function TextLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 text-xs font-medium text-accent transition hover:gap-1.5 hover:underline"
    >
      {children}
      <ArrowUpRightIcon className="h-3.5 w-3.5" />
    </Link>
  );
}

function DocumentList({
  documents,
  emptyTitle,
  emptyCopy,
  emptyAction,
}: {
  documents: DocumentRecord[];
  emptyTitle: string;
  emptyCopy: string;
  emptyAction?: ReactNode;
}) {
  if (documents.length === 0) {
    return (
      <PanelEmpty
        icon={FileTextIcon}
        title={emptyTitle}
        copy={emptyCopy}
        action={emptyAction}
      />
    );
  }

  return (
    <ul className="-mx-2 divide-y divide-border/70">
      {documents.map((document) => {
        const meta = statusMeta(document);

        return (
          <li key={document.id} className="min-w-0">
            <Link
              href={`/documents/${document.id}`}
              className="group -mx-0 flex min-w-0 items-start gap-3 rounded-xl px-2 py-3 transition hover:bg-muted/55"
            >
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-accent">
                <FileTextIcon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className="truncate text-sm font-medium text-foreground transition group-hover:text-accent"
                  title={document.title}
                >
                  {document.title}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                  {document.collection?.name ?? "Unfiled"} ·{" "}
                  {formatRelative(document.updatedAt)}
                </p>
              </div>
              <Badge tone={meta.tone} className="mt-0.5">
                {meta.label}
              </Badge>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ConversationList({
  conversations,
  emptyTitle,
  emptyCopy,
}: {
  conversations: ConversationRecord[];
  emptyTitle: string;
  emptyCopy: string;
}) {
  if (conversations.length === 0) {
    return (
      <PanelEmpty
        icon={MessageSquareIcon}
        title={emptyTitle}
        copy={emptyCopy}
        action={
          <Link href="/chat" className="btn-primary">
            <MessageSquareIcon className="h-4 w-4" />
            Open chat
          </Link>
        }
      />
    );
  }

  return (
    <ul className="-mx-2 divide-y divide-border/70">
      {conversations.map((conversation) => (
        <li key={conversation.id} className="min-w-0">
          <Link
            href="/chat"
            className="group flex min-w-0 items-center gap-3 rounded-xl px-2 py-3 transition hover:bg-muted/55"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-sage">
              <MessageSquareIcon className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p
                className="truncate text-sm font-medium text-foreground transition group-hover:text-accent"
                title={conversation.title}
              >
                {conversation.title || "Untitled conversation"}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                Updated {formatRelative(conversation.updatedAt)} ·
                Started {formatDate(conversation.createdAt)}
              </p>
            </div>
            <ArrowUpRightIcon className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:text-accent" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function AuditDot({ action }: { action: string }) {
  const tone = /(failed|removed|revoked|deleted|suspended)/.test(action)
    ? "bg-red-500"
    : action.startsWith("collection.") ||
        action.startsWith("document.")
      ? "bg-sage"
      : action.startsWith("member.") ||
          action.startsWith("invitation.") ||
          action.startsWith("organization.")
        ? "bg-accent"
        : "bg-gold";

  return (
    <span
      aria-hidden="true"
      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${tone}`}
    />
  );
}

function AuditActivity({
  logs,
  total,
}: {
  logs: AuditLogRecord[];
  total: number;
}) {
  if (logs.length === 0) {
    return (
      <PanelEmpty
        icon={RefreshIcon}
        title="No activity logged yet"
        copy="Uploads, permission changes, and member updates will appear here as your team works."
      />
    );
  }

  return (
    <>
      <ol className="-mx-1 divide-y divide-border/70">
        {logs.map((log) => {
          const actor = log.actor?.displayName ?? "System";
          const action =
            AUDIT_ACTION_LABELS[log.action] ?? titleCase(log.action);

          return (
            <li
              key={log.id}
              className="flex min-w-0 items-start gap-3 px-1 py-3"
            >
              <AuditDot action={log.action} />
              <div className="min-w-0 flex-1">
                <p className="text-xs leading-5 text-foreground">
                  <span className="font-semibold">{actor}</span>{" "}
                  <span className="text-muted-foreground">{action}</span>
                </p>
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                  {humanizeTarget(log.targetType)} ·{" "}
                  {formatRelative(log.createdAt)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
        <span>{formatNumber(total)} total events</span>
        <span>Latest {logs.length} shown</span>
      </div>
    </>
  );
}

function DashboardSkeleton() {
  return (
    <>
      <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <Skeleton key={item} className="h-[9.75rem] w-full rounded-[1.25rem]" />
        ))}
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.68fr)_minmax(0,1fr)]">
        <Skeleton className="h-[35rem] w-full rounded-[1.25rem]" />
        <Skeleton className="h-[35rem] w-full rounded-[1.25rem]" />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.68fr)_minmax(0,1fr)]">
        <Skeleton className="h-[26rem] w-full rounded-[1.25rem]" />
        <Skeleton className="h-[26rem] w-full rounded-[1.25rem]" />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-[17rem] w-full rounded-[1.25rem]" />
        <Skeleton className="h-[17rem] w-full rounded-[1.25rem]" />
      </div>
    </>
  );
}

function DashboardWorkspace({
  membership,
}: {
  membership: OrganizationMembership;
}) {
  const { organization, role } = membership;
  const { user } = useAuth();

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const orgId = organization.id;
  const roleLabel = membershipRoleLabels[role];

  useEffect(() => {
    let active = true;
    const base = `/organizations/${orgId}`;
    const analyticsQuery = `orgId=${encodeURIComponent(orgId)}&days=${WINDOW_DAYS}`;

    Promise.all([
      apiFetch<DocumentsResponse>(
        `${base}/documents?limit=100`
      ),
      apiFetch<CollectionsResponse>(`${base}/collections`),
      apiFetch<ConversationsResponse>(
        `/conversations?orgId=${encodeURIComponent(orgId)}&limit=100`
      ),
      role === "EMPLOYEE"
        ? Promise.resolve(null)
        : apiFetch<OverviewResponse>(
            `/analytics/overview?${analyticsQuery}`
          ),
      role === "EMPLOYEE"
        ? Promise.resolve(null)
        : apiFetch<UsageResponse>(
            `/analytics/usage?${analyticsQuery}`
          ),
      role === "ORG_ADMIN"
        ? apiFetch<MembersResponse>(`${base}/members`)
        : Promise.resolve(null),
      role === "ORG_ADMIN"
        ? apiFetch<AuditLogsResponse>(
            `/audit-logs?orgId=${encodeURIComponent(orgId)}&limit=4`
          )
        : Promise.resolve(null),
    ])
      .then(
        ([
          documentsResponse,
          collectionsResponse,
          conversationsResponse,
          overview,
          usage,
          membersResponse,
          auditResponse,
        ]) => {
          if (!active) {
            return;
          }

          setData({
            documents: documentsResponse.documents,
            documentsTotal: documentsResponse.total,
            collections: collectionsResponse.collections,
            conversations: conversationsResponse.conversations,
            conversationsTotal: conversationsResponse.total,
            overview,
            usage,
            members: membersResponse?.members ?? null,
            auditLogs: auditResponse?.logs ?? null,
            auditTotal: auditResponse?.total ?? 0,
          });
          setLoadError(null);
          setLoading(false);
        }
      )
      .catch((err: unknown) => {
        if (!active) {
          return;
        }

        setLoadError(
          errorMessage(
            err,
            "We couldn't load your dashboard. Please try again."
          )
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [orgId, role, reloadKey]);

  function refreshDashboard() {
    setLoading(true);
    setReloadKey((value) => value + 1);
  }

  const firstName =
    user?.displayName.trim().split(/\s+/)[0] ?? "there";

  const roleDescription =
    role === "ORG_ADMIN"
      ? `Here's the live pulse of ${organization.name}: answer volume, library health, and the latest workspace activity.`
      : role === "MANAGER"
        ? `Here's how your collections and the shared library are performing across ${organization.name}.`
        : `Here's your reading list and conversation rhythm in ${organization.name}.`;

  const quickActions =
    role === "ORG_ADMIN" ? (
      <>
        <Link href="/documents" className="btn-primary">
          <UploadIcon className="h-4 w-4" />
          Upload document
        </Link>
        <Link href="/chat" className="btn-secondary">
          <MessageSquareIcon className="h-4 w-4" />
          Ask in chat
        </Link>
      </>
    ) : role === "MANAGER" ? (
      <>
        <Link href="/documents" className="btn-primary">
          <UploadIcon className="h-4 w-4" />
          Upload document
        </Link>
        <Link href="/collections" className="btn-secondary">
          <PlusIcon className="h-4 w-4" />
          New collection
        </Link>
        <Link href="/chat" className="btn-secondary">
          <MessageSquareIcon className="h-4 w-4" />
          Ask in chat
        </Link>
      </>
    ) : (
      <>
        <Link href="/chat" className="btn-primary">
          <MessageSquareIcon className="h-4 w-4" />
          Ask in chat
        </Link>
        <Link href="/search" className="btn-secondary">
          <SearchIcon className="h-4 w-4" />
          Search library
        </Link>
      </>
    );

  return (
    <div data-dashboard-role={role}>
      <PageHeader
        eyebrow={`${organization.name} · ${roleLabel}`}
        title={
          <>
            Welcome back,{" "}
            <span className="text-accent">{firstName}.</span>
          </>
        }
        description={roleDescription}
        actions={
          <>
            {quickActions}
            <button
              type="button"
              onClick={refreshDashboard}
              disabled={loading}
              className="btn-secondary"
              aria-label="Refresh dashboard"
              title="Refresh dashboard"
            >
              <RefreshIcon
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </>
        }
      />

      {organization.suspendedAt ? (
        <div className="mt-5">
          <InlineAlert tone="info">
            This workspace was suspended on{" "}
            {formatDate(organization.suspendedAt)}. Analytics and
            uploads may be unavailable until a platform admin
            restores it.
          </InlineAlert>
        </div>
      ) : null}

      {loading && !data ? <DashboardSkeleton /> : null}

      {loadError && !data ? (
        <div className="mt-7">
          <ErrorBanner
            title="Dashboard couldn't be loaded"
            message={loadError}
            onRetry={refreshDashboard}
          />
        </div>
      ) : null}

      {loadError && data ? (
        <div className="mt-5">
          <ErrorBanner
            title="Couldn't refresh the dashboard"
            message={loadError}
            onRetry={refreshDashboard}
          />
        </div>
      ) : null}

      {data && !loadError ? (
        role === "ORG_ADMIN" ? (
          <AdminDashboard data={data} userId={user?.id ?? ""} />
        ) : role === "MANAGER" ? (
          <ManagerDashboard
            data={data}
            userId={user?.id ?? ""}
          />
        ) : (
          <EmployeeDashboard data={data} />
        )
      ) : null}
    </div>
  );
}

function ChartFooter({
  left,
  right,
}: {
  left: string;
  right: string;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
      <span>{left}</span>
      <span>{right}</span>
    </div>
  );
}

function AdminDashboard({
  data,
  userId,
}: {
  data: DashboardData;
  userId: string;
}) {
  const overview = data.overview;
  const usage = data.usage;
  const documents = data.documents;
  const recentDocuments = sortByUpdated(documents).slice(0, 4);
  const members = data.members ?? [];
  const auditLogs = data.auditLogs ?? [];

  const activeMembers = members.filter(
    (member) => member.user.isActive
  ).length;
  const adminCount = members.filter(
    (member) => member.role === "ORG_ADMIN"
  ).length;
  const managerCount = members.filter(
    (member) => member.role === "MANAGER"
  ).length;
  const employeeCount = members.filter(
    (member) => member.role === "EMPLOYEE"
  ).length;

  const orgVisibleCollections = data.collections.filter(
    (collection) => collection.visibility === "ORG"
  ).length;
  const restrictedCollections =
    data.collections.length - orgVisibleCollections;

  const usageSeries = buildUsageChart(usage);
  const collectionPie = buildCollectionPieData(documents);
  const totalRequests = usage?.totals.requests ?? 0;
  const peakRequests = usageSeries.reduce(
    (peak, entry) => Math.max(peak, entry.value),
    0
  );
  const activeTopContributors = [...(usage?.byUser ?? [])]
    .filter((entry) => entry.requests > 0)
    .sort((first, second) => second.requests - first.requests)
    .slice(0, 3);

  const queueDepth = overview?.ingestion.queueDepth;
  const queueTotal = queueDepth?.available
    ? queueDepth.total
    : queueDepth?.total ?? 0;

  return (
    <>
      <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Documents indexed"
          value={formatNumber(
            overview?.documents.indexed ??
              documents.filter(isReadyToCite).length
          )}
          hint={
            overview
              ? `${formatNumber(overview.documents.total)} total · ${formatNumber(overview.documents.lowText)} low-text · ${formatNumber(overview.documents.failed)} failed`
              : `${formatNumber(data.documentsTotal)} accessible in the library`
          }
          icon={FileTextIcon}
          tone="accent"
        />
        <KpiCard
          label="Questions · 14 days"
          value={formatNumber(
            overview?.questions.total ?? totalRequests
          )}
          hint={
            overview
              ? `${formatPercent(overview.questions.abstentionRate, 1)} abstained · ${overview.questions.perDay.toFixed(1)} per day`
              : "Answer volume across the workspace"
          }
          icon={MessageSquareIcon}
          tone="sage"
        />
        <KpiCard
          label="Workspace members"
          value={formatNumber(members.length)}
          hint={`${formatNumber(activeMembers)} active · ${adminCount} admin · ${managerCount} manager${managerCount === 1 ? "" : "s"} · ${employeeCount} employee${employeeCount === 1 ? "" : "s"}`}
          icon={UsersIcon}
          tone="gold"
        />
        <KpiCard
          label="Active collections"
          value={formatNumber(data.collections.length)}
          hint={`${orgVisibleCollections} org-wide · ${restrictedCollections} restricted`}
          icon={FolderIcon}
          tone="accent"
        />
      </div>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1.68fr)_minmax(0,1fr)]">
        <DashboardPanel
          title="Question volume"
          subtitle="Grounded answers requested across the organization over the last 14 days."
          action={<Badge tone="accent">14-day view</Badge>}
        >
          <ParticleBarChart
            data={usageSeries}
            height={402}
            tone="accent"
            valueNoun="answers"
            emptyLabel="No answers generated yet. Ask a question in Chat to start the trend."
            ariaLabel="Organization answer volume over the last 14 days"
          />
          <ChartFooter
            left={`Total ${formatNumber(totalRequests)} answers`}
            right={`Peak ${formatNumber(peakRequests)} in a day`}
          />
        </DashboardPanel>

        <DashboardPanel
          title="Workspace health"
          subtitle="Indexing coverage and pipeline signals across the whole organization."
        >
          {overview ? (
            <div className="space-y-4">
              <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-background/45 px-4 py-4 sm:flex-row">
                <CoverageRing
                  percent={overview.documents.indexedPercent}
                  label="Indexed"
                  tone="sage"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">
                    {formatNumber(overview.documents.indexed)} of{" "}
                    {formatNumber(overview.documents.total)} documents
                    are searchable.
                  </p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {overview.documents.processing > 0
                      ? `${formatNumber(overview.documents.processing)} still processing · `
                      : ""}
                    {formatNumber(overview.storage.usedBytes)} stored
                    across {formatNumber(data.collections.length)}{" "}
                    collections.
                  </p>
                </div>
              </div>
              <dl className="divide-y divide-border/70">
                <DetailRow
                  label="Indexing queue"
                  value={`${formatNumber(queueTotal)} queued`}
                  hint={
                    queueDepth?.available
                      ? `${formatNumber(queueDepth.active)} active · ${formatNumber(queueDepth.waiting)} waiting`
                      : "Queue depth is currently unavailable"
                  }
                />
                <DetailRow
                  label="Failed versions"
                  value={formatNumber(
                    overview.ingestion.failedVersions
                  )}
                  hint={
                    overview.ingestion.failedVersions > 0
                      ? "Review failed uploads in Documents"
                      : "No failed ingestion jobs"
                  }
                  warn={overview.ingestion.failedVersions > 0}
                />
                <DetailRow
                  label="Low-text documents"
                  value={formatNumber(overview.documents.lowText)}
                  hint="Indexed with limited extractable text"
                  warn={overview.documents.lowText > 0}
                />
                <DetailRow
                  label="p95 answer latency"
                  value={formatMs(overview.latency.p95Ms)}
                  hint={`${formatNumber(overview.latency.sampleCount)} latency samples`}
                />
                <DetailRow
                  label="Storage used"
                  value={formatBytes(overview.storage.usedBytes)}
                  hint="Source files and stored versions"
                />
              </dl>
            </div>
          ) : (
            <PanelEmpty
              icon={TargetIcon}
              title="Health metrics are unavailable"
              copy="Analytics didn't return overview data for this workspace."
            />
          )}
        </DashboardPanel>
      </div>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1.68fr)_minmax(0,1fr)]">
        <DashboardPanel
          title="Library by collection"
          subtitle={
            data.documentsTotal > documents.length
              ? `Document mix across your latest ${formatNumber(documents.length)} of ${formatNumber(data.documentsTotal)} documents.`
              : "How your accessible documents are distributed across active collections."
          }
          action={<TextLink href="/documents">All documents</TextLink>}
        >
          <CollectionPieChart
            data={collectionPie}
            valueNoun="documents"
            ariaLabel="Documents grouped by collection"
            emptyLabel="Upload a document to see your library take shape."
          />
          <ChartFooter
            left={`${formatNumber(documents.length)} documents charted`}
            right={`${formatNumber(data.collections.length)} active collections`}
          />
        </DashboardPanel>

        <DashboardPanel
          title="Recent activity"
          subtitle="Latest governance and library events."
          action={<TextLink href="/audit-log">View all</TextLink>}
        >
          <AuditActivity logs={auditLogs} total={data.auditTotal} />
        </DashboardPanel>
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <DashboardPanel
          title="Recently added documents"
          subtitle="The newest or most recently updated sources in your library."
          action={<TextLink href="/documents">Open library</TextLink>}
        >
          <DocumentList
            documents={recentDocuments}
            emptyTitle="Your library is empty"
            emptyCopy="Upload a PDF, DOCX, or text file to begin grounded search and answers."
            emptyAction={
              <Link href="/documents" className="btn-primary">
                <UploadIcon className="h-4 w-4" />
                Upload document
              </Link>
            }
          />
          <ChartFooter
            left={`${formatNumber(data.documentsTotal)} accessible documents`}
            right={`Showing ${recentDocuments.length} recent`}
          />
        </DashboardPanel>

        <DashboardPanel
          title="Team pulse"
          subtitle="Role mix and the people generating the most answers this period."
          action={<TextLink href="/members">Members</TextLink>}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              {
                label: "Admins",
                value: adminCount,
                tone: "accent" as const,
              },
              {
                label: "Managers",
                value: managerCount,
                tone: "sage" as const,
              },
              {
                label: "Employees",
                value: employeeCount,
                tone: "gold" as const,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-border bg-background/45 px-3.5 py-3"
              >
                <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                  {item.label}
                </p>
                <p className="mt-1.5 font-display text-2xl leading-none text-foreground">
                  {formatNumber(item.value)}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-2xl border border-border bg-background/45 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-semibold text-foreground">
                Most active answerers
              </p>
              <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                Last {WINDOW_DAYS} days
              </span>
            </div>
            {activeTopContributors.length === 0 ? (
              <p className="mt-2.5 text-xs leading-5 text-muted-foreground">
                {usage && !usage.perUserAvailable
                  ? "Per-member usage isn't available for this workspace."
                  : "No answers have been generated in this window yet."}
              </p>
            ) : (
              <ol className="mt-2.5 space-y-2.5">
                {activeTopContributors.map((contributor, index) => (
                  <li
                    key={contributor.userId}
                    className="flex min-w-0 items-center gap-3"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-foreground font-mono text-[10px] font-semibold text-background">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-foreground">
                        {contributor.displayName || contributor.email}
                        {contributor.userId === userId ? " (you)" : ""}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {formatNumber(contributor.totalTokens)} tokens
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-semibold text-foreground">
                      {formatNumber(contributor.requests)}{" "}
                      <span className="font-normal text-muted-foreground">
                        answers
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
          <ChartFooter
            left={`${formatNumber(activeMembers)} active members`}
            right={`${activeTopContributors.length} top answerers`}
          />
        </DashboardPanel>
      </div>
    </>
  );
}

function ManagerDashboard({
  data,
  userId,
}: {
  data: DashboardData;
  userId: string;
}) {
  const overview = data.overview;
  const usage = data.usage;
  const documents = data.documents;
  const recentDocuments = sortByUpdated(documents).slice(0, 5);
  const recentConversations = sortByUpdated(
    data.conversations
  ).slice(0, 4);

  const ownCollections = data.collections.filter(
    (collection) => collection.createdById === userId
  );
  const orgWideOwn = ownCollections.filter(
    (collection) => collection.visibility === "ORG"
  ).length;
  const restrictedOwn = ownCollections.length - orgWideOwn;

  const indexedCount = documents.filter(isReadyToCite).length;
  const inProgressCount = documents.filter(isInProgress).length;

  const usageSeries = buildUsageChart(usage);
  const collectionPie = buildCollectionPieData(documents);
  const totalRequests = usage?.totals.requests ?? 0;
  const peakRequests = usageSeries.reduce(
    (peak, entry) => Math.max(peak, entry.value),
    0
  );
  const scopeIsOwnCollections =
    overview?.scope.kind === "own_collections";

  return (
    <>
      <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Accessible documents"
          value={formatNumber(data.documentsTotal)}
          hint={`${formatNumber(indexedCount)} ready to cite · ${formatNumber(inProgressCount)} in progress`}
          icon={FileTextIcon}
          tone="accent"
        />
        <KpiCard
          label="Collections you manage"
          value={formatNumber(ownCollections.length)}
          hint={`${orgWideOwn} org-wide · ${restrictedOwn} restricted`}
          icon={FolderIcon}
          tone="sage"
        />
        <KpiCard
          label="Workspace questions"
          value={formatNumber(overview?.questions.total ?? 0)}
          hint={
            overview
              ? `${formatPercent(overview.questions.abstentionRate, 1)} abstained · ${overview.questions.perDay.toFixed(1)} per day across the workspace`
              : "Workspace answer volume for the last 14 days"
          }
          icon={MessageSquareIcon}
          tone="gold"
        />
        <KpiCard
          label="Indexed in your scope"
          value={formatPercent(
            overview?.documents.indexedPercent ?? 0,
            0
          )}
          hint={
            overview
              ? `${formatNumber(overview.documents.indexed)} of ${formatNumber(overview.documents.total)} documents ready`
              : "No scoped indexing data yet"
          }
          icon={TargetIcon}
          tone="sage"
        />
      </div>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1.68fr)_minmax(0,1fr)]">
        <DashboardPanel
          title="Workspace answer volume"
          subtitle="Organization-wide answers generated over the last 14 days."
          action={<Badge tone="accent">14-day view</Badge>}
        >
          <ParticleBarChart
            data={usageSeries}
            height={402}
            tone="accent"
            valueNoun="answers"
            emptyLabel="No workspace answers generated yet. Ask a question in Chat to start the trend."
            ariaLabel="Workspace answer volume over the last 14 days"
          />
          <ChartFooter
            left={`Total ${formatNumber(totalRequests)} answers`}
            right={`Peak ${formatNumber(peakRequests)} in a day`}
          />
        </DashboardPanel>

        <DashboardPanel
          title="Scope &amp; answer health"
          subtitle="Indexing and storage for collections you created, with workspace-wide answer signals."
        >
          {overview ? (
            <div className="space-y-4">
              <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-background/45 px-4 py-4 sm:flex-row">
                <CoverageRing
                  percent={overview.documents.indexedPercent}
                  label="In your scope"
                  tone="accent"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">
                    {formatNumber(overview.documents.indexed)} of{" "}
                    {formatNumber(overview.documents.total)}{" "}
                    documents in your collections are searchable.
                  </p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {scopeIsOwnCollections
                      ? "Indexing, storage, and pipeline figures cover collections you created. Question volume and abstention are organization-wide aggregates."
                      : "Indexing, storage, and pipeline figures cover the organization collections available to you."}
                  </p>
                </div>
              </div>
              <dl className="divide-y divide-border/70">
                <DetailRow
                  label="Documents in your collections"
                  value={formatNumber(overview.documents.total)}
                  hint={`${formatNumber(overview.documents.processing)} processing · ${formatNumber(overview.documents.failed)} failed`}
                  warn={overview.documents.failed > 0}
                />
                <DetailRow
                  label="Storage in scope"
                  value={formatBytes(overview.storage.usedBytes)}
                  hint="Source files in your collections"
                />
                <DetailRow
                  label="In pipeline"
                  value={`${formatNumber(overview.documents.processing)} docs`}
                  hint={`${formatNumber(overview.ingestion.failedVersions)} failed versions · ${formatNumber(overview.documents.lowText)} low-text`}
                  warn={
                    overview.documents.failed > 0 ||
                    overview.ingestion.failedVersions > 0
                  }
                />
                <DetailRow
                  label="Workspace questions"
                  value={formatNumber(overview.questions.total)}
                  hint={`${overview.questions.perDay.toFixed(1)} per day over ${WINDOW_DAYS} days`}
                />
                <DetailRow
                  label="Workspace abstention rate"
                  value={formatPercent(
                    overview.questions.abstentionRate,
                    1
                  )}
                  hint={`${formatNumber(overview.questions.abstained)} workspace answers withheld for weak grounding`}
                  warn={overview.questions.abstentionRate >= 20}
                />
              </dl>
            </div>
          ) : (
            <PanelEmpty
              icon={TargetIcon}
              title="Scope metrics are unavailable"
              copy="Create a collection and upload documents to unlock scoped analytics."
              action={
                <Link href="/collections" className="btn-primary">
                  <PlusIcon className="h-4 w-4" />
                  New collection
                </Link>
              }
            />
          )}
        </DashboardPanel>
      </div>

      <div className="mt-4">
        <DashboardPanel
          title="Accessible library by collection"
          subtitle={
            data.documentsTotal > documents.length
              ? `Document mix across your latest ${formatNumber(documents.length)} of ${formatNumber(data.documentsTotal)} accessible documents.`
              : "How the library you can access is distributed across collections."
          }
          action={<TextLink href="/documents">All documents</TextLink>}
        >
          <CollectionPieChart
            data={collectionPie}
            valueNoun="documents"
            ariaLabel="Accessible documents grouped by collection"
            emptyLabel="No documents are available to you yet."
            wide
          />
          <ChartFooter
            left={`${formatNumber(documents.length)} documents charted`}
            right={`${formatNumber(data.collections.length)} accessible collections`}
          />
        </DashboardPanel>
      </div>

      <div className="mt-4 grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        <DashboardPanel
          title="Recently added documents"
          subtitle="Fresh sources in the collections you can access."
          action={<TextLink href="/documents">Open library</TextLink>}
        >
          <DocumentList
            documents={recentDocuments}
            emptyTitle="No accessible documents yet"
            emptyCopy="Upload a document to the collections you manage, or wait for a teammate to share one."
            emptyAction={
              <Link href="/documents" className="btn-primary">
                <UploadIcon className="h-4 w-4" />
                Upload document
              </Link>
            }
          />
          <ChartFooter
            left={`${formatNumber(data.documentsTotal)} accessible documents`}
            right={`Showing ${recentDocuments.length} recent`}
          />
        </DashboardPanel>

        <DashboardPanel
          title="Collections you manage"
          subtitle="Collections you created and their sharing scope."
          action={<TextLink href="/collections">Manage</TextLink>}
        >
          {ownCollections.length === 0 ? (
            <PanelEmpty
              icon={FolderIcon}
              title="You haven't created a collection yet"
              copy="Create a collection to organize uploads and unlock scoped analytics."
              action={
                <Link href="/collections" className="btn-primary">
                  <PlusIcon className="h-4 w-4" />
                  New collection
                </Link>
              }
            />
          ) : (
            <ul className="-mx-2 divide-y divide-border/70">
              {ownCollections.slice(0, 5).map((collection) => {
                const documentCount = documents.filter(
                  (document) =>
                    document.collectionId === collection.id
                ).length;

                return (
                  <li key={collection.id} className="min-w-0">
                    <Link
                      href="/collections"
                      className="group flex min-w-0 items-center gap-3 rounded-xl px-2 py-3 transition hover:bg-muted/55"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-gold">
                        <FolderIcon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className="truncate text-sm font-medium text-foreground transition group-hover:text-accent"
                          title={collection.name}
                        >
                          {collection.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {formatNumber(documentCount)}{" "}
                          {documentCount === 1
                            ? "document"
                            : "documents"}{" "}
                          · Created{" "}
                          {formatRelative(collection.createdAt)}
                        </p>
                      </div>
                      <Badge
                        tone={
                          collection.visibility === "ORG"
                            ? "sage"
                            : "gold"
                        }
                        className="mt-0.5"
                      >
                        {
                          collectionVisibilityLabels[
                            collection.visibility
                          ]
                        }
                      </Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </DashboardPanel>

        <DashboardPanel
          title="Your recent conversations"
          subtitle="Pick up where you left off with grounded answers."
          action={<TextLink href="/chat">Open chat</TextLink>}
        >
          <ConversationList
            conversations={recentConversations}
            emptyTitle="No conversations yet"
            emptyCopy="Ask a question in Chat and your recent threads will appear here."
          />
          <ChartFooter
            left={`${formatNumber(data.conversationsTotal)} total conversations`}
            right={`Showing ${recentConversations.length}`}
          />
        </DashboardPanel>
      </div>
    </>
  );
}

function EmployeeDashboard({ data }: { data: DashboardData }) {
  const documents = data.documents;
  const conversations = data.conversations;
  const recentDocuments = sortByUpdated(documents).slice(0, 5);
  const recentConversations = sortByUpdated(conversations).slice(0, 4);

  const indexedCount = documents.filter(isReadyToCite).length;
  const inProgressCount = documents.filter(isInProgress).length;
  const lowTextCount = documents.filter(
    (document) => documentStatus(document) === "INDEXED_LOW_TEXT"
  ).length;
  const failureCount = documents.filter(
    (document) => documentStatus(document) === "FAILED"
  ).length;

  const orgVisibleCollections = data.collections.filter(
    (collection) => collection.visibility === "ORG"
  ).length;
  const restrictedCollections =
    data.collections.length - orgVisibleCollections;
  const collectionPie = buildCollectionPieData(documents);
  const conversationSeries = buildConversationChart(conversations);
  const coveragePercent =
    documents.length > 0
      ? (indexedCount / documents.length) * 100
      : 0;

  const windowDays = new Set(lastLocalDays(WINDOW_DAYS));
  const activeConversations = conversations.filter(
    (conversation) => {
      const date = new Date(conversation.updatedAt);
      return (
        !Number.isNaN(date.getTime()) &&
        windowDays.has(localDayKey(date))
      );
    }
  ).length;

  const latestDocument = recentDocuments[0] ?? null;

  return (
    <>
      <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Accessible documents"
          value={formatNumber(data.documentsTotal)}
          hint={`${formatNumber(indexedCount)} ready to cite · ${formatNumber(inProgressCount)} in progress`}
          icon={FileTextIcon}
          tone="accent"
        />
        <KpiCard
          label="Ready to cite"
          value={formatNumber(indexedCount)}
          hint={`${formatNumber(lowTextCount)} low-text · ${formatNumber(failureCount)} failed`}
          icon={BookOpenIcon}
          tone="sage"
        />
        <KpiCard
          label="Shared collections"
          value={formatNumber(data.collections.length)}
          hint={`${orgVisibleCollections} org-wide · ${restrictedCollections} shared directly`}
          icon={FolderIcon}
          tone="gold"
        />
        <KpiCard
          label="Your conversations"
          value={formatNumber(data.conversationsTotal)}
          hint={`${formatNumber(activeConversations)} active in the last ${WINDOW_DAYS} days`}
          icon={MessageSquareIcon}
          tone="accent"
        />
      </div>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1.68fr)_minmax(0,1fr)]">
        <DashboardPanel
          title="Your conversation activity"
          subtitle={`Conversations you've opened or continued over the last ${WINDOW_DAYS} days.`}
          action={
            <Link href="/chat" className="btn-secondary">
              <MessageSquareIcon className="h-4 w-4" />
              Open chat
            </Link>
          }
        >
          <ParticleBarChart
            data={conversationSeries}
            height={346}
            tone="accent"
            valueNoun="conversations"
            emptyLabel="Start a conversation in Chat to see your personal activity here."
            ariaLabel="Your conversation updates over the last 14 days"
          />
          {conversationSeries.length > 0 ? (
            <ChartFooter
              left={`${formatNumber(activeConversations)} active conversations`}
              right={`${formatNumber(data.conversationsTotal)} total threads`}
            />
          ) : null}
        </DashboardPanel>

        <DashboardPanel
          title="Library snapshot"
          subtitle="What's available for you to read and cite right now."
        >
          <div className="space-y-4">
            <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-background/45 px-4 py-4 sm:flex-row">
              <CoverageRing
                percent={coveragePercent}
                label="Ready to cite"
                tone="sage"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-foreground">
                  {documents.length > 0
                    ? `${formatNumber(indexedCount)} of ${formatNumber(documents.length)} documents are ready to answer from.`
                    : "No documents are available to you yet."}
                </p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  {documents.length > 0
                    ? "Coverage is calculated from the documents your role can access."
                    : "Once a document is shared with you, it will appear in your library."}
                </p>
              </div>
            </div>
            <dl className="divide-y divide-border/70">
              <DetailRow
                label="In progress"
                value={formatNumber(inProgressCount)}
                hint="Uploaded, queued, or processing"
                warn={inProgressCount > 0}
              />
              <DetailRow
                label="Low-text documents"
                value={formatNumber(lowTextCount)}
                hint="Searchable, with limited extracted text"
                warn={lowTextCount > 0}
              />
              <DetailRow
                label="Latest update"
                value={
                  latestDocument
                    ? formatRelative(latestDocument.updatedAt)
                    : "—"
                }
                hint={
                  latestDocument?.collection?.name ??
                  "Browse your accessible documents"
                }
              />
            </dl>
            <Link
              href="/documents"
              className="btn-secondary w-full"
            >
              <BookOpenIcon className="h-4 w-4" />
              Browse documents
            </Link>
          </div>
        </DashboardPanel>
      </div>

      <div className="mt-4">
        <DashboardPanel
          title="Accessible library by collection"
          subtitle={
            data.documentsTotal > documents.length
              ? `Document mix across your latest ${formatNumber(documents.length)} of ${formatNumber(data.documentsTotal)} accessible documents.`
              : "How the library shared with you is distributed across collections."
          }
          action={<TextLink href="/documents">All documents</TextLink>}
        >
          <CollectionPieChart
            data={collectionPie}
            valueNoun="documents"
            ariaLabel="Accessible documents grouped by collection"
            emptyLabel="No documents are shared with you yet."
            wide
          />
          <ChartFooter
            left={`${formatNumber(documents.length)} documents charted`}
            right={`${formatNumber(data.collections.length)} accessible collections`}
          />
        </DashboardPanel>
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
        <DashboardPanel
          title="Recently added documents"
          subtitle="The freshest sources you can open and ask about."
          action={<TextLink href="/documents">Open library</TextLink>}
        >
          <DocumentList
            documents={recentDocuments}
            emptyTitle="Nothing shared with you yet"
            emptyCopy="When a teammate shares a document with your role, it will show up here."
            emptyAction={
              <Link href="/documents" className="btn-secondary">
                <BookOpenIcon className="h-4 w-4" />
                Browse documents
              </Link>
            }
          />
          <ChartFooter
            left={`${formatNumber(data.documentsTotal)} accessible documents`}
            right={`Showing ${recentDocuments.length} recent`}
          />
        </DashboardPanel>

        <DashboardPanel
          title="Your recent conversations"
          subtitle="Continue a thread or start a fresh question grounded in your shared library."
          action={<TextLink href="/chat">Open chat</TextLink>}
        >
          <ConversationList
            conversations={recentConversations}
            emptyTitle="No conversations yet"
            emptyCopy="Ask your first question in Chat. Answers will cite the documents you can access."
          />
          <ChartFooter
            left={`${formatNumber(data.conversationsTotal)} total conversations`}
            right={`Showing ${recentConversations.length}`}
          />
        </DashboardPanel>
      </div>
    </>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const {
    organizations,
    current,
    loading,
    error,
    reload,
    select,
  } = useOrg();

  const [newOrgName, setNewOrgName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(
    null
  );

  async function handleCreateOrganization(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setCreateError(null);

    const name = newOrgName.trim();

    if (name.length < 2) {
      setCreateError(
        "Organization name must be at least 2 characters."
      );
      return;
    }

    setCreating(true);

    try {
      const created = await apiFetch<{
        organization: { id: string };
      }>("/organizations", {
        method: "POST",
        body: { name },
      });

      setNewOrgName("");
      select(created.organization.id);
      reload();
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setCreateError(err.message);
      } else {
        setCreateError(
          "We couldn't create the organization. Please try again."
        );
      }
    } finally {
      setCreating(false);
    }
  }

  if (organizations.length > 0 && current) {
    return (
      <DashboardWorkspace
        key={`${current.organization.id}:${current.role}`}
        membership={current}
      />
    );
  }

  const firstName =
    user?.displayName.trim().split(/\s+/)[0] ?? "there";

  if (loading) {
    return (
      <div>
        <PageHeader
          eyebrow="Workspace"
          title={
            <>
              Welcome back,{" "}
              <span className="text-accent">{firstName}.</span>
            </>
          }
          description="Loading your workspace."
        />
        <DashboardSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <PageHeader
          eyebrow="Workspace"
          title="Your dashboard is temporarily unavailable."
          description="We couldn't load your workspace memberships."
        />
        <div className="mt-7">
          <ErrorBanner
            title="Organizations couldn't be loaded"
            message={error}
            onRetry={reload}
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="Workspace"
        title={
          <>
            Welcome to DocuTrace,{" "}
            <span className="text-accent">{firstName}.</span>
          </>
        }
        description="Create your first organization to unlock collections, grounded search, conversations, and analytics."
      />

      <div className="surface-card relative mt-8 overflow-hidden">
        <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[0.92fr_1.08fr]">
          <div className="relative min-w-0 overflow-hidden bg-panel p-6 text-panel-foreground sm:p-8 lg:p-10">
            <div className="bg-panel-grid pointer-events-none absolute inset-0 opacity-70" />
            <div className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 animate-pulse-soft rounded-full bg-panel-accent/20 blur-3xl" />

            <div className="relative">
              <BrandMark
                inverted
                className="h-11 w-11 rounded-2xl shadow-none"
              />
              <p className="mt-6 font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-panel-accent">
                First things first
              </p>
              <h2 className="mt-3 font-display text-3xl leading-[1.04] tracking-[-0.02em] sm:text-4xl">
                Your workspace starts
                <br />
                <span className="text-panel-accent">
                  with a name.
                </span>
              </h2>
              <p className="mt-4 max-w-md text-sm leading-7 text-panel-muted">
                Create an organization to bring your team,
                documents, and grounded answers under one roof.
              </p>

              <ol className="mt-8 space-y-4">
                {[
                  {
                    number: "01",
                    title: "Create your organization",
                    copy: "You become its first organization admin.",
                  },
                  {
                    number: "02",
                    title: "Invite your team",
                    copy: "Assign manager and employee roles.",
                  },
                  {
                    number: "03",
                    title: "Upload & ask",
                    copy: "Ground answers in your own documents.",
                  },
                ].map((step) => (
                  <li
                    key={step.number}
                    className="flex items-start gap-3.5"
                  >
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-panel-border bg-white/[0.04] font-mono text-[10px] font-medium text-panel-accent">
                      {step.number}
                    </span>
                    <div>
                      <p className="text-sm font-medium text-panel-foreground">
                        {step.title}
                      </p>
                      <p className="mt-0.5 text-xs leading-5 text-panel-muted">
                        {step.copy}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div className="relative min-w-0 p-6 sm:p-8 lg:p-10">
            <p className="eyebrow">Create organization</p>
            <h2 className="mt-2 font-display text-3xl tracking-[-0.02em] text-foreground">
              Set up your first workspace
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Choose a clear name your team will recognize. You
              can rename it later.
            </p>

            <form
              onSubmit={handleCreateOrganization}
              className="mt-7 space-y-4"
            >
              <label className="block">
                <span className="field-label">
                  Organization name
                </span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  autoComplete="organization"
                  placeholder="Acme Legal"
                  value={newOrgName}
                  onChange={(event) =>
                    setNewOrgName(event.target.value)
                  }
                  className="field-input"
                />
                <span className="mt-1.5 block text-xs leading-5 text-muted-foreground">
                  A URL-friendly slug is generated automatically.
                </span>
              </label>

              {createError ? (
                <InlineAlert>{createError}</InlineAlert>
              ) : null}

              <button
                type="submit"
                disabled={creating}
                className="btn-primary w-full"
              >
                {creating ? (
                  <>
                    <Spinner className="h-4 w-4" />
                    Creating workspace…
                  </>
                ) : (
                  <>
                    <PlusIcon className="h-4 w-4" />
                    Create workspace
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-border bg-background/60 px-4 py-3.5">
              <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-sage" />
              <p className="text-xs leading-5 text-muted-foreground">
                You&apos;ll be the organization admin for this
                workspace. Every action is recorded in the audit
                log.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
