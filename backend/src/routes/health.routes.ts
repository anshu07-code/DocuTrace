import { Router } from "express";

import { config } from "../config";
import { prisma } from "../db";
import { logger } from "../utils/logger";
import { pingRedis } from "../utils/redis";
import { withTimeout } from "../utils/timeout";

export const healthRouter = Router();

type CheckResult = {
  status: "ok" | "error";
  latencyMs: number;
};

async function runCheck(
  fn: () => Promise<void>
): Promise<CheckResult> {
  const startedAt = Date.now();

  try {
    await fn();
    return {
      status: "ok",
      latencyMs: Date.now() - startedAt,
    };
  } catch {
    return {
      status: "error",
      latencyMs: Date.now() - startedAt,
    };
  }
}

async function checkDatabase(): Promise<void> {
  await withTimeout(
    prisma.$queryRaw`SELECT 1`,
    config.readinessTimeoutMs,
    "database readiness check timed out"
  );
}

async function checkAiService(): Promise<void> {
  const url = `${config.aiServiceUrl.replace(/\/+$/, "")}/health/ready`;
  const response = await fetch(url, {
    method: "GET",
    signal: AbortSignal.timeout(config.readinessTimeoutMs),
  });

  // Response body consume/cancel karo taaki connection leak na ho.
  await response.body?.cancel().catch(() => undefined);

  if (!response.ok) {
    throw new Error(`AI service not ready: ${response.status}`);
  }
}

/**
 * Liveness: process zinda hai ya nahi.
 *
 * Isme database check nahi karte.
 * Warna DB down hone par orchestrator container ko
 * galat tarike se restart kar sakta hai.
 */
healthRouter.get("/live", (_req, res) => {
  res.status(200).json({
    status: "ok",
  });
});

/**
 * Readiness: app traffic lene ke liye ready hai ya nahi.
 *
 * Teeno dependency checks parallel chalte hain, har check ka
 * timeout fixed hai. Koi bhi down ho to 503 with component status.
 */
healthRouter.get("/ready", async (_req, res) => {
  const [database, redisReady, aiService] =
    await Promise.all([
      runCheck(checkDatabase),
      runCheck(async () => {
        const ok = await pingRedis(config.readinessTimeoutMs);
        if (!ok) {
          throw new Error("redis not ready");
        }
      }),
      runCheck(checkAiService),
    ]);

  const checks = {
    database,
    redis: redisReady,
    aiService,
  };

  const ready =
    database.status === "ok" &&
    redisReady.status === "ok" &&
    aiService.status === "ok";

  if (!ready) {
    logger.warn(
      {
        database: database.status,
        redis: redisReady.status,
        aiService: aiService.status,
      },
      "readiness check failed"
    );
  }

  res.status(ready ? 200 : 503).json({
    status: ready ? "ok" : "not_ready",
    checks,
  });
});
