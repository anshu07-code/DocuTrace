import IORedis from "ioredis";

import { config } from "../config";
import { logger } from "./logger";
import { withTimeout } from "./timeout";

let redisClient: IORedis | null = null;
let lastConnectAttemptAt = 0;
const REDIS_CONNECT_RETRY_INTERVAL_MS = 1_000;

/**
 * General-purpose Redis connection (not for BullMQ blocking commands).
 *
 * - lazyConnect: process start par Redis down ho to crash na ho.
 * - enableOfflineQueue=false: commands turant fail hon, caller fallback kar sake.
 * - chhota commandTimeout: rate-limit/readiness request ko indefinitely block na kare.
 *
 * BullMQ apni alag connection banata hai kyunki usko
 * maxRetriesPerRequest=null aur blocking commands chahiye.
 */
export function getRedisClient(): IORedis {
  if (!redisClient) {
    redisClient = new IORedis(config.redisUrl, {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: config.readinessTimeoutMs,
      commandTimeout: config.redisCommandTimeoutMs,
      retryStrategy(times) {
        return Math.min(times * 500, 5_000);
      },
    });

    redisClient.on("error", (error) => {
      logger.warn(
        { err: error },
        "redis client connection error"
      );
    });
  }

  return redisClient;
}

/**
 * Redis ko ready state me laane ki koshish.
 * Redis down ho to null return karta hai, throw nahi karta.
 */
export async function getReadyRedis(
  forceConnectAttempt = false
): Promise<IORedis | null> {
  const client = getRedisClient();

  if (client.status === "ready") {
    return client;
  }

  if (client.status === "wait" || client.status === "end") {
    const now = Date.now();

    if (
      !forceConnectAttempt &&
      now - lastConnectAttemptAt <
        REDIS_CONNECT_RETRY_INTERVAL_MS
    ) {
      return null;
    }

    lastConnectAttemptAt = now;

    try {
      await withTimeout(
        client.connect(),
        config.readinessTimeoutMs,
        "redis connect timed out"
      );
    } catch {
      return null;
    }
  }

  return (client.status as string) === "ready" ? client : null;
}

/**
 * Readiness check ke liye PING.
 */
export async function pingRedis(
  timeoutMs = config.readinessTimeoutMs
): Promise<boolean> {
  try {
    const client = await withTimeout(
      getReadyRedis(true),
      timeoutMs,
      "redis connect timed out"
    );

    if (!client) {
      return false;
    }

    const pong = await withTimeout(
      client.ping(),
      timeoutMs,
      "redis ping timed out"
    );

    return pong === "PONG";
  } catch (error) {
    logger.warn({ err: error }, "redis ping failed");
    return false;
  }
}

export async function closeRedisClient(): Promise<void> {
  const client = redisClient;
  redisClient = null;

  if (!client) {
    return;
  }

  try {
    if (client.status === "ready") {
      await client.quit();
    } else {
      client.disconnect();
    }
  } catch {
    client.disconnect();
  }
}
