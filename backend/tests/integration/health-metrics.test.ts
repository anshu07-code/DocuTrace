import { describe, expect, it, vi } from "vitest";
import request from "supertest";

import { app } from "../../src/app";

describe("health, readiness and metrics", () => {
  it("returns readiness ok when database, redis and AI are ready", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));

    const response = await request(app).get("/health/ready");

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
    expect(response.body.checks.database.status).toBe("ok");
    expect(response.body.checks.redis.status).toBe("ok");
    expect(response.body.checks.aiService.status).toBe("ok");
    expect(response.body.checks.aiService.latencyMs).toEqual(
      expect.any(Number)
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      "http://ai.test/health/ready",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("returns 503 with component details when AI readiness fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 503 })
    );

    const response = await request(app).get("/health/ready");

    expect(response.status).toBe(503);
    expect(response.body.status).toBe("not_ready");
    expect(response.body.checks.database.status).toBe("ok");
    expect(response.body.checks.redis.status).toBe("ok");
    expect(response.body.checks.aiService.status).toBe("error");
    expect(typeof response.body.checks.aiService.latencyMs).toBe(
      "number"
    );
  });

  it("exposes Prometheus metrics with normalized HTTP labels and queue state", async () => {
    await request(app).get("/health/live").expect(200);
    await request(app).get("/api/v1/auth/me").expect(401);

    const response = await request(app).get("/metrics");

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain(
      "text/plain"
    );

    const text = response.text;

    expect(text).toContain("docutrace_http_request_duration_seconds");
    expect(text).toContain("docutrace_http_requests_total");
    expect(text).toContain(
      "docutrace_http_request_errors_total"
    );
    expect(text).toContain(
      "docutrace_document_ingest_duration_seconds"
    );
    expect(text).toContain("docutrace_document_ingest_jobs_total");
    expect(text).toContain(
      "docutrace_retrieval_stage_duration_seconds"
    );
    expect(text).toContain("docutrace_llm_tokens_total");
    expect(text).toContain("docutrace_chat_abstentions_total");
    expect(text).toContain("docutrace_cache_lookups_total");
    expect(text).toContain(
      "docutrace_document_ingestion_queue_jobs"
    );
    expect(text).toContain(
      "docutrace_document_ingestion_queue_available"
    );
    expect(text).toMatch(/docutrace_process_cpu_user_seconds_total/);

    expect(text).toContain('route="/health/live"');
    expect(text).toContain('route="/api/v1/auth/me"');
    expect(text).toContain('status_code="401"');
    expect(text).toContain('service="docutrace-backend"');

    expect(text).toContain(
      'docutrace_cache_lookups_total{cache="retrieval",result="hit",service="docutrace-backend"} 0'
    );
    expect(text).toContain(
      'docutrace_cache_lookups_total{cache="retrieval",result="miss",service="docutrace-backend"} 0'
    );
  });
});
