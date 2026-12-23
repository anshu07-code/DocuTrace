import type { Request, Response } from "express";

import { getAuth } from "../middleware/auth.middleware";
import { getOrgAccess } from "../middleware/organization.middleware";
import {
  AUDIT_ACTIONS,
  auditService,
} from "../services/audit.service";
import {
  chatService,
  type ChatActor,
  type ChatResult,
} from "../services/chat.service";
import { getAuditRequestMeta } from "../utils/audit-context";
import { logger } from "../utils/logger";
import { writeSse } from "../utils/sse";
import type {
  ChatInput,
  ChatStreamQueryInput,
} from "../validators/chat.validator";

function getActor(res: Response): ChatActor {
  const auth = getAuth(res);
  const { organization, membership } = getOrgAccess(res);

  return {
    orgId: organization.id,
    userId: auth.userId,
    role: membership.role,
  };
}

function isStreamRequested(res: Response): boolean {
  const query = res.locals.validatedQuery as
    | ChatStreamQueryInput
    | undefined;
  return query?.stream === true;
}

async function auditChatResult(
  req: Request,
  res: Response,
  actor: ChatActor,
  result: ChatResult,
  streaming: boolean
): Promise<void> {
  await auditService.log({
    orgId: actor.orgId,
    actorUserId: actor.userId,
    action: AUDIT_ACTIONS.CHAT_ASKED,
    targetType: "conversation",
    targetId: result.conversationId,
    ...getAuditRequestMeta(req, res),
    metadata: {
      conversationId: result.conversationId,
      userMessageId: result.userMessage.id,
      assistantMessageId: result.assistantMessage.id,
      streaming,
      abstained: result.abstained,
      latencyMs: result.latencyMs,
      model: result.generatorModel,
      totalTokens: result.usage.totalTokens,
    },
  });
}

export const chatController = {
  /**
   * POST /api/v1/chat
   * body: { orgId, conversationId?, question, topK? }
   * query: ?stream=true (SSE)
   */
  async chat(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const input = req.body as ChatInput;

    if (!isStreamRequested(res)) {
      const result = await chatService.ask(
        actor,
        input,
        async (chatResult) => {
          await auditChatResult(
            req,
            res,
            actor,
            chatResult,
            false
          );
        }
      );

      res.status(200).json(result);
      return;
    }

    // CHAT_ASKED audit assistant message + usage save ke same DB
    // transaction me likha jata hai (streaming me `done` par).
    const prepared = await chatService.prepareStream(
      actor,
      input,
      async (chatResult) => {
        await auditChatResult(
          req,
          res,
          actor,
          chatResult,
          true
        );
      }
    );

    res.status(200);
    res.setHeader(
      "Content-Type",
      "text/event-stream; charset=utf-8"
    );
    res.setHeader(
      "Cache-Control",
      "no-cache, no-transform"
    );
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    try {
      for await (const event of prepared.events) {
        if (res.writableEnded || res.destroyed) {
          break;
        }
        writeSse(res, event.event, event.data);
      }
    } catch (error) {
      logger.error(
        {
          err: error,
          conversationId: prepared.conversationId,
        },
        "failed to stream chat response"
      );

      if (!res.writableEnded && !res.destroyed) {
        try {
          writeSse(res, "error", {
            code: "CHAT_STREAM_FAILED",
            message: "Answer stream failed",
            conversationId: prepared.conversationId,
          });
        } catch {
          // Client already disconnected.
        }
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  },
};
