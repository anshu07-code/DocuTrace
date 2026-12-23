import {
  UnrecoverableError,
  Worker,
  type Job,
} from "bullmq";
import type IORedis from "ioredis";

import { config } from "../config";
import {
  DOCUMENT_INGESTION_QUEUE,
  createRedisConnection,
  type DocumentIngestionJobData,
} from "../queues/document.queue";
import { documentRepository } from "../repositories/document.repository";
import { storageService } from "../services/storage.service";
import { logger } from "../utils/logger";
import { recordIngestOutcome } from "../utils/metrics";

/**
 * In codes ko retry karne ka koi fayda nahi:
 * file hi unsupported/corrupt/khaali hai ya page limit se badi hai.
 */
const PERMANENT_INGESTION_CODES = new Set([
  "UNSUPPORTED_FILE_TYPE",
  "PARSE_FAILED",
  "TOO_MANY_PAGES",
  "EMPTY_DOCUMENT",
  "EMPTY_FILE",
]);

class PermanentIngestionError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "PermanentIngestionError";
  }
}

class RetryableIngestionError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "RetryableIngestionError";
  }
}

type AiIngestResponse = {
  org_id: string;
  collection_id: string;
  document_id: string;
  version_id: string;
  page_count: number;
  chunk_count: number;
  page_coverage_percent: number;
  chunker_version: string;
  embedding_model: string;
  low_text: boolean;
};

let worker: Worker<DocumentIngestionJobData> | null = null;
let workerConnection: IORedis | null = null;

function extractErrorCode(error: unknown): string {
  if (
    error instanceof PermanentIngestionError ||
    error instanceof RetryableIngestionError
  ) {
    return error.code;
  }

  if (
    error instanceof Error &&
    error.name === "TimeoutError"
  ) {
    return "AI_INGEST_TIMEOUT";
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code ===
      "string"
  ) {
    return (error as { code: string }).code.slice(
      0,
      64
    );
  }

  if (
    error instanceof Error &&
    error.name === "AbortError"
  ) {
    return "AI_INGEST_TIMEOUT";
  }

  return "INGESTION_FAILED";
}

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : String(error);
}

function isAiIngestResponse(
  value: unknown
): value is AiIngestResponse {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const body = value as Record<string, unknown>;

  return (
    typeof body.page_count === "number" &&
    typeof body.chunk_count === "number" &&
    typeof body.page_coverage_percent ===
      "number" &&
    typeof body.chunker_version === "string" &&
    typeof body.embedding_model === "string" &&
    typeof body.low_text === "boolean"
  );
}

function parseJsonBody(raw: string): unknown {
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function extractAiError(
  body: unknown,
  status: number
): { code: string; message: string } {
  if (typeof body === "object" && body !== null) {
    const detail = (body as { detail?: unknown }).detail;

    if (
      typeof detail === "object" &&
      detail !== null
    ) {
      const record = detail as Record<
        string,
        unknown
      >;

      return {
        code:
          typeof record.code === "string"
            ? record.code
            : "AI_INGEST_FAILED",
        message:
          typeof record.message === "string"
            ? record.message
            : `AI ingest failed with status ${status}`,
      };
    }

    if (typeof detail === "string") {
      return {
        code: "AI_INGEST_FAILED",
        message: detail,
      };
    }
  }

  return {
    code: "AI_INGEST_FAILED",
    message: `AI ingest failed with status ${status}`,
  };
}

async function callAiIngest(input: {
  orgId: string;
  collectionId: string;
  documentId: string;
  versionId: string;
  fileBuffer: Buffer;
  originalFilename: string;
  mimeType: string;
}): Promise<AiIngestResponse> {
  const form = new FormData();

  form.append("org_id", input.orgId);
  form.append("collection_id", input.collectionId);
  form.append("document_id", input.documentId);
  form.append("version_id", input.versionId);
  // AI chunks ko inactive state me store karega.
  // Final DB transaction metadata + chunks dono activate karega.
  form.append("activate", "false");

  form.append(
    "file",
    new Blob([new Uint8Array(input.fileBuffer)], {
      type:
        input.mimeType ||
        "application/octet-stream",
    }),
    input.originalFilename
  );

  const headers: Record<string, string> = {};

  if (config.aiServiceToken) {
    headers["X-AI-Service-Token"] =
      config.aiServiceToken;
  }

  let response: Response;

  try {
    response = await fetch(
      `${config.aiServiceUrl.replace(/\/+$/, "")}/v1/ingest`,
      {
        method: "POST",
        headers,
        body: form,
        signal: AbortSignal.timeout(
          config.aiIngestTimeoutMs
        ),
      }
    );
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" ||
        error.name === "AbortError");

    throw new RetryableIngestionError(
      timedOut
        ? "AI_INGEST_TIMEOUT"
        : "AI_SERVICE_UNAVAILABLE",
      `AI ingest request failed: ${errorMessage(error)}`
    );
  }

  const body = parseJsonBody(
    await response.text()
  );

  if (!response.ok) {
    const parsed = extractAiError(
      body,
      response.status
    );

    if (
      response.status === 415 ||
      PERMANENT_INGESTION_CODES.has(parsed.code)
    ) {
      throw new PermanentIngestionError(
        parsed.code,
        parsed.message
      );
    }

    throw new RetryableIngestionError(
      parsed.code,
      parsed.message
    );
  }

  if (!isAiIngestResponse(body)) {
    throw new RetryableIngestionError(
      "AI_INGEST_INVALID_RESPONSE",
      "AI ingest returned an invalid response"
    );
  }

  return body;
}

async function processIngestionJob(
  job: Job<DocumentIngestionJobData>
): Promise<Record<string, unknown>> {
  const startedAt = Date.now();
  const {
    orgId,
    collectionId,
    documentId,
    versionId,
    indexGeneration,
    storagePath,
  } = job.data;

  const attempts = job.opts.attempts ?? 1;
  const isFinalAttempt =
    job.attemptsMade + 1 >= attempts;

  const version =
    await documentRepository.findVersionForIngestion(
      orgId,
      versionId
    );

  if (!version) {
    throw new UnrecoverableError(
      "VERSION_NOT_FOUND: document version no longer exists"
    );
  }

  // Stale job: naya generation/reindex already chal raha hai,
  // ya version kisi aur document/collection/storage path ka hai.
  if (
    version.indexGeneration !== indexGeneration ||
    version.documentId !== documentId ||
    version.document.collectionId !==
      collectionId ||
    version.storagePath !== storagePath
  ) {
    logger.warn(
      {
        jobId: job.id,
        orgId,
        documentId,
        versionId,
        jobGeneration: indexGeneration,
        currentGeneration:
          version.indexGeneration,
      },
      "skipping stale document ingestion job"
    );

    return {
      skipped: true,
      reason: "stale-generation",
    };
  }

  if (version.document.deletedAt) {
    logger.info(
      {
        jobId: job.id,
        orgId,
        documentId,
        versionId,
      },
      "skipping ingestion for deleted document"
    );

    return {
      skipped: true,
      reason: "document-deleted",
    };
  }

  try {
    const downloading =
      await documentRepository.markVersionIngestionState(
        orgId,
        versionId,
        indexGeneration,
        {
          status: "PROCESSING",
          stage: "downloading",
          errorCode: null,
        }
      );

    if (downloading.count === 0) {
      return {
        skipped: true,
        reason: "stale-generation",
      };
    }

    const fileBuffer =
      await storageService.downloadObject(
        version.storagePath
      );

    const ingesting =
      await documentRepository.markVersionIngestionState(
        orgId,
        versionId,
        indexGeneration,
        {
          stage: "ingesting",
        }
      );

    if (ingesting.count === 0) {
      return {
        skipped: true,
        reason: "stale-generation",
      };
    }

    const result = await callAiIngest({
      orgId,
      collectionId,
      documentId,
      versionId,
      fileBuffer,
      originalFilename: version.originalFilename,
      mimeType: version.mimeType,
    });

    const finalizing =
      await documentRepository.markVersionIngestionState(
        orgId,
        versionId,
        indexGeneration,
        {
          stage: "finalizing",
        }
      );

    if (finalizing.count === 0) {
      return {
        skipped: true,
        reason: "stale-generation",
      };
    }

    const completed =
      await documentRepository.completeVersionIngestion(
        {
          orgId,
          documentId,
          versionId,
          indexGeneration,
          pageCount: result.page_count,
          chunkCount: result.chunk_count,
          pageCoveragePercent:
            result.page_coverage_percent,
          chunkerVersion: result.chunker_version,
          embeddingModel: result.embedding_model,
          lowText: result.low_text,
        }
      );

    if (!completed.updated) {
      logger.warn(
        {
          jobId: job.id,
          orgId,
          documentId,
          versionId,
        },
        "ingestion finished but version is no longer current"
      );

      return {
        skipped: true,
        reason: "stale-generation",
      };
    }

    recordIngestOutcome(
      "success",
      Date.now() - startedAt
    );

    logger.info(
      {
        jobId: job.id,
        orgId,
        documentId,
        versionId,
        versionNumber: completed.versionNumber,
        chunkCount: result.chunk_count,
        pageCount: result.page_count,
        pageCoveragePercent:
          result.page_coverage_percent,
        lowText: result.low_text,
      },
      "document version ingested"
    );

    return {
      status: result.low_text
        ? "INDEXED_LOW_TEXT"
        : "INDEXED",
      chunkCount: result.chunk_count,
    };
  } catch (error) {
    const code = extractErrorCode(error);
    const permanent =
      error instanceof PermanentIngestionError;

    if (permanent || isFinalAttempt) {
      recordIngestOutcome(
        "failure",
        Date.now() - startedAt
      );

      try {
        await documentRepository.failVersionIngestion(
          orgId,
          documentId,
          versionId,
          indexGeneration,
          code
        );
      } catch (markError) {
        logger.error(
          {
            err: markError,
            jobId: job.id,
            orgId,
            documentId,
            versionId,
            attempt: job.attemptsMade + 1,
          },
          "failed to persist document ingestion failure"
        );
      }
    }

    if (permanent) {
      logger.warn(
        {
          err: error,
          jobId: job.id,
          orgId,
          documentId,
          versionId,
          errorCode: code,
        },
        "document ingestion permanently failed"
      );

      throw new UnrecoverableError(
        `${code}: ${errorMessage(error)}`
      );
    }

    logger.error(
      {
        err: error,
        jobId: job.id,
        orgId,
        documentId,
        versionId,
        errorCode: code,
        attempt: job.attemptsMade + 1,
        isFinalAttempt,
      },
      "document ingestion attempt failed"
    );

    throw error;
  }
}

export function startDocumentIngestionWorker(): Worker<DocumentIngestionJobData> | null {
  if (worker) {
    return worker;
  }

  if (!config.startDocumentWorker) {
    logger.info(
      "document ingestion worker is disabled"
    );
    return null;
  }

  workerConnection = createRedisConnection();

  const activeWorker =
    new Worker<DocumentIngestionJobData>(
      DOCUMENT_INGESTION_QUEUE,
      processIngestionJob,
      {
        connection: workerConnection,
        concurrency:
          config.ingestionWorkerConcurrency,
        // Bade PDF ka embedding/storage 2-3 min le sakta hai.
        lockDuration: 300_000,
      }
    );

  activeWorker.on("completed", (job) => {
    logger.info(
      {
        jobId: job.id,
        documentId: job.data.documentId,
        versionId: job.data.versionId,
      },
      "document ingestion job completed"
    );
  });

  activeWorker.on("failed", (job, error) => {
    if (!job) {
      return;
    }

    logger.error(
      {
        err: error,
        jobId: job.id,
        documentId: job.data.documentId,
        versionId: job.data.versionId,
        attemptsMade: job.attemptsMade,
      },
      "document ingestion job failed"
    );

    // Stalled job ya worker ke bahar hui final failure bhi DB me dikhni chahiye.
    const attempts = job.opts.attempts ?? 1;

    if (job.attemptsMade < attempts) {
      return;
    }

    void documentRepository
      .failVersionIngestion(
        job.data.orgId,
        job.data.documentId,
        job.data.versionId,
        job.data.indexGeneration,
        extractErrorCode(error)
      )
      .catch((markError) => {
        logger.error(
          {
            err: markError,
            jobId: job?.id,
          },
          "failed to persist final job failure"
        );
      });
  });

  activeWorker.on("error", (error) => {
    logger.error(
      { err: error },
      "document ingestion worker error"
    );
  });

  worker = activeWorker;

  logger.info(
    {
      queue: DOCUMENT_INGESTION_QUEUE,
      concurrency:
        config.ingestionWorkerConcurrency,
    },
    "document ingestion worker started"
  );

  return activeWorker;
}

export async function stopDocumentIngestionWorker(): Promise<void> {
  const activeWorker = worker;
  const connection = workerConnection;

  worker = null;
  workerConnection = null;

  if (activeWorker) {
    await activeWorker.close();
  }

  connection?.disconnect();
}
