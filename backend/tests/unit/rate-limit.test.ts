import { randomUUID } from "node:crypto";

import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import {
  ResilientRateLimitStore,
  createRateLimiter,
} from "../../src/middleware/rate-limit.middleware";

function buildLimitedApp(options?: {
  enabled?: boolean;
  limit?: number;
  keyGenerator?: (req: express.Request) => string;
}) {
  const app = express();

  app.use((_req, res, next) => {
    res.locals.requestId = "req-rate-limit-test";
    next();
  });

  app.get(
    "/limited",
    createRateLimiter({
      prefix: `test-${randomUUID()}`,
      windowMs: 60_000,
      limit: options?.limit ?? 2,
      message: "Too many requests",
      enabled: options?.enabled ?? true,
      keyGenerator:
        options?.keyGenerator ?? (() => "default-client"),
    }),
    (_req, res) => {
      res.status(200).json({ ok: true });
    }
  );

  return app;
}

describe("rate limit middleware", () => {
  it("allows requests up to the limit and returns a stable 429 envelope", async () => {
    const app = buildLimitedApp({
      enabled: true,
      limit: 2,
      keyGenerator: () => "client-a",
    });

    await request(app).get("/limited").expect(200);
    await request(app).get("/limited").expect(200);

    const blocked = await request(app).get("/limited");

    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({
      error: {
        code: "RATE_LIMITED",
        requestId: "req-rate-limit-test",
      },
    });
    expect(blocked.headers["retry-after"]).toBeDefined();
    expect(blocked.headers["ratelimit-policy"]).toBeDefined();
  });

  it("keys buckets independently per key generator output", async () => {
    const app = buildLimitedApp({
      enabled: true,
      limit: 1,
      keyGenerator: (req) =>
        String(req.header("x-test-client") ?? "missing"),
    });

    await request(app)
      .get("/limited")
      .set("x-test-client", "user-a")
      .expect(200);
    await request(app)
      .get("/limited")
      .set("x-test-client", "user-b")
      .expect(200);

    await request(app)
      .get("/limited")
      .set("x-test-client", "user-a")
      .expect(429);
  });

  it("passes through when disabled", async () => {
    const app = buildLimitedApp({
      enabled: false,
      limit: 1,
      keyGenerator: () => "disabled-client",
    });

    for (let i = 0; i < 4; i += 1) {
      await request(app).get("/limited").expect(200);
    }
  });

  it("store supports increment, decrement, reset and cleanup", async () => {
    const prefix = `store-${randomUUID()}`;
    const store = new ResilientRateLimitStore(prefix, 60_000);

    try {
      const first = await store.increment("key");
      const second = await store.increment("key");

      expect(first.totalHits).toBe(1);
      expect(second.totalHits).toBe(2);

      await store.decrement("key");
      const afterDecrement = await store.get("key");
      expect(afterDecrement?.totalHits).toBe(1);

      await store.resetKey("key");
      const afterReset = await store.get("key");
      expect(afterReset).toBeUndefined();
    } finally {
      await store.resetKey("key");
      await store.shutdown();
    }
  });
});
