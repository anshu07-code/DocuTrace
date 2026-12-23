import { Router } from "express";

import { conversationController } from "../controllers/conversation.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requireOrgAccess } from "../middleware/organization.middleware";
import { requirePermission } from "../middleware/permission.middleware";
import {
  validateBody,
  validateQuery,
} from "../middleware/validate.middleware";
import {
  conversationOrgQuerySchema,
  createConversationSchema,
  listConversationsQuerySchema,
  updateConversationSchema,
} from "../validators/conversation.validator";

export const conversationRouter = Router();

/**
 * POST /api/v1/conversations
 * body: { orgId, title? }
 */
conversationRouter.post(
  "/",
  requireAuth,
  validateBody(createConversationSchema),
  requireOrgAccess,
  requirePermission("CHAT_ASK"),
  conversationController.create
);

/**
 * GET /api/v1/conversations?orgId=...&search=...&limit=...&offset=...
 */
conversationRouter.get(
  "/",
  requireAuth,
  validateQuery(listConversationsQuerySchema),
  requireOrgAccess,
  requirePermission("CHAT_ASK"),
  conversationController.list
);

/**
 * GET /api/v1/conversations/:conversationId?orgId=...
 */
conversationRouter.get(
  "/:conversationId",
  requireAuth,
  validateQuery(conversationOrgQuerySchema),
  requireOrgAccess,
  requirePermission("CHAT_ASK"),
  conversationController.getOne
);

/**
 * PATCH /api/v1/conversations/:conversationId
 * body: { orgId, title }
 */
conversationRouter.patch(
  "/:conversationId",
  requireAuth,
  validateBody(updateConversationSchema),
  requireOrgAccess,
  requirePermission("CHAT_ASK"),
  conversationController.rename
);

/**
 * DELETE /api/v1/conversations/:conversationId?orgId=...
 */
conversationRouter.delete(
  "/:conversationId",
  requireAuth,
  validateQuery(conversationOrgQuerySchema),
  requireOrgAccess,
  requirePermission("CHAT_ASK"),
  conversationController.remove
);
