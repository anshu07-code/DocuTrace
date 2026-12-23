import type { Prisma, Role } from "@prisma/client";

import { config } from "../config";
import { withTransaction } from "../db";
import {
  conversationRepository,
  type ConversationRecord,
} from "../repositories/conversation.repository";
import {
  messageRepository,
  type MessageRecord,
} from "../repositories/message.repository";
import { AppError } from "../utils/errors";
import { logger } from "../utils/logger";
import {
  measureStage,
  observeStageDuration,
  recordAnswerMetrics,
} from "../utils/metrics";
import type { ChatInput } from "../validators/chat.validator";
import {
  accessScopeService,
  type AccessibleDocumentSummary,
} from "./access-scope.service";
import {
  aiService,
  type AiCitation,
  type AiConversationTurn,
  type AiTokenUsage,
} from "./ai.service";
import {
  parseStoredCitations,
  type CitationReadView,
  type CitationSnapshot,
  type MessageReadView,
} from "./conversation.service";

export type ChatActor = {
  orgId: string;
  userId: string;
  role: Role;
};

export type ChatResult = {
  conversation: ConversationRecord;
  conversationId: string;
  conversationTitle: string;
  userMessage: MessageReadView;
  assistantMessage: MessageReadView;
  answer: string;
  citations: CitationReadView[];
  abstained: boolean;
  generatorModel: string | null;
  latencyMs: number;
  usage: AiTokenUsage;
  rewrittenQuestion: string;
};

export type ChatStreamEvent = {
  event: "meta" | "token" | "done" | "error";
  data: Record<string, unknown>;
};

export type PreparedChatStream = {
  conversationId: string;
  conversationTitle: string;
  userMessageId: string;
  events: AsyncGenerator<ChatStreamEvent>;
};

type PreparedConversation = {
  conversation: ConversationRecord;
  history: AiConversationTurn[];
  newTitle?: string;
};

type StartedTurn = {
  conversation: ConversationRecord;
  userMessage: MessageRecord;
  history: AiConversationTurn[];
};

function deriveConversationTitle(question: string): string {
  const cleaned = question.replace(/\s+/g, " ").trim();
  if (cleaned.length === 0) {
    return "New conversation";
  }
  if (cleaned.length <= 80) {
    return cleaned;
  }
  return `${cleaned.slice(0, 77).trimEnd()}...`;
}

function estimateTokens(text: string): number {
  const cleaned = text.trim();
  if (cleaned.length === 0) {
    return 0;
  }
  return Math.max(1, Math.ceil(cleaned.length / 4));
}

function normalizeUsage(
  usage: AiTokenUsage,
  answer: string,
  abstained: boolean,
  rewrittenQuestion: string
): AiTokenUsage {
  let promptTokens = Math.max(
    0,
    Math.floor(usage.promptTokens)
  );
  let completionTokens = Math.max(
    0,
    Math.floor(usage.completionTokens)
  );
  let totalTokens = Math.max(
    0,
    Math.floor(usage.totalTokens)
  );

  // Provider metadata na ho (e.g. fake generator) aur answer real ho to
  // deterministic estimate use karte hain; real metadata ko override nahi.
  if (
    promptTokens === 0 &&
    completionTokens === 0 &&
    totalTokens === 0 &&
    !abstained
  ) {
    promptTokens = estimateTokens(rewrittenQuestion);
    completionTokens = estimateTokens(answer);
    totalTokens = promptTokens + completionTokens;
  }

  if (totalTokens === 0) {
    totalTokens = promptTokens + completionTokens;
  }

  return {
    promptTokens,
    completionTokens,
    totalTokens,
  };
}

function freshMessageView(
  message: MessageRecord
): MessageReadView {
  return {
    ...message,
    citations: parseStoredCitations(
      message.citations
    ).map((citation) => ({
      ...citation,
      sourceRemoved: false,
    })),
  };
}

/**
 * AI citation ko immutable snapshot me convert karta hai.
 *
 * Authorization authority backend hai: agar AI kisi aise document ka
 * citation bheje jo current AccessScope me nahi hai, use drop kar dete hain.
 */
function enrichCitations(
  citations: AiCitation[],
  documents: AccessibleDocumentSummary[]
): CitationSnapshot[] {
  const documentsById = new Map(
    documents.map((document) => [
      document.id,
      document,
    ])
  );

  const snapshots: CitationSnapshot[] = [];

  for (const citation of citations) {
    const document = documentsById.get(
      citation.documentId
    );

    if (!document) {
      logger.warn(
        { documentId: citation.documentId },
        "dropping AI citation outside access scope"
      );
      continue;
    }

    snapshots.push({
      documentId: document.id,
      // Retrieval always active version se hota hai; wahi version pin
      // karte hain taaki historical citation v1 ko point kare even after v2.
      documentVersionId: document.activeVersionId,
      documentTitle: document.title,
      chunkId: citation.chunkId,
      pageStart: citation.pageStart,
      pageEnd: citation.pageEnd,
      quote: citation.quote,
      headingPath: citation.headingPath,
    });
  }

  return snapshots;
}

async function rewriteIfNeeded(
  question: string,
  history: AiConversationTurn[]
): Promise<string> {
  if (history.length === 0) {
    return question;
  }

  try {
    const rewritten = await measureStage(
      "question_rewrite",
      () =>
        aiService.rewriteQuestion({
          question,
          history,
        })
    );
    const cleaned = rewritten.trim();
    return cleaned.length > 0 ? cleaned : question;
  } catch (error) {
    // Rewrite failure se chat ko fail nahi karte; original question
    // retrieval ke liye fallback hai.
    logger.warn(
      { err: error },
      "question rewrite failed; falling back to original question"
    );
    return question;
  }
}

async function prepareConversation(
  actor: ChatActor,
  input: ChatInput
): Promise<PreparedConversation> {
  if (input.conversationId) {
    const conversation =
      await conversationRepository.findForUser(
        actor.orgId,
        actor.userId,
        input.conversationId
      );

    if (!conversation) {
      throw new AppError(
        404,
        "CONVERSATION_NOT_FOUND",
        "Conversation not found"
      );
    }

    const recent =
      await messageRepository.listRecentCompleted(
        actor.orgId,
        conversation.id,
        config.chatHistoryMessages
      );

    const history: AiConversationTurn[] = recent
      .filter((message) => message.content.trim().length > 0)
      .map((message) => ({
        role:
          message.role === "USER"
            ? "user"
            : "assistant",
        content: message.content,
      }));

    const newTitle =
      conversation.title === "New conversation" &&
      recent.length === 0
        ? deriveConversationTitle(input.question)
        : undefined;

    return {
      conversation,
      history,
      newTitle,
    };
  }

  const conversation =
    await conversationRepository.create(
      actor.orgId,
      actor.userId,
      deriveConversationTitle(input.question)
    );

  return {
    conversation,
    history: [],
  };
}

async function startUserTurn(
  actor: ChatActor,
  input: ChatInput
): Promise<StartedTurn> {
  const prepared = await prepareConversation(actor, input);

  const saved = await messageRepository.createUserMessage({
    orgId: actor.orgId,
    conversationId: prepared.conversation.id,
    content: input.question,
    newTitle: prepared.newTitle,
  });

  return {
    conversation: saved.conversation,
    userMessage: saved.message,
    history: prepared.history,
  };
}

async function recordFailedAssistant(params: {
  orgId: string;
  conversationId: string;
  errorCode: string;
  latencyMs: number;
}): Promise<void> {
  try {
    await messageRepository.saveFailedAssistant({
      orgId: params.orgId,
      conversationId: params.conversationId,
      errorCode: params.errorCode,
      latencyMs: params.latencyMs,
    });
  } catch (error) {
    logger.error(
      {
        err: error,
        conversationId: params.conversationId,
        errorCode: params.errorCode,
      },
      "failed to persist failed assistant message"
    );
  }
}

function failureCode(error: unknown): string {
  return error instanceof AppError
    ? error.code
    : "CHAT_FAILED";
}

/**
 * Non-streaming chat:
 * permissions/scope -> rewrite (if history) -> AI answer -> citations
 * snapshot -> message + usage record transaction.
 */
export type ChatPersistCallback = (
  result: ChatResult
) => Promise<void> | void;

async function ask(
  actor: ChatActor,
  input: ChatInput,
  onPersisted?: ChatPersistCallback
): Promise<ChatResult> {
  const startedAt = Date.now();
  const turn = await startUserTurn(actor, input);
  let rewrittenQuestion = input.question;

  try {
    rewrittenQuestion = await rewriteIfNeeded(
      input.question,
      turn.history
    );

    const builtScope = await measureStage(
      "access_scope",
      () => accessScopeService.build(actor)
    );

    const aiAnswer = await measureStage(
      "ai_answer",
      () =>
        aiService.answer({
          question: rewrittenQuestion,
          scope: builtScope.scope,
          topK: input.topK,
        })
    );

    const snapshots = enrichCitations(
      aiAnswer.citations,
      builtScope.documents
    );

    const usage = normalizeUsage(
      aiAnswer.usage,
      aiAnswer.answer,
      aiAnswer.abstained,
      rewrittenQuestion
    );

    recordAnswerMetrics({
      model: aiAnswer.generatorModel,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      totalTokens: usage.totalTokens,
      abstained: aiAnswer.abstained,
    });

    const latencyMs = Math.max(
      0,
      Date.now() - startedAt
    );

    // Assistant message + usage record + audit ek hi short transaction me
    // save hote hain. AI call transaction ke bahar rehti hai taaki DB lock
    // lambi na ho.
    return await withTransaction(async () => {
      const saved =
        await messageRepository.saveAssistantResponse({
          orgId: actor.orgId,
          userId: actor.userId,
          conversationId: turn.conversation.id,
          content: aiAnswer.answer,
          citations:
            snapshots as unknown as Prisma.InputJsonValue,
          abstained: aiAnswer.abstained,
          latencyMs,
          promptTokens: usage.promptTokens,
          completionTokens: usage.completionTokens,
          totalTokens: usage.totalTokens,
          model: aiAnswer.generatorModel,
          promptVersion: aiAnswer.promptVersion,
          retrievalConfigHash:
            aiAnswer.retrievalConfigHash,
        });

      const userMessage = freshMessageView(
        turn.userMessage
      );
      const assistantMessage = freshMessageView(
        saved.message
      );

      const result: ChatResult = {
        conversation: saved.conversation,
        conversationId: saved.conversation.id,
        conversationTitle: saved.conversation.title,
        userMessage,
        assistantMessage,
        answer: aiAnswer.answer,
        citations: assistantMessage.citations,
        abstained: aiAnswer.abstained,
        generatorModel: aiAnswer.generatorModel,
        latencyMs,
        usage,
        rewrittenQuestion,
      };

      if (onPersisted) {
        await onPersisted(result);
      }

      return result;
    });
  } catch (error) {
    await recordFailedAssistant({
      orgId: actor.orgId,
      conversationId: turn.conversation.id,
      errorCode: failureCode(error),
      latencyMs: Math.max(0, Date.now() - startedAt),
    });
    throw error;
  }
}

/**
 * Streaming chat ka setup:
 * - conversation/user message save
 * - rewrite + AccessScope build
 * - upstream AI stream open
 *
 * Ye sab SSE headers bhejne se pehle hota hai, taaki 404/502/504 normal
 * JSON error response ban sake. Uske baad events generator partial tokens
 * proxy karta hai aur sirf `done` par assistant message persist karta hai.
 */
async function prepareStream(
  actor: ChatActor,
  input: ChatInput,
  onPersisted?: ChatPersistCallback
): Promise<PreparedChatStream> {
  const startedAt = Date.now();
  const turn = await startUserTurn(actor, input);
  let rewrittenQuestion = input.question;
  let builtScope: Awaited<
    ReturnType<typeof accessScopeService.build>
  >;
  let opened: Awaited<
    ReturnType<typeof aiService.openAnswerStream>
  >;

  try {
    rewrittenQuestion = await rewriteIfNeeded(
      input.question,
      turn.history
    );

    builtScope = await measureStage(
      "access_scope",
      () => accessScopeService.build(actor)
    );

    opened = await measureStage(
      "ai_answer_stream_open",
      () =>
        aiService.openAnswerStream({
          question: rewrittenQuestion,
          scope: builtScope.scope,
          topK: input.topK,
        })
    );
  } catch (error) {
    await recordFailedAssistant({
      orgId: actor.orgId,
      conversationId: turn.conversation.id,
      errorCode: failureCode(error),
      latencyMs: Math.max(0, Date.now() - startedAt),
    });
    throw error;
  }

  const conversationId = turn.conversation.id;
  const conversationTitle = turn.conversation.title;
  let finalized = false;

  async function persistFailure(
    errorCode: string
  ): Promise<void> {
    if (finalized) {
      return;
    }
    finalized = true;
    await recordFailedAssistant({
      orgId: actor.orgId,
      conversationId,
      errorCode,
      latencyMs: Math.max(0, Date.now() - startedAt),
    });
  }

  async function* events(): AsyncGenerator<ChatStreamEvent> {
    yield {
      event: "meta",
      data: {
        conversationId,
        conversation: turn.conversation,
        userMessage: freshMessageView(
          turn.userMessage
        ),
        rewrittenQuestion,
      },
    };

    try {
      for await (const aiEvent of opened.stream) {
        if (aiEvent.type === "token") {
          yield {
            event: "token",
            data: { text: aiEvent.text },
          };
          continue;
        }

        if (aiEvent.type === "error") {
          await persistFailure("AI_STREAM_ERROR");
          yield {
            event: "error",
            data: {
              code: "AI_STREAM_ERROR",
              message: aiEvent.message,
              conversationId,
              conversationTitle,
            },
          };
          return;
        }

        const aiAnswer = aiEvent.answer;
        const snapshots = enrichCitations(
          aiAnswer.citations,
          builtScope.documents
        );
        const usage = normalizeUsage(
          aiAnswer.usage,
          aiAnswer.answer,
          aiAnswer.abstained,
          rewrittenQuestion
        );
        const latencyMs = Math.max(
          0,
          Date.now() - startedAt
        );

        recordAnswerMetrics({
          model: aiAnswer.generatorModel,
          promptTokens: usage.promptTokens,
          completionTokens: usage.completionTokens,
          totalTokens: usage.totalTokens,
          abstained: aiAnswer.abstained,
        });
        observeStageDuration(
          "ai_answer_stream_total",
          latencyMs
        );

        // Streaming success: assistant message + usage + audit ek hi
        // transaction me. Audit fail hua to message save rollback aur
        // catch block failed placeholder save karega.
        const result = await withTransaction(async () => {
          const saved =
            await messageRepository.saveAssistantResponse({
              orgId: actor.orgId,
              userId: actor.userId,
              conversationId,
              content: aiAnswer.answer,
              citations:
                snapshots as unknown as Prisma.InputJsonValue,
              abstained: aiAnswer.abstained,
              latencyMs,
              promptTokens: usage.promptTokens,
              completionTokens: usage.completionTokens,
              totalTokens: usage.totalTokens,
              model: aiAnswer.generatorModel,
              promptVersion: aiAnswer.promptVersion,
              retrievalConfigHash:
                aiAnswer.retrievalConfigHash,
            });

          const assistantMessage = freshMessageView(
            saved.message
          );

          const chatResult: ChatResult = {
            conversation: saved.conversation,
            conversationId,
            conversationTitle:
              saved.conversation.title,
            userMessage: freshMessageView(
              turn.userMessage
            ),
            assistantMessage,
            answer: aiAnswer.answer,
            citations: assistantMessage.citations,
            abstained: aiAnswer.abstained,
            generatorModel: aiAnswer.generatorModel,
            latencyMs,
            usage,
            rewrittenQuestion,
          };

          if (onPersisted) {
            await onPersisted(chatResult);
          }

          return chatResult;
        });

        finalized = true;

        yield {
          event: "done",
          data: {
            conversationId,
            conversationTitle:
              result.conversationTitle,
            conversation: result.conversation,
            assistantMessage: result.assistantMessage,
            answer: result.answer,
            citations: result.citations,
            abstained: result.abstained,
            generatorModel: result.generatorModel,
            latencyMs: result.latencyMs,
            usage: {
              promptTokens: result.usage.promptTokens,
              completionTokens:
                result.usage.completionTokens,
              totalTokens: result.usage.totalTokens,
            },
            rewrittenQuestion: result.rewrittenQuestion,
          },
        };
        return;
      }

      if (!finalized) {
        await persistFailure("AI_STREAM_ENDED");
        yield {
          event: "error",
          data: {
            code: "AI_STREAM_ENDED",
            message: "Answer stream ended unexpectedly",
            conversationId,
            conversationTitle,
          },
        };
      }
    } catch (error) {
      logger.error(
        { err: error, conversationId },
        "chat stream failed"
      );
      const code = error instanceof AppError
        ? error.code
        : "CHAT_STREAM_FAILED";
      await persistFailure(code);
      yield {
        event: "error",
        data: {
          code,
          message:
            error instanceof AppError
              ? error.message
              : "Answer stream failed",
          conversationId,
          conversationTitle,
        },
      };
    }
  }

  return {
    conversationId,
    conversationTitle,
    userMessageId: turn.userMessage.id,
    events: events(),
  };
}

export const chatService = {
  ask,
  prepareStream,
};
