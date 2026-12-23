import { z } from "zod";

import { config } from "../config";
import { AppError } from "../utils/errors";
import { logger } from "../utils/logger";
import { parseSseStream } from "../utils/sse";

const aiSearchHitSchema = z.object({
  chunk_id: z.string().min(1),
  document_id: z.string().min(1),
  ordinal: z.number().int().min(0),
  text: z.string(),
  token_count: z.number().int().positive(),
  page_start: z.number().int().min(1),
  page_end: z.number().int().min(1),
  heading_path: z.array(z.string()),
  block_ids: z.array(z.string()).min(1),
  score: z.number(),
  rank: z.number().int().min(1),
});

const aiSearchResponseSchema = z.object({
  hits: z.array(aiSearchHitSchema),
});

const aiCitationSchema = z.object({
  document_id: z.string().min(1),
  document_version_id: z.string().nullable().optional(),
  document_title: z.string().nullable().optional(),
  chunk_id: z.string().min(1),
  page_start: z.number().int().min(1),
  page_end: z.number().int().min(1),
  quote: z.string().min(1),
  heading_path: z.array(z.string()),
});

const aiUsageSchema = z.object({
  prompt_tokens: z.number().int().min(0).default(0),
  completion_tokens: z.number().int().min(0).default(0),
  total_tokens: z.number().int().min(0).default(0),
});

const aiAnswerResponseSchema = z.object({
  answer: z.string(),
  citations: z.array(aiCitationSchema),
  abstained: z.boolean(),
  generator_model: z.string().nullable().optional(),
  prompt_version: z.string().nullable().optional(),
  retrieval_config_hash: z.string().nullable().optional(),
  usage: aiUsageSchema.optional(),
});

const aiRewriteResponseSchema = z.object({
  question: z.string().min(1),
});

const aiStreamTokenSchema = z.object({
  text: z.string(),
});

const aiStreamErrorSchema = z.object({
  message: z.string().optional(),
});

export type AiSearchHit = z.infer<typeof aiSearchHitSchema>;

export type AiCitation = {
  documentId: string;
  documentVersionId: string | null;
  documentTitle: string | null;
  chunkId: string;
  pageStart: number;
  pageEnd: number;
  quote: string;
  headingPath: string[];
};

export type AiTokenUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
};

export type AiAnswer = {
  answer: string;
  citations: AiCitation[];
  abstained: boolean;
  generatorModel: string | null;
  promptVersion: string | null;
  retrievalConfigHash: string | null;
  usage: AiTokenUsage;
};

export type AiConversationTurn = {
  role: "user" | "assistant";
  content: string;
};

export type AiStreamEvent =
  | { type: "token"; text: string }
  | { type: "done"; answer: AiAnswer }
  | { type: "error"; message: string };

export type AccessScopePayload = {
  tenant_id: string;
  user_id: string;
  document_ids: string[];
  allow_all: false;
};

type AiOperation = "search" | "answer" | "rewrite";

function buildAiHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (config.aiServiceToken.trim().length > 0) {
    headers["X-AI-Service-Token"] = config.aiServiceToken;
  }

  return headers;
}

function aiUrl(path: string): string {
  return `${config.aiServiceUrl.replace(/\/+$/, "")}${path}`;
}

function operationCode(
  operation: AiOperation,
  suffix: string
): string {
  return `AI_${operation.toUpperCase()}_${suffix}`;
}

/**
 * AI service ko JSON POST karta hai.
 *
 * Har external call ka timeout fixed hai aur har failure typed AppError
 * me convert hota hai. Isse controllers me ad-hoc try/catch repeat
 * nahi karna padta.
 */
async function postAiJson(params: {
  path: string;
  body: unknown;
  timeoutMs: number;
  operation: AiOperation;
  label: string;
}): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    params.timeoutMs
  );

  let response: Response;
  let raw: string;

  try {
    response = await fetch(aiUrl(params.path), {
      method: "POST",
      headers: buildAiHeaders(),
      body: JSON.stringify(params.body),
      signal: controller.signal,
    });
    raw = await response.text();
  } catch (error) {
    if (
      controller.signal.aborted ||
      (error instanceof Error &&
        error.name === "AbortError")
    ) {
      logger.warn(
        {
          operation: params.operation,
          timeoutMs: params.timeoutMs,
        },
        "AI request timed out"
      );
      throw new AppError(
        504,
        operationCode(params.operation, "TIMEOUT"),
        `${params.label} request timed out`
      );
    }

    logger.error(
      { err: error, operation: params.operation },
      "AI request failed"
    );
    throw new AppError(
      502,
      "AI_SERVICE_UNAVAILABLE",
      `${params.label} service is unavailable`
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    logger.error(
      {
        upstreamStatus: response.status,
        operation: params.operation,
      },
      "AI service returned an error status"
    );
    throw new AppError(
      502,
      "AI_SERVICE_ERROR",
      `${params.label} service returned an error`
    );
  }

  try {
    return raw.length > 0 ? JSON.parse(raw) : null;
  } catch (error) {
    logger.error(
      { err: error, operation: params.operation },
      "AI service returned invalid JSON"
    );
    throw new AppError(
      502,
      "AI_INVALID_RESPONSE",
      `${params.label} service returned an invalid response`
    );
  }
}

function invalidResponse(
  operation: AiOperation,
  label: string,
  issues: unknown
): AppError {
  logger.error(
    { issues, operation },
    "AI response failed schema validation"
  );
  return new AppError(
    502,
    "AI_INVALID_RESPONSE",
    `${label} service returned an invalid response`
  );
}

function normalizeCitation(
  citation: z.infer<typeof aiCitationSchema>
): AiCitation {
  return {
    documentId: citation.document_id,
    documentVersionId:
      citation.document_version_id ?? null,
    documentTitle: citation.document_title ?? null,
    chunkId: citation.chunk_id,
    pageStart: citation.page_start,
    pageEnd: citation.page_end,
    quote: citation.quote,
    headingPath: citation.heading_path,
  };
}

function normalizeUsage(
  usage: z.infer<typeof aiUsageSchema> | undefined
): AiTokenUsage {
  return {
    promptTokens: usage?.prompt_tokens ?? 0,
    completionTokens: usage?.completion_tokens ?? 0,
    totalTokens: usage?.total_tokens ?? 0,
  };
}

function normalizeAnswer(
  raw: z.infer<typeof aiAnswerResponseSchema>
): AiAnswer {
  return {
    answer: raw.answer,
    citations: raw.citations.map(normalizeCitation),
    abstained: raw.abstained,
    generatorModel: raw.generator_model ?? null,
    promptVersion: raw.prompt_version ?? null,
    retrievalConfigHash: raw.retrieval_config_hash ?? null,
    usage: normalizeUsage(raw.usage),
  };
}

async function searchChunks(input: {
  question: string;
  scope: AccessScopePayload;
  topK: number;
}): Promise<AiSearchHit[]> {
  const raw = await postAiJson({
    path: "/v1/search",
    body: {
      question: input.question,
      scope: input.scope,
      top_k: input.topK,
    },
    timeoutMs: config.aiSearchTimeoutMs,
    operation: "search",
    label: "Search",
  });

  const parsed = aiSearchResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw invalidResponse(
      "search",
      "Search",
      parsed.error.issues
    );
  }

  return parsed.data.hits;
}

async function answer(input: {
  question: string;
  scope: AccessScopePayload;
  topK: number;
}): Promise<AiAnswer> {
  const raw = await postAiJson({
    path: "/v1/answer",
    body: {
      question: input.question,
      scope: input.scope,
      top_k: input.topK,
    },
    timeoutMs: config.aiChatTimeoutMs,
    operation: "answer",
    label: "Answer",
  });

  const parsed = aiAnswerResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw invalidResponse(
      "answer",
      "Answer",
      parsed.error.issues
    );
  }

  return normalizeAnswer(parsed.data);
}

async function rewriteQuestion(input: {
  question: string;
  history: AiConversationTurn[];
}): Promise<string> {
  const raw = await postAiJson({
    path: "/v1/rewrite",
    body: {
      question: input.question,
      history: input.history.map((turn) => ({
        role: turn.role,
        content: turn.content,
      })),
    },
    timeoutMs: config.aiChatTimeoutMs,
    operation: "rewrite",
    label: "Rewrite",
  });

  const parsed = aiRewriteResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw invalidResponse(
      "rewrite",
      "Rewrite",
      parsed.error.issues
    );
  }

  return parsed.data.question;
}

/**
 * Streaming answer ke liye upstream connection kholta hai.
 *
 * Fetch yahan hota hai (controller headers bhejne se pehle), taaki
 * connection error normal JSON 502/504 response ban sake. Uske baad
 * `stream` async generator AI SSE events ko typed events me convert
 * karta hai.
 */
async function openAnswerStream(input: {
  question: string;
  scope: AccessScopePayload;
  topK: number;
}): Promise<{ stream: AsyncGenerator<AiStreamEvent> }> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    config.aiChatTimeoutMs
  );

  let response: Response;

  try {
    response = await fetch(aiUrl("/v1/answer/stream"), {
      method: "POST",
      headers: buildAiHeaders(),
      body: JSON.stringify({
        question: input.question,
        scope: input.scope,
        top_k: input.topK,
      }),
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);

    if (
      controller.signal.aborted ||
      (error instanceof Error &&
        error.name === "AbortError")
    ) {
      logger.warn(
        { timeoutMs: config.aiChatTimeoutMs },
        "AI answer stream request timed out"
      );
      throw new AppError(
        504,
        "AI_ANSWER_TIMEOUT",
        "Answer request timed out"
      );
    }

    logger.error(
      { err: error },
      "AI answer stream request failed"
    );
    throw new AppError(
      502,
      "AI_SERVICE_UNAVAILABLE",
      "Answer service is unavailable"
    );
  }

  if (!response.ok) {
    clearTimeout(timer);
    logger.error(
      { upstreamStatus: response.status },
      "AI answer stream returned an error status"
    );
    throw new AppError(
      502,
      "AI_SERVICE_ERROR",
      "Answer service returned an error"
    );
  }

  if (!response.body) {
    clearTimeout(timer);
    logger.error(
      {},
      "AI answer stream response had no body"
    );
    throw new AppError(
      502,
      "AI_INVALID_RESPONSE",
      "Answer service returned an invalid response"
    );
  }

  const rawEvents = parseSseStream(response.body);

  async function* events(): AsyncGenerator<AiStreamEvent> {
    try {
      for await (const raw of rawEvents) {
        if (raw.event === "token") {
          const parsed = aiStreamTokenSchema.safeParse(raw.data);
          if (!parsed.success) {
            throw invalidResponse(
              "answer",
              "Answer",
              parsed.error.issues
            );
          }

          if (parsed.data.text.length > 0) {
            yield { type: "token", text: parsed.data.text };
          }
          continue;
        }

        if (raw.event === "done") {
          const parsed = aiAnswerResponseSchema.safeParse(
            raw.data
          );
          if (!parsed.success) {
            yield {
              type: "error",
              message: "Answer stream returned an invalid response",
            };
            return;
          }

          yield {
            type: "done",
            answer: normalizeAnswer(parsed.data),
          };
          return;
        }

        if (raw.event === "error") {
          const parsed = aiStreamErrorSchema.safeParse(
            raw.data
          );
          yield {
            type: "error",
            message:
              parsed.success && parsed.data.message
                ? parsed.data.message
                : "Generation failed",
          };
          return;
        }
      }

      yield {
        type: "error",
        message: "Answer stream ended unexpectedly",
      };
    } catch (error) {
      if (error instanceof AppError) {
        yield { type: "error", message: error.message };
        return;
      }

      if (controller.signal.aborted) {
        logger.warn(
          { timeoutMs: config.aiChatTimeoutMs },
          "AI answer stream timed out"
        );
        yield {
          type: "error",
          message: "Answer stream timed out",
        };
        return;
      }

      logger.error(
        { err: error },
        "AI answer stream failed"
      );
      yield {
        type: "error",
        message: "Answer stream failed",
      };
    } finally {
      clearTimeout(timer);
      try {
        await rawEvents.return(undefined);
      } catch {
        // Upstream iterator already closed.
      }
    }
  }

  return { stream: events() };
}

export const aiService = {
  searchChunks,
  answer,
  rewriteQuestion,
  openAnswerStream,
};
