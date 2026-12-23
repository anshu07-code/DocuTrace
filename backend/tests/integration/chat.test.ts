import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

import { app } from "../../src/app";
import { AUDIT_ACTIONS } from "../../src/services/audit.service";
import {
  auditRowsForRequest,
  bearer,
  createOrganization,
  createVerifiedUser,
  resetDatabase,
} from "../helpers/api";

function metricValue(metricsText: string, metricName: string): number {
  const match = metricsText.match(
    new RegExp(
      `^${metricName}(?:\\{[^}]*\\})?\\s+([0-9.eE+-]+)$`,
      "m"
    )
  );

  if (!match?.[1]) {
    return 0;
  }

  return Number(match[1]);
}

function findMetricLine(
  metricsText: string,
  metricName: string,
  requiredParts: string[]
): string {
  const line = metricsText
    .split("\n")
    .find(
      (candidate) =>
        candidate.startsWith(`${metricName}{`) &&
        requiredParts.every((part) => candidate.includes(part))
    );

  if (!line) {
    throw new Error(
      `metric line not found: ${metricName} ${requiredParts.join(" ")}`
    );
  }

  return line;
}

describe("chat metrics instrumentation", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it("records LLM tokens, abstentions, stage latency and chat audit", async () => {
    const { user } = await createVerifiedUser();
    const organization = await createOrganization(
      user.id,
      "Metrics Org"
    );
    const model = `test-model-${randomUUID()}`;

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          answer:
            "I could not find this in the documents I can access.",
          citations: [],
          abstained: true,
          generator_model: model,
          prompt_version: "test-prompt-v1",
          retrieval_config_hash: "test-config",
          usage: {
            prompt_tokens: 120,
            completion_tokens: 30,
            total_tokens: 150,
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      )
    );

    const beforeMetrics = await request(app)
      .get("/metrics")
      .expect(200);
    const abstentionsBefore = metricValue(
      beforeMetrics.text,
      "docutrace_chat_abstentions_total"
    );

    const requestId = randomUUID();
    const chatResponse = await request(app)
      .post("/api/v1/chat")
      .set("Authorization", bearer(user.id))
      .set("x-request-id", requestId)
      .send({
        orgId: organization.id,
        question: "What is not in the documents?",
      });

    expect(chatResponse.status).toBe(200);
    expect(chatResponse.body.abstained).toBe(true);
    expect(chatResponse.body.usage).toMatchObject({
      promptTokens: 120,
      completionTokens: 30,
      totalTokens: 150,
    });

    const auditRows = await auditRowsForRequest(requestId);
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]?.action).toBe(
      AUDIT_ACTIONS.CHAT_ASKED
    );
    expect(auditRows[0]?.orgId).toBe(organization.id);

    const metricsResponse = await request(app)
      .get("/metrics")
      .expect(200);
    const metricsText = metricsResponse.text;

    const promptLine = findMetricLine(
      metricsText,
      "docutrace_llm_tokens_total",
      ['type="prompt"', `model="${model}"`]
    );
    const completionLine = findMetricLine(
      metricsText,
      "docutrace_llm_tokens_total",
      ['type="completion"', `model="${model}"`]
    );
    const totalLine = findMetricLine(
      metricsText,
      "docutrace_llm_tokens_total",
      ['type="total"', `model="${model}"`]
    );

    expect(promptLine.endsWith(" 120")).toBe(true);
    expect(completionLine.endsWith(" 30")).toBe(true);
    expect(totalLine.endsWith(" 150")).toBe(true);

    expect(
      metricValue(
        metricsText,
        "docutrace_chat_abstentions_total"
      )
    ).toBe(abstentionsBefore + 1);

    expect(
      findMetricLine(
        metricsText,
        "docutrace_retrieval_stage_duration_seconds_count",
        ['stage="access_scope"']
      )
    ).toBeDefined();
    expect(
      findMetricLine(
        metricsText,
        "docutrace_retrieval_stage_duration_seconds_count",
        ['stage="ai_answer"']
      )
    ).toBeDefined();
  });
});
