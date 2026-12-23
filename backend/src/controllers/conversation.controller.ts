import type { Request, Response } from "express";
import { z } from "zod";

import { withTransaction } from "../db";
import { getAuth } from "../middleware/auth.middleware";
import { getOrgAccess } from "../middleware/organization.middleware";
import {
  AUDIT_ACTIONS,
  auditService,
} from "../services/audit.service";
import {
  conversationService,
  type ConversationActor,
} from "../services/conversation.service";
import { getAuditRequestMeta } from "../utils/audit-context";
import { AppError } from "../utils/errors";
import type {
  CreateConversationInput,
  ListConversationsQueryInput,
  UpdateConversationInput,
} from "../validators/conversation.validator";

const conversationIdSchema = z.string().uuid();

function getActor(res: Response): ConversationActor {
  const auth = getAuth(res);
  const { organization, membership } = getOrgAccess(res);

  return {
    orgId: organization.id,
    userId: auth.userId,
    role: membership.role,
  };
}

function getConversationIdParam(req: Request): string {
  const parsed = conversationIdSchema.safeParse(
    req.params.conversationId
  );

  if (!parsed.success) {
    throw new AppError(
      400,
      "INVALID_CONVERSATION_ID",
      "Valid conversation id is required"
    );
  }

  return parsed.data;
}

function getValidatedQuery<T>(res: Response): T {
  const query = res.locals.validatedQuery as
    | T
    | undefined;

  if (!query) {
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      "Invalid query parameters"
    );
  }

  return query;
}

export const conversationController = {
  /**
   * POST /api/v1/conversations
   * body: { orgId, title? }
   */
  async create(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const input =
      req.body as CreateConversationInput;

    const conversation = await withTransaction(
      async () => {
        const created = await conversationService.create(
          actor,
          { title: input.title }
        );

        await auditService.log({
          orgId: actor.orgId,
          actorUserId: actor.userId,
          action: AUDIT_ACTIONS.CONVERSATION_CREATED,
          targetType: "conversation",
          targetId: created.id,
          ...getAuditRequestMeta(req, res),
          metadata: {
            title: created.title,
          },
        });

        return created;
      }
    );

    res.status(201).json({ conversation });
  },

  /**
   * GET /api/v1/conversations?orgId=...&search=...&limit=...&offset=...
   */
  async list(
    _req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const query =
      getValidatedQuery<ListConversationsQueryInput>(res);

    const result = await conversationService.list(
      actor,
      query
    );

    res.status(200).json(result);
  },

  /**
   * GET /api/v1/conversations/:conversationId?orgId=...
   */
  async getOne(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const conversationId =
      getConversationIdParam(req);
    getValidatedQuery(res);

    const result = await conversationService.get(
      actor,
      conversationId
    );

    res.status(200).json(result);
  },

  /**
   * PATCH /api/v1/conversations/:conversationId
   * body: { orgId, title }
   */
  async rename(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const conversationId =
      getConversationIdParam(req);
    const input =
      req.body as UpdateConversationInput;

    const conversation = await withTransaction(
      async () => {
        const renamed =
          await conversationService.rename(
            actor,
            conversationId,
            input.title
          );

        await auditService.log({
          orgId: actor.orgId,
          actorUserId: actor.userId,
          action: AUDIT_ACTIONS.CONVERSATION_RENAMED,
          targetType: "conversation",
          targetId: renamed.id,
          ...getAuditRequestMeta(req, res),
          metadata: {
            title: renamed.title,
          },
        });

        return renamed;
      }
    );

    res.status(200).json({ conversation });
  },

  /**
   * DELETE /api/v1/conversations/:conversationId?orgId=...
   *
   * Conversation + uske messages hard delete hote hain; audit event
   * (metadata only) preserve rehta hai.
   */
  async remove(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const conversationId =
      getConversationIdParam(req);
    getValidatedQuery(res);

    await withTransaction(async () => {
      await conversationService.remove(
        actor,
        conversationId
      );

      await auditService.log({
        orgId: actor.orgId,
        actorUserId: actor.userId,
        action: AUDIT_ACTIONS.CONVERSATION_DELETED,
        targetType: "conversation",
        targetId: conversationId,
        ...getAuditRequestMeta(req, res),
        metadata: {},
      });
    });

    res.status(200).json({
      deleted: true,
      conversationId,
    });
  },
};
