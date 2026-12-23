import { Queue } from "bullmq";
import IORedis from "ioredis";

import { config } from "../config";
import { logger } from "../utils/logger";

export const DOCUMENT_INGESTION_QUEUE =
  "document-ingestion";

export type DocumentIngestionJobData = {
  orgId: string;
  collectionId: string;
  documentId: string;
  versionId: string;
  versionNumber: number;
  storagePath: string;
  indexGeneration: number;
};

export function createRedisConnection(): IORedis {
  const connection = new IORedis(config.redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });

  connection.on("error", (error) => {
    logger.error(
      { err: error },
      "document ingestion redis error"
    );
  });

  return connection;
}

// Queue aur Worker apna-apna connection use karte hain.
// Ek hi connection share karne se shutdown/blocking me problem hoti hai.
const redisConnection = createRedisConnection();

export const documentIngestionQueue =
  new Queue<DocumentIngestionJobData>(
    DOCUMENT_INGESTION_QUEUE,
    {
      connection: redisConnection,

      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 5_000,
        },
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 500 },
      },
    }
  );

export async function enqueueDocumentIngestion(
  data: DocumentIngestionJobData
): Promise<string | null> {
  const job = await documentIngestionQueue.add(
    "ingest-document-version",
    data,
    {
      // Deterministic jobId se same version ka duplicate job nahi banega.
      jobId: `ingest-${data.versionId}-g${data.indexGeneration}`,
    }
  );

  return job.id ? String(job.id) : null;
}

export async function closeDocumentIngestionQueue(): Promise<void> {
  await documentIngestionQueue.close();
  redisConnection.disconnect();
}

export type DocumentQueueDepth = {
  available: boolean;
  waiting: number;
  active: number;
  delayed: number;
  total: number;
  truncated: boolean;
};

const QUEUE_DEPTH_SCAN_LIMIT = 1000;
const QUEUE_DEPTH_TIMEOUT_MS = 1000;

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;

  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(message));
    }, timeoutMs);
    timer.unref?.();
  });

  return Promise.race([promise, timeout]).finally(() => {
    if (timer) {
      clearTimeout(timer);
    }
  });
}

/**
 * Org-scoped queue depth for analytics.
 *
 * BullMQ me orgId queue key ka part nahi hai, isliye waiting/active/delayed
 * jobs ka bounded window padhkar us org (aur manager ke case me uski
 * collections) ke jobs count karte hain. Redis down/timeout hone par
 * analytics endpoint fail nahi hota; available=false return hota hai.
 */
export async function getDocumentIngestionQueueDepthForOrg(
  orgId: string,
  collectionIds: string[] | null = null
): Promise<DocumentQueueDepth> {
  const states = ["waiting", "active", "delayed"] as const;
  const counts = {
    waiting: 0,
    active: 0,
    delayed: 0,
  };
  let truncated = false;

  if (collectionIds !== null && collectionIds.length === 0) {
    return {
      available: true,
      waiting: 0,
      active: 0,
      delayed: 0,
      total: 0,
      truncated: false,
    };
  }

  const collectionSet = collectionIds
    ? new Set(collectionIds)
    : null;

  try {
    for (const state of states) {
      const jobs = await withTimeout(
        documentIngestionQueue.getJobs(
          state,
          0,
          QUEUE_DEPTH_SCAN_LIMIT - 1,
          true
        ),
        QUEUE_DEPTH_TIMEOUT_MS,
        `queue depth ${state} timed out`
      );

      if (jobs.length >= QUEUE_DEPTH_SCAN_LIMIT) {
        truncated = true;
      }

      for (const job of jobs) {
        const data = job.data;

        if (!data || data.orgId !== orgId) {
          continue;
        }

        if (
          collectionSet &&
          !collectionSet.has(data.collectionId)
        ) {
          continue;
        }

        counts[state] += 1;
      }
    }
  } catch (error) {
    logger.warn(
      { err: error, orgId },
      "document ingestion queue depth unavailable"
    );

    return {
      available: false,
      waiting: 0,
      active: 0,
      delayed: 0,
      total: 0,
      truncated: false,
    };
  }

  return {
    available: true,
    ...counts,
    total: counts.waiting + counts.active + counts.delayed,
    truncated,
  };
}