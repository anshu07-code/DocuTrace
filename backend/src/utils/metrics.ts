import {
  collectDefaultMetrics,
  Counter,
  Gauge,
  Histogram,
  Registry,
} from "prom-client";

import { documentIngestionQueue } from "../queues/document.queue";
import { logger } from "./logger";
import { withTimeout } from "./timeout";

export const metricsRegistry = new Registry();

metricsRegistry.setDefaultLabels({
  service: "docutrace-backend",
});

// Process/Node metrics (CPU, memory, event loop, GC, etc.)
collectDefaultMetrics({
  register: metricsRegistry,
  prefix: "docutrace_",
});

const httpLabels = [
  "method",
  "route",
  "status_code",
] as const;

export const httpRequestDurationSeconds =
  new Histogram({
    name: "docutrace_http_request_duration_seconds",
    help: "HTTP request duration in seconds",
    labelNames: httpLabels,
    buckets: [
      0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5,
      10, 30, 60,
    ],
    registers: [metricsRegistry],
  });

export const httpRequestsTotal = new Counter({
  name: "docutrace_http_requests_total",
  help: "Total HTTP requests",
  labelNames: httpLabels,
  registers: [metricsRegistry],
});

export const httpRequestErrorsTotal = new Counter({
  name: "docutrace_http_request_errors_total",
  help: "Total HTTP requests with status >= 400",
  labelNames: httpLabels,
  registers: [metricsRegistry],
});

export const ingestDurationSeconds = new Histogram({
  name: "docutrace_document_ingest_duration_seconds",
  help: "Document ingestion job duration in seconds",
  labelNames: ["outcome"] as const,
  buckets: [
    0.1, 0.5, 1, 2.5, 5, 10, 30, 60, 120, 300,
  ],
  registers: [metricsRegistry],
});

export const ingestJobsTotal = new Counter({
  name: "docutrace_document_ingest_jobs_total",
  help: "Document ingestion jobs by final outcome",
  labelNames: ["outcome"] as const,
  registers: [metricsRegistry],
});

export const retrievalStageDurationSeconds =
  new Histogram({
    name: "docutrace_retrieval_stage_duration_seconds",
    help: "Backend-observed retrieval/chat stage duration in seconds",
    labelNames: ["stage"] as const,
    buckets: [
      0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5,
      10, 30, 60,
    ],
    registers: [metricsRegistry],
  });

export const llmTokensTotal = new Counter({
  name: "docutrace_llm_tokens_total",
  help: "LLM tokens consumed by model and token type",
  labelNames: ["type", "model"] as const,
  registers: [metricsRegistry],
});

export const chatAbstentionsTotal = new Counter({
  name: "docutrace_chat_abstentions_total",
  help: "Chat answers that abstained from answering",
  registers: [metricsRegistry],
});

export const cacheLookupsTotal = new Counter({
  name: "docutrace_cache_lookups_total",
  help: "Cache lookups by cache name and result (hit/miss)",
  labelNames: ["cache", "result"] as const,
  registers: [metricsRegistry],
});

// Retrieval cache is a later layer; series ko 0 se initialize karte hain
// taaki dashboards/alert queries ka structure pehle se ready ho.
cacheLookupsTotal.inc(
  { cache: "retrieval", result: "hit" },
  0
);
cacheLookupsTotal.inc(
  { cache: "retrieval", result: "miss" },
  0
);

const QUEUE_STATES = [
  "waiting",
  "active",
  "delayed",
  "completed",
  "failed",
] as const;

export const queueDepthGauge = new Gauge({
  name: "docutrace_document_ingestion_queue_jobs",
  help: "Document ingestion queue jobs by state",
  labelNames: ["state"] as const,
  registers: [metricsRegistry],
});

export const queueAvailableGauge = new Gauge({
  name: "docutrace_document_ingestion_queue_available",
  help: "Whether Redis queue metrics were readable (1/0)",
  registers: [metricsRegistry],
});

const QUEUE_METRICS_TIMEOUT_MS = 1_500;

export function observeHttpRequest(params: {
  method: string;
  route: string;
  statusCode: number;
  durationSeconds: number;
}): void {
  const labels = {
    method: params.method.toUpperCase(),
    route: params.route,
    status_code: String(params.statusCode),
  };

  httpRequestDurationSeconds.observe(
    labels,
    Math.max(0, params.durationSeconds)
  );
  httpRequestsTotal.inc(labels);

  if (params.statusCode >= 400) {
    httpRequestErrorsTotal.inc(labels);
  }
}

export function observeStageDuration(
  stage: string,
  durationMs: number
): void {
  retrievalStageDurationSeconds.observe(
    { stage },
    Math.max(0, durationMs) / 1000
  );
}

export async function measureStage<T>(
  stage: string,
  fn: () => Promise<T>
): Promise<T> {
  const startedAt = process.hrtime.bigint();

  try {
    return await fn();
  } finally {
    const seconds =
      Number(process.hrtime.bigint() - startedAt) / 1_000_000_000;
    retrievalStageDurationSeconds.observe(
      { stage },
      Math.max(0, seconds)
    );
  }
}

export function recordIngestOutcome(
  outcome: "success" | "failure",
  durationMs: number
): void {
  ingestDurationSeconds.observe(
    { outcome },
    Math.max(0, durationMs) / 1000
  );
  ingestJobsTotal.inc({ outcome });
}

function normalizeModelLabel(model: string | null): string {
  const raw = (model ?? "").trim();

  if (!raw) {
    return "unknown";
  }

  const cleaned = raw
    .replace(/[^A-Za-z0-9._:-]/g, "_")
    .slice(0, 80);

  return cleaned.length > 0 ? cleaned : "unknown";
}

export function recordAnswerMetrics(params: {
  model: string | null;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  abstained: boolean;
}): void {
  const model = normalizeModelLabel(params.model);

  llmTokensTotal.inc(
    { type: "prompt", model },
    Math.max(0, params.promptTokens)
  );
  llmTokensTotal.inc(
    { type: "completion", model },
    Math.max(0, params.completionTokens)
  );
  llmTokensTotal.inc(
    { type: "total", model },
    Math.max(0, params.totalTokens)
  );

  if (params.abstained) {
    chatAbstentionsTotal.inc();
  }
}

export function recordCacheLookup(
  cache: string,
  hit: boolean
): void {
  cacheLookupsTotal.inc({
    cache,
    result: hit ? "hit" : "miss",
  });
}

export async function refreshQueueMetrics(): Promise<void> {
  try {
    const counts = await withTimeout(
      documentIngestionQueue.getJobCounts(...QUEUE_STATES),
      QUEUE_METRICS_TIMEOUT_MS,
      "queue metrics timed out"
    );

    for (const state of QUEUE_STATES) {
      const value = counts[state];
      queueDepthGauge.set(
        { state },
        typeof value === "number" ? value : 0
      );
    }

    queueAvailableGauge.set(1);
  } catch (error) {
    queueAvailableGauge.set(0);
    logger.warn(
      { err: error },
      "failed to refresh document ingestion queue metrics"
    );
  }
}

export async function getMetricsText(): Promise<string> {
  await refreshQueueMetrics();
  return metricsRegistry.metrics();
}

export function getMetricsContentType(): string {
  return metricsRegistry.contentType;
}
