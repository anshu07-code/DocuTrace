"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

import {
  Badge,
  EmptyState,
  ErrorBanner,
  InlineAlert,
  PageHeader,
  Skeleton,
  WorkspaceGate,
  type BadgeTone,
} from "@/components/app-ui";
import {
  ActivityIcon,
  BarChartIcon,
  BookOpenIcon,
  FileTextIcon,
  GaugeIcon,
  HistoryIcon,
  MessageSquareIcon,
  RefreshIcon,
  SearchIcon,
  TargetIcon,
} from "@/components/icons";
import { useOrg } from "@/components/org-provider";
import { apiFetch, ApiError } from "@/lib/api";
import {
  errorMessage,
  formatBytes,
  formatDate,
  formatDateTime,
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

type RetrievalMetrics = {
  recallAt1: number;
  recallAt3: number;
  recallAt5: number;
  mrr: number;
  ndcgAt5: number;
};

type RetrievalConfigEval = {
  id: string;
  label: string;
  baseConfig: string | null;
  parameters: string;
  metrics: RetrievalMetrics;
  latencyMs: {
    n: number;
    p50: number;
    p95: number;
    p99: number;
    mean: number;
  };
  candidateCounts: {
    denseCandidates: number | null;
    keywordCandidates: number | null;
    fusedCandidates: number | null;
    rerankCandidates: number | null;
    returnedTopK: number;
  };
};

type RetrievalResponse = {
  generatedAt: string;
  source: string;
  schemaVersion: number;
  evaluatedAt: string;
  sourceDocument: string;
  dataset: {
    corpus: string;
    gold: string;
    questions: number;
    chunks: number;
    documents: number;
  };
  indexConfigHash: string;
  activeConfig: string;
  latencyMeasurement: {
    method: string;
    includes: string[];
    perStageBreakdownAvailable: boolean;
    note: string;
  };
  rerankLift: {
    activeConfig: string;
    baselineConfig: string;
    metricsDelta: RetrievalMetrics;
    latencyMsDelta: { p50: number; p95: number };
  } | null;
  configs: RetrievalConfigEval[];
};

type UnansweredResponse = {
  generatedAt: string;
  abstentionsInWindow: number;
  scannedAbstentions: number;
  questions: Array<{
    question: string;
    count: number;
    lastAskedAt: string;
  }>;
};

const WINDOWS = [7, 30, 90];

function shortDay(dateKey: string): string {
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

function StatCard({
  icon,
  label,
  value,
  hint,
  badge,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
  badge?: { label: string; tone: BadgeTone };
}) {
  return (
    <div className="surface-card min-w-0 p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-accent">
          {icon}
        </span>
        {badge ? <Badge tone={badge.tone}>{badge.label}</Badge> : null}
      </div>
      <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1.5 font-display text-[1.9rem] leading-none tracking-[-0.02em] text-foreground">
        {value}
      </p>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        {hint}
      </p>
    </div>
  );
}

function DailyUsageChart({
  daily,
}: {
  daily: Array<UsageBucket & { date: string }>;
}) {
  const maxRequests = Math.max(
    1,
    ...daily.map((entry) => entry.requests)
  );
  const totalRequests = daily.reduce(
    (sum, entry) => sum + entry.requests,
    0
  );
  const activeDays = daily.filter((entry) => entry.requests > 0).length;

  const labelIndexes = new Set<number>();
  if (daily.length > 0) {
    labelIndexes.add(0);
    labelIndexes.add(daily.length - 1);
    if (daily.length > 6) {
      labelIndexes.add(Math.floor((daily.length - 1) / 2));
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold tracking-[-0.01em] text-foreground">
            Daily answer requests
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {formatNumber(totalRequests)} requests across{" "}
            {activeDays} active {activeDays === 1 ? "day" : "days"}
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-accent" />
            Requests
          </span>
          <span>peak {formatNumber(maxRequests)}</span>
        </div>
      </div>

      <div
        className="mt-5 flex h-40 items-end gap-[3px]"
        role="img"
        aria-label={`Daily answer requests over the last ${daily.length} days`}
      >
        {daily.length === 0 ? (
          <p className="w-full self-center text-center text-sm text-muted-foreground">
            No usage recorded in this window.
          </p>
        ) : (
          daily.map((entry) => {
            const heightPercent =
              entry.requests === 0
                ? 0
                : Math.max(4, (entry.requests / maxRequests) * 100);

            return (
              <div
                key={entry.date}
                className="group flex h-full min-w-0 flex-1 items-end"
                title={`${shortDay(entry.date)} · ${formatNumber(
                  entry.requests
                )} requests · ${formatNumber(
                  entry.totalTokens
                )} tokens`}
              >
                <div
                  className={`w-full rounded-t-[4px] transition ${
                    entry.requests === 0
                      ? "bg-border"
                      : "bg-accent/75 group-hover:bg-accent"
                  }`}
                  style={{
                    height:
                      entry.requests === 0
                        ? "2px"
                        : `${heightPercent}%`,
                  }}
                />
              </div>
            );
          })
        )}
      </div>

      <div className="mt-2 flex justify-between font-mono text-[10px] text-muted-foreground">
        {daily.length > 0
          ? daily.map((entry, index) =>
              labelIndexes.has(index) ? (
                <span
                  key={entry.date}
                  className={
                    index === 0
                      ? ""
                      : index === daily.length - 1
                        ? "text-right"
                        : "text-center"
                  }
                >
                  {shortDay(entry.date)}
                </span>
              ) : null
            )
          : null}
      </div>
    </div>
  );
}

function InsightsWorkspace({ orgId }: { orgId: string }) {
  const [days, setDays] = useState(30);
  const [reloadKey, setReloadKey] = useState(0);

  const [overview, setOverview] =
    useState<OverviewResponse | null>(null);
  const [usage, setUsage] = useState<UsageResponse | null>(null);
  const [retrieval, setRetrieval] =
    useState<RetrievalResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [unanswered, setUnanswered] =
    useState<UnansweredResponse | null>(null);
  const [unansweredDenied, setUnansweredDenied] = useState(false);
  const [unansweredError, setUnansweredError] = useState<
    string | null
  >(null);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        setLoading(true);
        setLoadError(null);
      }
    });

    const params = new URLSearchParams();
    params.set("orgId", orgId);
    params.set("days", String(days));

    Promise.all([
      apiFetch<OverviewResponse>(
        `/analytics/overview?${params.toString()}`
      ),
      apiFetch<UsageResponse>(
        `/analytics/usage?${params.toString()}`
      ),
      apiFetch<RetrievalResponse>(
        `/analytics/retrieval?orgId=${orgId}`
      ),
    ])
      .then(([overviewResult, usageResult, retrievalResult]) => {
        if (!active) {
          return;
        }

        setOverview(overviewResult);
        setUsage(usageResult);
        setRetrieval(retrievalResult);
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }

        setLoadError(
          errorMessage(
            err,
            "We couldn't load analytics right now. Please try again."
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
  }, [orgId, days, reloadKey]);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        setUnansweredDenied(false);
        setUnansweredError(null);
      }
    });

    const params = new URLSearchParams();
    params.set("orgId", orgId);
    params.set("days", String(days));
    params.set("limit", "10");

    apiFetch<UnansweredResponse>(
      `/analytics/unanswered?${params.toString()}`
    )
      .then((result) => {
        if (active) {
          setUnanswered(result);
        }
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }

        if (err instanceof ApiError && err.status === 403) {
          setUnanswered(null);
          setUnansweredDenied(true);
          return;
        }

        setUnansweredError(
          errorMessage(
            err,
            "Unanswered questions couldn't be loaded."
          )
        );
      });

    return () => {
      active = false;
    };
  }, [orgId, days, reloadKey]);

  const configLabels = useMemo(() => {
    const map = new Map<string, string>();

    for (const config of retrieval?.configs ?? []) {
      map.set(config.id, config.label);
    }

    return map;
  }, [retrieval]);

  const scopeNote =
    overview?.scope.kind === "own_collections"
      ? "You are seeing analytics for collections you created. Organization admins see workspace-wide numbers."
      : null;

  return (
    <div>
      <PageHeader
        eyebrow="Governance"
        title="Insights"
        description="Adoption, quality, and cost signals for your knowledge workspace — computed from live usage, ingestion queues, and the retrieval evaluation report."
        actions={
          <>
            <div
              className="inline-flex rounded-xl border border-border bg-card p-1"
              role="group"
              aria-label="Time window"
            >
              {WINDOWS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setDays(value)}
                  aria-pressed={days === value}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    days === value
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {value} days
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setReloadKey((value) => value + 1)}
              disabled={loading}
              className="btn-secondary"
              title="Refresh analytics"
            >
              <RefreshIcon
                className={`h-4 w-4 ${
                  loading ? "animate-spin" : ""
                }`}
              />
              Refresh
            </button>
          </>
        }
      />

      {scopeNote ? (
        <div className="mt-5">
          <InlineAlert tone="info">{scopeNote}</InlineAlert>
        </div>
      ) : null}

      {loadError ? (
        <div className="mt-6">
          <ErrorBanner
            title="Analytics couldn't be loaded"
            message={loadError}
            onRetry={() => setReloadKey((value) => value + 1)}
          />
        </div>
      ) : null}

      {loading &&
      !loadError &&
      (!overview || !usage || !retrieval) ? (
        <div className="mt-8 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((item) => (
              <div
                key={item}
                className="surface-card space-y-3 p-5"
              >
                <Skeleton className="h-10 w-10 rounded-xl" />
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-8 w-28" />
                <Skeleton className="h-3 w-full" />
              </div>
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
            <Skeleton className="h-72 w-full rounded-[1.25rem]" />
            <Skeleton className="h-72 w-full rounded-[1.25rem]" />
          </div>
          <Skeleton className="h-64 w-full rounded-[1.25rem]" />
        </div>
      ) : null}

      {!loadError && overview && usage && retrieval ? (
        <div className="mt-8 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={<FileTextIcon className="h-5 w-5" />}
              label="Documents indexed"
              value={formatPercent(
                overview.documents.indexedPercent,
                1
              )}
              hint={`${formatNumber(
                overview.documents.indexed
              )} of ${formatNumber(
                overview.documents.total
              )} ready · ${formatNumber(
                overview.documents.lowText
              )} low text · ${formatNumber(
                overview.documents.failed
              )} failed · ${formatNumber(
                overview.documents.processing
              )} processing`}
              badge={
                overview.documents.indexedPercent >= 90
                  ? { label: "Healthy", tone: "sage" }
                  : overview.documents.indexedPercent >= 60
                    ? { label: "Partial", tone: "gold" }
                    : { label: "Needs attention", tone: "danger" }
              }
            />
            <StatCard
              icon={<MessageSquareIcon className="h-5 w-5" />}
              label="Questions asked"
              value={formatNumber(overview.questions.total)}
              hint={`${overview.questions.perDay.toFixed(
                2
              )} per day · ${formatNumber(
                overview.questions.abstained
              )} abstained (${formatPercent(
                overview.questions.abstentionRate * 100,
                1
              )})`}
              badge={{
                label: `${formatNumber(
                  overview.questions.abstained
                )} abstained`,
                tone: "neutral",
              }}
            />
            <StatCard
              icon={<GaugeIcon className="h-5 w-5" />}
              label="p95 answer latency"
              value={formatMs(overview.latency.p95Ms)}
              hint={`p50 ${formatMs(
                overview.latency.p50Ms
              )} · average ${formatMs(
                overview.latency.averageMs
              )} across ${formatNumber(
                overview.latency.sampleCount
              )} answers`}
            />
            <StatCard
              icon={<BarChartIcon className="h-5 w-5" />}
              label="Estimated spend"
              value={formatUsd(usage.totals.estimatedCostUsd)}
              hint={`${formatNumber(
                usage.totals.requests
              )} requests · ${formatNumber(
                usage.totals.totalTokens
              )} tokens · ${formatBytes(
                overview.storage.usedBytes
              )} stored`}
              badge={{
                label: usage.currency,
                tone: "accent",
              }}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
            <section className="surface-card min-w-0 p-5 sm:p-6">
              <DailyUsageChart daily={usage.daily} />

              <div className="mt-6 grid grid-cols-2 gap-3 border-t border-border pt-5 sm:grid-cols-4">
                {[
                  {
                    label: "Prompt tokens",
                    value: formatNumber(
                      usage.totals.promptTokens
                    ),
                  },
                  {
                    label: "Completion tokens",
                    value: formatNumber(
                      usage.totals.completionTokens
                    ),
                  },
                  {
                    label: "Total tokens",
                    value: formatNumber(usage.totals.totalTokens),
                  },
                  {
                    label: "Cost estimate",
                    value: formatUsd(
                      usage.totals.estimatedCostUsd
                    ),
                  },
                ].map((item) => (
                  <div key={item.label}>
                    <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                      {item.label}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-foreground">
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="surface-card min-w-0 p-5 sm:p-6">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-accent">
                  <ActivityIcon className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                    Ingestion health
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Queue and failure signals
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                {[
                  {
                    label: "Waiting",
                    value: overview.ingestion.queueDepth.waiting,
                  },
                  {
                    label: "Active",
                    value: overview.ingestion.queueDepth.active,
                  },
                  {
                    label: "Delayed",
                    value: overview.ingestion.queueDepth.delayed,
                  },
                  {
                    label: "Failed versions",
                    value: overview.ingestion.failedVersions,
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-border bg-background/55 px-3 py-2.5"
                  >
                    <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                      {item.label}
                    </p>
                    <p className="mt-1 text-lg font-semibold tracking-[-0.01em] text-foreground">
                      {formatNumber(item.value)}
                    </p>
                  </div>
                ))}
              </div>

              {!overview.ingestion.queueDepth.available ? (
                <p className="mt-3 text-[11px] leading-5 text-muted-foreground">
                  Queue depth is temporarily unavailable; counts
                  may be incomplete.
                </p>
              ) : null}

              {overview.ingestion.failuresByReason.length > 0 ? (
                <div className="mt-4">
                  <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                    Failures by reason
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {overview.ingestion.failuresByReason.map(
                      (item) => (
                        <Badge key={item.reason} tone="danger">
                          {item.reason} · {item.count}
                        </Badge>
                      )
                    )}
                  </div>
                </div>
              ) : null}

              {overview.ingestion.slowestDocuments.length > 0 ? (
                <div className="mt-4 border-t border-border pt-4">
                  <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                    Slowest indexing runs
                  </p>
                  <ul className="mt-2.5 space-y-2">
                    {overview.ingestion.slowestDocuments.map(
                      (entry) => (
                        <li
                          key={entry.versionId}
                          className="flex items-center justify-between gap-3 text-xs"
                        >
                          <Link
                            href={`/documents/${entry.documentId}`}
                            className="min-w-0 truncate font-medium text-foreground underline decoration-border underline-offset-4 transition hover:decoration-accent"
                          >
                            {entry.title}
                          </Link>
                          <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                            v{entry.versionNumber} ·{" "}
                            {formatMs(entry.durationMs)}
                          </span>
                        </li>
                      )
                    )}
                  </ul>
                </div>
              ) : null}
            </section>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="surface-card min-w-0 overflow-hidden">
              <div className="flex items-center gap-2.5 border-b border-border px-5 py-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-accent">
                  <BarChartIcon className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                    Usage by model
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Tokens and cost per generator
                  </p>
                </div>
              </div>

              {usage.byModel.length === 0 ? (
                <div className="px-5 py-8 text-center text-sm text-muted-foreground">
                  No model usage in this window yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-border font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                        <th className="px-5 py-2.5 font-medium">
                          Model
                        </th>
                        <th className="px-3 py-2.5 text-right font-medium">
                          Requests
                        </th>
                        <th className="px-3 py-2.5 text-right font-medium">
                          Tokens
                        </th>
                        <th className="px-5 py-2.5 text-right font-medium">
                          Cost
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {usage.byModel.map((entry) => (
                        <tr key={entry.model ?? "unknown"}>
                          <td className="px-5 py-3">
                            <span className="font-mono text-[11px] text-foreground">
                              {entry.model ?? "unknown"}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-foreground">
                            {formatNumber(entry.requests)}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-foreground">
                            {formatNumber(entry.totalTokens)}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums text-foreground">
                            {formatUsd(entry.estimatedCostUsd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="surface-card min-w-0 overflow-hidden">
              <div className="flex items-center gap-2.5 border-b border-border px-5 py-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-accent">
                  <TargetIcon className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                    Usage by member
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Who is asking and what it costs
                  </p>
                </div>
              </div>

              {!usage.perUserAvailable ? (
                <div className="px-5 py-8 text-center text-sm text-muted-foreground">
                  Per-member usage is visible to organization admins
                  only.
                </div>
              ) : usage.byUser.length === 0 ? (
                <div className="px-5 py-8 text-center text-sm text-muted-foreground">
                  No member activity in this window yet.
                </div>
              ) : (
                <div className="max-h-[320px] overflow-auto">
                  <table className="w-full min-w-[520px] text-left text-xs">
                    <thead className="sticky top-0 bg-card">
                      <tr className="border-b border-border font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                        <th className="px-5 py-2.5 font-medium">
                          Member
                        </th>
                        <th className="px-3 py-2.5 text-right font-medium">
                          Requests
                        </th>
                        <th className="px-3 py-2.5 text-right font-medium">
                          Tokens
                        </th>
                        <th className="px-5 py-2.5 text-right font-medium">
                          Cost
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {usage.byUser.map((entry) => (
                        <tr key={entry.userId}>
                          <td className="px-5 py-3">
                            <span className="block truncate font-medium text-foreground">
                              {entry.displayName}
                            </span>
                            <span className="block truncate text-[11px] text-muted-foreground">
                              {entry.email}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-foreground">
                            {formatNumber(entry.requests)}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-foreground">
                            {formatNumber(entry.totalTokens)}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums text-foreground">
                            {formatUsd(entry.estimatedCostUsd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <section className="surface-card min-w-0 overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-accent">
                  <BookOpenIcon className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                    Retrieval evaluation
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Offline benchmark · evaluated{" "}
                    {formatDate(retrieval.evaluatedAt)} ·{" "}
                    {formatNumber(retrieval.dataset.questions)}{" "}
                    questions over{" "}
                    {formatNumber(retrieval.dataset.chunks)} chunks
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="accent">
                  Active ·{" "}
                  {configLabels.get(retrieval.activeConfig) ??
                    retrieval.activeConfig}
                </Badge>
                <Badge tone="neutral">
                  schema v{retrieval.schemaVersion}
                </Badge>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-xs">
                <thead>
                  <tr className="border-b border-border font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                    <th className="px-5 py-3 font-medium">
                      Configuration
                    </th>
                    <th className="px-3 py-3 text-right font-medium">
                      Recall@1
                    </th>
                    <th className="px-3 py-3 text-right font-medium">
                      Recall@3
                    </th>
                    <th className="px-3 py-3 text-right font-medium">
                      Recall@5
                    </th>
                    <th className="px-3 py-3 text-right font-medium">
                      MRR
                    </th>
                    <th className="px-3 py-3 text-right font-medium">
                      nDCG@5
                    </th>
                    <th className="px-3 py-3 text-right font-medium">
                      p50
                    </th>
                    <th className="px-5 py-3 text-right font-medium">
                      p95
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {retrieval.configs.map((config) => {
                    const isActive =
                      config.id === retrieval.activeConfig;

                    return (
                      <tr
                        key={config.id}
                        className={
                          isActive ? "bg-accent-soft/40" : ""
                        }
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-foreground">
                              {config.label}
                            </span>
                            {isActive ? (
                              <Badge tone="accent">Active</Badge>
                            ) : null}
                          </div>
                          <p className="mt-0.5 max-w-[280px] truncate font-mono text-[10px] text-muted-foreground">
                            {config.parameters}
                          </p>
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums text-foreground">
                          {config.metrics.recallAt1.toFixed(3)}
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums text-foreground">
                          {config.metrics.recallAt3.toFixed(3)}
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums text-foreground">
                          {config.metrics.recallAt5.toFixed(3)}
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums text-foreground">
                          {config.metrics.mrr.toFixed(3)}
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums text-foreground">
                          {config.metrics.ndcgAt5.toFixed(3)}
                        </td>
                        <td className="px-3 py-3.5 text-right tabular-nums text-muted-foreground">
                          {formatMs(config.latencyMs.p50)}
                        </td>
                        <td className="px-5 py-3.5 text-right tabular-nums text-muted-foreground">
                          {formatMs(config.latencyMs.p95)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {retrieval.rerankLift ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-4 text-xs text-muted-foreground">
                <Badge tone="sage">
                  <TargetIcon className="h-3 w-3" />
                  Rerank lift over{" "}
                  {configLabels.get(
                    retrieval.rerankLift.baselineConfig
                  ) ?? retrieval.rerankLift.baselineConfig}
                </Badge>
                <span>
                  Recall@5{" "}
                  {retrieval.rerankLift.metricsDelta.recallAt5 >= 0
                    ? "+"
                    : ""}
                  {retrieval.rerankLift.metricsDelta.recallAt5.toFixed(
                    3
                  )}{" "}
                  · MRR{" "}
                  {retrieval.rerankLift.metricsDelta.mrr >= 0
                    ? "+"
                    : ""}
                  {retrieval.rerankLift.metricsDelta.mrr.toFixed(3)}{" "}
                  · nDCG@5{" "}
                  {retrieval.rerankLift.metricsDelta.ndcgAt5 >= 0
                    ? "+"
                    : ""}
                  {retrieval.rerankLift.metricsDelta.ndcgAt5.toFixed(
                    3
                  )}{" "}
                  · p95 latency{" "}
                  {retrieval.rerankLift.latencyMsDelta.p95 >= 0
                    ? "+"
                    : ""}
                  {retrieval.rerankLift.latencyMsDelta.p95.toFixed(
                    1
                  )}{" "}
                  ms
                </span>
              </div>
            ) : null}

            <p className="border-t border-border bg-background/40 px-5 py-3 text-[11px] leading-5 text-muted-foreground">
              {retrieval.latencyMeasurement.note} Benchmark dataset:{" "}
              {retrieval.dataset.corpus} ({retrieval.dataset.documents}{" "}
              documents) · index{" "}
              <span className="font-mono">
                {retrieval.indexConfigHash.slice(0, 12)}
              </span>
            </p>
          </section>

          <section className="surface-card min-w-0 overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-accent">
                  <SearchIcon className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                    Unanswered questions
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Where users asked and DocuTrace abstained
                    instead of guessing
                  </p>
                </div>
              </div>
              {unanswered ? (
                <Badge tone="gold">
                  {formatNumber(
                    unanswered.abstentionsInWindow
                  )}{" "}
                  abstentions
                </Badge>
              ) : null}
            </div>

            {unansweredDenied ? (
              <div className="px-5 py-8 text-center text-sm text-muted-foreground">
                Unanswered questions are available to organization
                admins only.
              </div>
            ) : unansweredError ? (
              <div className="p-5">
                <InlineAlert>{unansweredError}</InlineAlert>
              </div>
            ) : !unanswered ? (
              <div className="space-y-2 px-5 py-5">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : unanswered.questions.length === 0 ? (
              <div className="px-5 py-8 text-center">
                <p className="text-sm font-medium text-foreground">
                  No abstentions in this window
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-muted-foreground">
                  Every question asked in the last {days} days found
                  grounded evidence. New gaps will appear here as
                  soon as users ask something your documents
                  can&apos;t answer.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {unanswered.questions.map((entry, index) => (
                  <li
                    key={`${entry.question}-${index}`}
                    className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-muted font-mono text-[10px] text-muted-foreground">
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm leading-6 text-foreground">
                          {entry.question}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Last asked{" "}
                          {formatRelative(entry.lastAskedAt)} ·{" "}
                          {formatDateTime(entry.lastAskedAt)}
                        </p>
                      </div>
                    </div>
                    <Badge tone="gold" className="self-start sm:self-center">
                      asked {entry.count}{" "}
                      {entry.count === 1 ? "time" : "times"}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <HistoryIcon className="h-3.5 w-3.5" />
            Generated {formatDateTime(overview.generatedAt)} · window{" "}
            {overview.range.from} to {overview.range.to}
          </p>
        </div>
      ) : null}

      {!loading &&
      !loadError &&
      (!overview || !usage || !retrieval) ? (
        <div className="mt-8">
          <EmptyState
            icon={<BarChartIcon className="h-5 w-5" />}
            title="No analytics available"
            copy="Analytics will appear once there is workspace activity to summarize."
          />
        </div>
      ) : null}
    </div>
  );
}

export default function InsightsPage() {
  const { currentOrgId, loading, error } = useOrg();

  return (
    <WorkspaceGate
      loading={loading}
      error={error}
      hasOrg={Boolean(currentOrgId)}
    >
      {currentOrgId ? (
        <InsightsWorkspace
          key={currentOrgId}
          orgId={currentOrgId}
        />
      ) : null}
    </WorkspaceGate>
  );
}
