import { randomUUID } from "node:crypto";

import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

const { getReadyRedisMock } = vi.hoisted(() => ({
  getReadyRedisMock: vi.fn(() =>
    Promise.reject(new Error("redis unavailable"))
  ),
}));

vi.mock("../../src/utils/redis", () => ({
  getReadyRedis: getReadyRedisMock,
}));

import { createRateLimiter } from "../../src/middleware/rate-limit.middleware";

describe("rate limit Redis outage fallback", () => {
  it("keeps enforcing limits using per-instance memory when Redis is down", async () => {
    const app = express();

    app.use((_req, res, next) => {
      res.locals.requestId = "req-fallback-test";
      next();
    });

    app.get(
      "/limited",
      createRateLimiter({
        prefix: `fallback-${randomUUID()}`,
        windowMs: 60_000,
        limit: 2,
        message: "Too many requests",
        enabled: true,
        keyGenerator: () => "fallback-client",
      }),
      (_req, res) => {
        res.status(200).json({ ok: true });
      }
    );

    await request(app).get("/limited").expect(200);
    await request(app).get("/limited").expect(200);

    const blocked = await request(app).get("/limited");

    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({
      error: {
        code: "RATE_LIMITED",
        requestId: "req-fallback-test",
      },
    });
    expect(getReadyRedisMock).toHaveBeenCalled();
  });
});
