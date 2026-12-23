import type { Response } from "express";
import {
  ipKeyGenerator,
  rateLimit,
  type ClientRateLimitInfo,
  type Options,
  type RateLimitRequestHandler,
  type Store,
  type ValueDeterminingMiddleware,
} from "express-rate-limit";

import { config } from "../config";
import { getReadyRedis } from "../utils/redis";
import { getRouteLabel } from "../utils/http-route";
import { logger } from "../utils/logger";
import { withTimeout } from "../utils/timeout";

const REDIS_INCREMENT_SCRIPT = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`;

const REDIS_DECREMENT_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if current and tonumber(current) > 0 then
  redis.call('DECR', KEYS[1])
end
return 1
`;

const REDIS_GET_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if not current then
  return nil
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  ttl = 0
end
return {tonumber(current), ttl}
`;

type MemoryEntry = {
  totalHits: number;
  resetAt: number;
};

/**
 * Redis-backed fixed-window store with automatic in-memory fallback.
 *
 * ADV deployment me multiple backend replicas same Redis counters share karte
 * hain. Redis down hone par login/chat/upload poori tarah band na hon, isliye
 * per-instance memory fallback use hota hai (CORE behavior).
 */
export class ResilientRateLimitStore implements Store {
  localKeys = false;

  private readonly memory = new Map<string, MemoryEntry>();
  private windowMs: number;
  private redisFallbackActive = false;

  constructor(
    public readonly prefix: string,
    windowMs: number,
    private readonly redisTimeoutMs = 750
  ) {
    this.windowMs = windowMs;
  }

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private redisKey(key: string): string {
    return `docutrace:ratelimit:${this.prefix}:${key}`;
  }

  private memoryIncrement(key: string): ClientRateLimitInfo {
    const now = Date.now();
    const existing = this.memory.get(key);

    if (!existing || existing.resetAt <= now) {
      const resetAt = now + this.windowMs;
      this.memory.set(key, {
        totalHits: 1,
        resetAt,
      });
      return {
        totalHits: 1,
        resetTime: new Date(resetAt),
      };
    }

    existing.totalHits += 1;
    return {
      totalHits: existing.totalHits,
      resetTime: new Date(existing.resetAt),
    };
  }

  private getMemory(key: string): ClientRateLimitInfo | undefined {
    const existing = this.memory.get(key);

    if (!existing) {
      return undefined;
    }

    if (existing.resetAt <= Date.now()) {
      this.memory.delete(key);
      return undefined;
    }

    return {
      totalHits: existing.totalHits,
      resetTime: new Date(existing.resetAt),
    };
  }

  private markRedisUnavailable(error: unknown): void {
    if (!this.redisFallbackActive) {
      this.redisFallbackActive = true;
      logger.warn(
        { err: error, limiter: this.prefix },
        "rate limit Redis unavailable; using in-memory fallback"
      );
    }
  }

  private markRedisAvailable(): void {
    if (this.redisFallbackActive) {
      this.redisFallbackActive = false;
      logger.info(
        { limiter: this.prefix },
        "rate limit Redis connection restored"
      );
    }
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const memoryKey = key;

    try {
      const redis = await withTimeout(
        getReadyRedis(),
        this.redisTimeoutMs,
        "rate limit redis connect timed out"
      );

      if (!redis) {
        this.markRedisUnavailable(new Error("redis not ready"));
        return this.memoryIncrement(memoryKey);
      }

      const result = (await withTimeout(
        redis.eval(
          REDIS_INCREMENT_SCRIPT,
          1,
          this.redisKey(key),
          String(this.windowMs)
        ),
        this.redisTimeoutMs,
        "rate limit redis eval timed out"
      )) as [number, number];

      const totalHits = Number(result?.[0]);
      const ttlMs = Number(result?.[1]);

      if (!Number.isFinite(totalHits) || totalHits < 1) {
        throw new Error("invalid redis rate limit response");
      }

      this.markRedisAvailable();

      return {
        totalHits,
        resetTime: new Date(
          Date.now() +
            (Number.isFinite(ttlMs) && ttlMs > 0
              ? ttlMs
              : this.windowMs)
        ),
      };
    } catch (error) {
      this.markRedisUnavailable(error);
      return this.memoryIncrement(memoryKey);
    }
  }

  async decrement(key: string): Promise<void> {
    const memory = this.memory.get(key);
    if (memory && memory.totalHits > 0) {
      memory.totalHits -= 1;
      if (memory.totalHits === 0) {
        this.memory.delete(key);
      }
    }

    try {
      const redis = await withTimeout(
        getReadyRedis(),
        this.redisTimeoutMs,
        "rate limit redis connect timed out"
      );

      if (!redis) {
        return;
      }

      await withTimeout(
        redis.eval(
          REDIS_DECREMENT_SCRIPT,
          1,
          this.redisKey(key)
        ),
        this.redisTimeoutMs,
        "rate limit redis decrement timed out"
      );
    } catch (error) {
      this.markRedisUnavailable(error);
    }
  }

  async get(
    key: string
  ): Promise<ClientRateLimitInfo | undefined> {
    try {
      const redis = await withTimeout(
        getReadyRedis(),
        this.redisTimeoutMs,
        "rate limit redis connect timed out"
      );

      if (!redis) {
        return this.getMemory(key);
      }

      const result = (await withTimeout(
        redis.eval(
          REDIS_GET_SCRIPT,
          1,
          this.redisKey(key)
        ),
        this.redisTimeoutMs,
        "rate limit redis get timed out"
      )) as [number, number] | null;

      if (!result) {
        return undefined;
      }

      const totalHits = Number(result[0]);
      const ttlMs = Number(result[1]);

      if (!Number.isFinite(totalHits)) {
        return undefined;
      }

      this.markRedisAvailable();

      return {
        totalHits,
        resetTime: new Date(
          Date.now() +
            (Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : 0)
        ),
      };
    } catch (error) {
      this.markRedisUnavailable(error);
      return this.getMemory(key);
    }
  }

  async resetKey(key: string): Promise<void> {
    const memory = this.memory.get(key);
    if (memory) {
      this.memory.delete(key);
    }

    try {
      const redis = await withTimeout(
        getReadyRedis(),
        this.redisTimeoutMs,
        "rate limit redis connect timed out"
      );

      if (!redis) {
        return;
      }

      await withTimeout(
        redis.del(this.redisKey(key)),
        this.redisTimeoutMs,
        "rate limit redis reset timed out"
      );
    } catch (error) {
      this.markRedisUnavailable(error);
    }
  }

  async resetAll(): Promise<void> {
    this.memory.clear();

    try {
      const redis = await withTimeout(
        getReadyRedis(),
        this.redisTimeoutMs,
        "rate limit redis connect timed out"
      );

      if (!redis) {
        return;
      }

      const keys = await withTimeout(
        redis.keys(`docutrace:ratelimit:${this.prefix}:*`),
        this.redisTimeoutMs,
        "rate limit redis keys timed out"
      );

      if (keys.length > 0) {
        await withTimeout(
          redis.del(...keys),
          this.redisTimeoutMs,
          "rate limit redis reset all timed out"
        );
      }
    } catch (error) {
      this.markRedisUnavailable(error);
    }
  }

  async shutdown(): Promise<void> {
    // Shared Redis counters ko shutdown par delete nahi karte;
    // warna ek replica restart karte hi sab users ka quota reset ho jayega.
    this.memory.clear();
  }
}

export type RateLimiterOptions = {
  prefix: string;
  limit: number;
  windowMs: number;
  message: string;
  keyGenerator: ValueDeterminingMiddleware<string>;
  enabled?: boolean;
};

export function createRateLimiter(
  options: RateLimiterOptions
): RateLimitRequestHandler {
  const enabled =
    options.enabled ?? config.rateLimitEnabled;

  const store = new ResilientRateLimitStore(
    options.prefix,
    options.windowMs
  );

  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    store,
    skip: () => !enabled,
    keyGenerator: options.keyGenerator,
    handler: (req, res, _next, optionsUsed) => {
      const requestId = res.locals.requestId ?? null;

      logger.warn(
        {
          requestId,
          method: req.method,
          route: getRouteLabel(req),
          limiter: options.prefix,
          limit: optionsUsed.limit,
          windowMs: optionsUsed.windowMs,
        },
        "rate limit exceeded"
      );

      res.status(optionsUsed.statusCode).json({
        error: {
          code: "RATE_LIMITED",
          message: options.message,
          requestId,
        },
      });
    },
  });
}

/**
 * Login endpoints: per-IP strict limit (default 5/min).
 */
export const loginRateLimiter = createRateLimiter({
  prefix: "auth-login",
  limit: config.rateLimits.login.limit,
  windowMs: config.rateLimits.login.windowMs,
  message: "Too many login attempts, please try again later",
  keyGenerator: (req) =>
    `ip:${ipKeyGenerator(req.ip ?? "unknown")}`,
});

export const registerRateLimiter = createRateLimiter({
  prefix: "auth-register",
  limit: config.rateLimits.authRecovery.limit,
  windowMs: config.rateLimits.authRecovery.windowMs,
  message: "Too many registration attempts, please try again later",
  keyGenerator: (req) =>
    `ip:${ipKeyGenerator(req.ip ?? "unknown")}`,
});

export const emailRecoveryRateLimiter = createRateLimiter({
  prefix: "auth-email-recovery",
  limit: config.rateLimits.authRecovery.limit,
  windowMs: config.rateLimits.authRecovery.windowMs,
  message: "Too many email requests, please try again later",
  keyGenerator: (req) =>
    `ip:${ipKeyGenerator(req.ip ?? "unknown")}`,
});

export const authTokenRateLimiter = createRateLimiter({
  prefix: "auth-token",
  limit: config.rateLimits.authRecovery.limit,
  windowMs: config.rateLimits.authRecovery.windowMs,
  message: "Too many token attempts, please try again later",
  keyGenerator: (req) =>
    `ip:${ipKeyGenerator(req.ip ?? "unknown")}`,
});

function getAuthUserId(res: Response): string | null {
  const auth = res.locals.auth as
    | { userId?: unknown }
    | undefined;

  return typeof auth?.userId === "string"
    ? auth.userId
    : null;
}

function getOrgId(res: Response): string | null {
  const organization = res.locals.organization as
    | { id?: unknown }
    | undefined;
  const auth = res.locals.auth as
    | { orgId?: unknown }
    | undefined;

  if (typeof organization?.id === "string") {
    return organization.id;
  }

  if (typeof auth?.orgId === "string") {
    return auth.orgId;
  }

  return null;
}

/**
 * Chat: per user within org (default 10/min/user).
 */
export const chatRateLimiter = createRateLimiter({
  prefix: "chat",
  limit: config.rateLimits.chat.limit,
  windowMs: config.rateLimits.chat.windowMs,
  message: "Too many chat requests, please slow down",
  keyGenerator: (_req, res) => {
    const userId = getAuthUserId(res) ?? "anonymous";
    const orgId = getOrgId(res) ?? "no-org";
    return `user:${userId}:org:${orgId}`;
  },
});

/**
 * Document uploads: per org (default 20/hour/org).
 */
export const uploadRateLimiter = createRateLimiter({
  prefix: "upload",
  limit: config.rateLimits.upload.limit,
  windowMs: config.rateLimits.upload.windowMs,
  message: "Upload limit reached for this organization, please try again later",
  keyGenerator: (_req, res) => {
    const orgId = getOrgId(res) ?? "no-org";
    return `org:${orgId}`;
  },
});
