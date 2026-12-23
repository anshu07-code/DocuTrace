import type { Role } from "@prisma/client";

import { config, type LlmModelPrice } from "../config";
import retrievalEvalRaw from "../data/retrieval-eval.json";
import { documentRepository } from "../repositories/document.repository";
import {
  analyticsRepository,
  type AnalyticsUsageRecord,
} from "../repositories/analytics.repository";
import {
  getDocumentIngestionQueueDepthForOrg,
  type DocumentQueueDepth,
} from "../queues/document.queue";
import { AppError } from "../utils/errors";
import type {
  AnalyticsBaseQueryInput,
  AnalyticsUnansweredQueryInput,
  AnalyticsWindowQueryInput,
} from "../validators/analytics.validator";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_UNANSWERED_SCAN = 1000;

export type AnalyticsActor = {
  orgId: string;
  userId: string;
  role: Role;
  canReadOrgDocuments: boolean;
};

type AnalyticsRange = {
  days: number;
  from: Date;
  to: Date;
  today: Date;
  dates: string[];
};

type ResolvedScope = {
  isOrgWide: boolean;
  collectionIds: string[] | null;
  scope: {
    kind: "organization" | "own_collections";
    collectionIds: string[] | null;
  };
};

type RetrievalMetrics = {
  recallAt1: number;
  recallAt3: number;
  recallAt5: number;
  mrr: number;
  ndcgAt5: number;
};

type RetrievalLatency = {
  n: number;
  p50: number;
  p95: number;
  p99: number;
  mean: number;
};

type RetrievalCandidateCounts = {
  denseCandidates: number | null;
  keywordCandidates: number | null;
  fusedCandidates: number | null;
  rerankCandidates: number | null;
  returnedTopK: number;
};

type RetrievalConfigEval = {
  id: string;
  label: string;
  baseConfig: string | null;
  parameters: string;
  metrics: RetrievalMetrics;
  latencyMs: RetrievalLatency;
  candidateCounts: RetrievalCandidateCounts;
};

type RetrievalEvalReport = {
  schemaVersion: number;
  evaluatedAt: string;
  source: string;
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
  configs: RetrievalConfigEval[];
};

const retrievalEvalReport =
  retrievalEvalRaw as unknown as RetrievalEvalReport;

function round(value: number, digits: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function startOfUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate()
    )
  );
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function buildRange(days: number): AnalyticsRange {
  const now = new Date();
  const today = startOfUtcDay(now);
  const from = new Date(
    today.getTime() - (days - 1) * DAY_MS
  );
  const dates: string[] = [];

  for (let i = 0; i < days; i += 1) {
    dates.push(dayKey(new Date(from.getTime() + i * DAY_MS)));
  }

  return {
    days,
    from,
    to: now,
    today,
    dates,
  };
}

function rangeResponse(range: AnalyticsRange) {
  return {
    days: range.days,
    from: range.dates[0] ?? dayKey(range.today),
    to: range.dates[range.dates.length - 1] ?? dayKey(range.today),
  };
}

function percentile(
  sorted: number[],
  p: number
): number | null {
  if (sorted.length === 0) {
    return null;
  }

  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(p * sorted.length) - 1)
  );

  return sorted[index] ?? null;
}

async function resolveScope(
  actor: AnalyticsActor
): Promise<ResolvedScope> {
  const isOrgWide = actor.role === "ORG_ADMIN";

  if (isOrgWide) {
    return {
      isOrgWide: true,
      collectionIds: null,
      scope: {
        kind: "organization",
        collectionIds: null,
      },
    };
  }

  const collections =
    await analyticsRepository.listCollectionIdsCreatedBy(
      actor.orgId,
      actor.userId
    );
  const collectionIds = collections.map(
    (collection) => collection.id
  );

  return {
    isOrgWide: false,
    collectionIds,
    scope: {
      kind: "own_collections",
      collectionIds,
    },
  };
}

function resolveModelPrice(
  model: string | null
): LlmModelPrice {
  const table = config.llmPriceTable;

  if (model && table[model]) {
    return table[model];
  }

  if (table.default) {
    return table.default;
  }

  return config.llmDefaultPrice;
}

function estimateCostUsd(
  record: Pick<
    AnalyticsUsageRecord,
    "model" | "promptTokens" | "completionTokens"
  >
): number {
  const price = resolveModelPrice(record.model);

  return (
    (record.promptTokens / 1_000_000) * price.inputPer1M +
    (record.completionTokens / 1_000_000) *
      price.outputPer1M
  );
}

function createDailyBucket(date: string) {
  return {
    date,
    requests: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    estimatedCostUsd: 0,
  };
}

function retrievalSummary() {
  const report = retrievalEvalReport;
  const active = report.configs.find(
    (entry) => entry.id === report.activeConfig
  );
  const baseline = active?.baseConfig
    ? report.configs.find(
        (entry) => entry.id === active.baseConfig
      )
    : undefined;

  const rerankLift =
    active && baseline
      ? {
          activeConfig: active.id,
          baselineConfig: baseline.id,
          metricsDelta: {
            recallAt1: round(
              active.metrics.recallAt1 -
                baseline.metrics.recallAt1,
              3
            ),
            recallAt3: round(
              active.metrics.recallAt3 -
                baseline.metrics.recallAt3,
              3
            ),
            recallAt5: round(
              active.metrics.recallAt5 -
                baseline.metrics.recallAt5,
              3
            ),
            mrr: round(
              active.metrics.mrr - baseline.metrics.mrr,
              3
            ),
            ndcgAt5: round(
              active.metrics.ndcgAt5 -
                baseline.metrics.ndcgAt5,
              3
            ),
          },
          latencyMsDelta: {
            p50: round(
              active.latencyMs.p50 - baseline.latencyMs.p50,
              1
            ),
            p95: round(
              active.latencyMs.p95 - baseline.latencyMs.p95,
              1
            ),
          },
        }
      : null;

  return {
    generatedAt: new Date().toISOString(),
    source: "offline_eval" as const,
    schemaVersion: report.schemaVersion,
    evaluatedAt: report.evaluatedAt,
    sourceDocument: report.source,
    dataset: report.dataset,
    indexConfigHash: report.indexConfigHash,
    activeConfig: report.activeConfig,
    latencyMeasurement: report.latencyMeasurement,
    stageLatencies: {
      method: report.latencyMeasurement.method,
      includes: report.latencyMeasurement.includes,
      perStageBreakdownAvailable:
        report.latencyMeasurement.perStageBreakdownAvailable,
      note: report.latencyMeasurement.note,
      byConfig: report.configs.map((entry) => ({
        configId: entry.id,
        ...entry.latencyMs,
      })),
    },
    rerankLift,
    configs: report.configs,
  };
}

async function overview(
  actor: AnalyticsActor,
  query: AnalyticsWindowQueryInput
) {
  const range = buildRange(query.days);
  const resolved = await resolveScope(actor);

  const [
    documents,
    versions,
    usage,
    queueDepth,
  ] = await Promise.all([
    analyticsRepository.listDocuments(
      actor.orgId,
      resolved.collectionIds
    ),
    analyticsRepository.listVersionsForIngestion(
      actor.orgId,
      resolved.collectionIds
    ),
    analyticsRepository.listUsageRecords(
      actor.orgId,
      range.from,
      range.to
    ),
    getDocumentIngestionQueueDepthForOrg(
      actor.orgId,
      resolved.collectionIds
    ),
  ]);

  let indexed = 0;
  let lowText = 0;
  let failed = 0;

  for (const document of documents) {
    const status = document.activeVersion?.status;

    if (
      status === "INDEXED" ||
      status === "INDEXED_LOW_TEXT"
    ) {
      indexed += 1;

      if (status === "INDEXED_LOW_TEXT") {
        lowText += 1;
      }
    } else if (status === "FAILED") {
      failed += 1;
    }
  }

  const totalDocuments = documents.length;
  const processing = Math.max(
    0,
    totalDocuments - indexed - failed
  );

  const storageUsedBytes = versions.reduce(
    (sum, version) => sum + version.sizeBytes,
    0
  );

  const totalQuestions = usage.length;
  const abstained = usage.filter(
    (record) => record.abstained
  ).length;
  const latencies = usage
    .map((record) => record.latencyMs)
    .sort((a, b) => a - b);
  const averageLatency =
    latencies.length > 0
      ? round(
          latencies.reduce((sum, value) => sum + value, 0) /
            latencies.length,
          1
        )
      : null;

  const failedVersions = versions.filter(
    (version) => version.status === "FAILED"
  );
  const failuresByReasonMap = new Map<string, number>();

  for (const version of failedVersions) {
    const reason = version.errorCode ?? "UNKNOWN";
    failuresByReasonMap.set(
      reason,
      (failuresByReasonMap.get(reason) ?? 0) + 1
    );
  }

  const failuresByReason = Array.from(
    failuresByReasonMap.entries()
  )
    .map(([reason, count]) => ({
      reason,
      count,
    }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        a.reason.localeCompare(b.reason)
    );

  const indexedVersions = versions
    .filter(
      (
        version
      ): version is typeof version & {
        indexedAt: Date;
      } => version.indexedAt !== null
    )
    .map((version) => ({
      documentId: version.documentId,
      title: version.document.title,
      versionId: version.id,
      versionNumber: version.versionNumber,
      durationMs: Math.max(
        0,
        version.indexedAt.getTime() -
          version.createdAt.getTime()
      ),
      pageCount: version.pageCount,
      chunkCount: version.chunkCount,
      status: version.status,
    }))
    .sort((a, b) => b.durationMs - a.durationMs);

  // Document titles slowest list me tabhi dikhenge jab actor ko
  // read access ho (explicit DENY wins). Isliye document visibility
  // predicate reuse karte hain.
  let visibleDocumentIds = new Set<string>();

  if (indexedVersions.length > 0) {
    const visibleDocuments =
      await documentRepository.listVisibleForRetrieval({
        orgId: actor.orgId,
        userId: actor.userId,
        role: actor.role,
        canReadOrgDocuments: actor.canReadOrgDocuments,
      });

    visibleDocumentIds = new Set(
      visibleDocuments.map((document) => document.id)
    );
  }

  const slowestDocuments = indexedVersions
    .filter((entry) =>
      visibleDocumentIds.has(entry.documentId)
    )
    .slice(0, 5);

  return {
    generatedAt: new Date().toISOString(),
    scope: resolved.scope,
    range: rangeResponse(range),
    documents: {
      total: totalDocuments,
      indexed,
      indexedPercent:
        totalDocuments > 0
          ? round((indexed / totalDocuments) * 100, 1)
          : 0,
      lowText,
      failed,
      processing,
    },
    storage: {
      usedBytes: storageUsedBytes,
    },
    questions: {
      total: totalQuestions,
      perDay: round(totalQuestions / range.days, 2),
      abstained,
      abstentionRate:
        totalQuestions > 0
          ? round(abstained / totalQuestions, 4)
          : 0,
    },
    latency: {
      p50Ms: percentile(latencies, 0.5),
      p95Ms: percentile(latencies, 0.95),
      averageMs: averageLatency,
      sampleCount: latencies.length,
    },
    ingestion: {
      queueDepth,
      failedVersions: failedVersions.length,
      failuresByReason,
      slowestDocuments,
    },
  };
}

async function usage(
  actor: AnalyticsActor,
  query: AnalyticsWindowQueryInput
) {
  const range = buildRange(query.days);
  const resolved = await resolveScope(actor);
  const records = await analyticsRepository.listUsageRecords(
    actor.orgId,
    range.from,
    range.to
  );

  const dailyMap = new Map(
    range.dates.map((date) => [
      date,
      createDailyBucket(date),
    ])
  );

  const byModelMap = new Map<
    string,
    {
      model: string | null;
      requests: number;
      promptTokens: number;
      completionTokens: number;
      totalTokens: number;
      estimatedCostUsd: number;
    }
  >();

  const byUserMap = new Map<
    string,
    {
      userId: string;
      email: string;
      displayName: string;
      requests: number;
      promptTokens: number;
      completionTokens: number;
      totalTokens: number;
      estimatedCostUsd: number;
    }
  >();

  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;
  let totalCost = 0;

  for (const record of records) {
    const cost = estimateCostUsd(record);
    const date = dayKey(record.createdAt);
    const bucket =
      dailyMap.get(date) ??
      (() => {
        const fallback = createDailyBucket(date);
        dailyMap.set(date, fallback);
        return fallback;
      })();

    bucket.requests += 1;
    bucket.promptTokens += record.promptTokens;
    bucket.completionTokens += record.completionTokens;
    bucket.totalTokens += record.totalTokens;
    bucket.estimatedCostUsd += cost;

    const modelKey = record.model ?? "unknown";
    const modelBucket =
      byModelMap.get(modelKey) ??
      (() => {
        const created = {
          model: record.model,
          requests: 0,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
        };
        byModelMap.set(modelKey, created);
        return created;
      })();

    modelBucket.requests += 1;
    modelBucket.promptTokens += record.promptTokens;
    modelBucket.completionTokens +=
      record.completionTokens;
    modelBucket.totalTokens += record.totalTokens;
    modelBucket.estimatedCostUsd += cost;

    if (resolved.isOrgWide) {
      const userBucket =
        byUserMap.get(record.userId) ??
        (() => {
          const created = {
            userId: record.userId,
            email: record.user.email,
            displayName: record.user.displayName,
            requests: 0,
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
            estimatedCostUsd: 0,
          };
          byUserMap.set(record.userId, created);
          return created;
        })();

      userBucket.requests += 1;
      userBucket.promptTokens += record.promptTokens;
      userBucket.completionTokens +=
        record.completionTokens;
      userBucket.totalTokens += record.totalTokens;
      userBucket.estimatedCostUsd += cost;
    }

    promptTokens += record.promptTokens;
    completionTokens += record.completionTokens;
    totalTokens += record.totalTokens;
    totalCost += cost;
  }

  const daily = Array.from(dailyMap.values())
    .map((bucket) => ({
      ...bucket,
      estimatedCostUsd: round(
        bucket.estimatedCostUsd,
        8
      ),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const byModel = Array.from(byModelMap.values())
    .map((bucket) => ({
      ...bucket,
      estimatedCostUsd: round(
        bucket.estimatedCostUsd,
        8
      ),
    }))
    .sort(
      (a, b) =>
        b.totalTokens - a.totalTokens ||
        (a.model ?? "unknown").localeCompare(
          b.model ?? "unknown"
        )
    );

  const byUser = Array.from(byUserMap.values())
    .map((bucket) => ({
      ...bucket,
      estimatedCostUsd: round(
        bucket.estimatedCostUsd,
        8
      ),
    }))
    .sort(
      (a, b) =>
        b.totalTokens - a.totalTokens ||
        a.userId.localeCompare(b.userId)
    );

  return {
    generatedAt: new Date().toISOString(),
    scope: {
      kind: resolved.isOrgWide
        ? ("organization" as const)
        : ("organization_aggregate" as const),
      collectionIds: null,
    },
    range: rangeResponse(range),
    currency: "USD",
    pricing: {
      priceTable: config.llmPriceTable,
      defaultPrice: config.llmDefaultPrice,
    },
    perUserAvailable: resolved.isOrgWide,
    totals: {
      requests: records.length,
      promptTokens,
      completionTokens,
      totalTokens,
      estimatedCostUsd: round(totalCost, 8),
    },
    daily,
    byModel,
    byUser: resolved.isOrgWide ? byUser : [],
  };
}

function retrieval(actor: AnalyticsActor) {
  return {
    ...retrievalSummary(),
    orgId: actor.orgId,
  };
}

function normalizeQuestion(question: string): string {
  return question
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

async function unanswered(
  actor: AnalyticsActor,
  query: AnalyticsUnansweredQueryInput
) {
  if (actor.role !== "ORG_ADMIN") {
    throw new AppError(
      403,
      "ORG_ADMIN_REQUIRED",
      "Unanswered questions analytics is available to organization admins only"
    );
  }

  const range = buildRange(query.days);
  const [
    assistants,
    abstentionsInWindow,
  ] = await Promise.all([
    analyticsRepository.listAbstainedAssistants(
      actor.orgId,
      range.from,
      range.to,
      MAX_UNANSWERED_SCAN
    ),
    analyticsRepository.countAbstainedAssistants(
      actor.orgId,
      range.from,
      range.to
    ),
  ]);

  const conversationIds = Array.from(
    new Set(
      assistants.map((assistant) => assistant.conversationId)
    )
  );

  const userMessages =
    await analyticsRepository.listUserMessagesForConversations(
      actor.orgId,
      conversationIds,
      range.to
    );

  const userMessagesByConversation = new Map<
    string,
    typeof userMessages
  >();

  for (const message of userMessages) {
    const list =
      userMessagesByConversation.get(
        message.conversationId
      ) ?? [];
    list.push(message);
    userMessagesByConversation.set(
      message.conversationId,
      list
    );
  }

  const grouped = new Map<
    string,
    {
      question: string;
      count: number;
      lastAskedAt: Date;
    }
  >();

  for (const assistant of assistants) {
    const messages =
      userMessagesByConversation.get(
        assistant.conversationId
      ) ?? [];

    let matchedQuestion: string | null = null;

    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const candidate = messages[i];

      if (
        candidate &&
        candidate.createdAt.getTime() <=
          assistant.createdAt.getTime()
      ) {
        matchedQuestion = candidate.content;
        break;
      }
    }

    if (!matchedQuestion) {
      continue;
    }

    const cleaned = matchedQuestion
      .trim()
      .replace(/\s+/g, " ");

    if (!cleaned) {
      continue;
    }

    const key = normalizeQuestion(cleaned);
    const existing = grouped.get(key);

    if (existing) {
      existing.count += 1;

      if (
        assistant.createdAt.getTime() >
        existing.lastAskedAt.getTime()
      ) {
        existing.lastAskedAt = assistant.createdAt;
        existing.question = cleaned;
      }
    } else {
      grouped.set(key, {
        question: cleaned,
        count: 1,
        lastAskedAt: assistant.createdAt,
      });
    }
  }

  const questions = Array.from(grouped.values())
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.lastAskedAt.getTime() -
          a.lastAskedAt.getTime()
    )
    .slice(0, query.limit)
    .map((entry) => ({
      question: entry.question,
      count: entry.count,
      lastAskedAt: entry.lastAskedAt.toISOString(),
    }));

  return {
    generatedAt: new Date().toISOString(),
    scope: {
      kind: "organization" as const,
    },
    range: rangeResponse(range),
    abstentionsInWindow,
    scannedAbstentions: assistants.length,
    questions,
  };
}

export const analyticsService = {
  overview,
  usage,
  retrieval,
  unanswered,
  // Exported for focused unit tests / reuse
  estimateCostUsd,
  resolveModelPrice,
};

export type DocumentQueueDepthResponse = DocumentQueueDepth;
export type AnalyticsBaseInput = AnalyticsBaseQueryInput;
