import { describe, expect, it } from "vitest";
import request from "supertest";

import { app } from "../../src/app";

describe("test harness smoke", () => {
  it("serves liveness without touching external services", async () => {
    const response = await request(app).get("/health/live");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });
});
