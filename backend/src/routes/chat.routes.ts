import { Router } from "express";

import { chatController } from "../controllers/chat.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requireOrgAccess } from "../middleware/organization.middleware";
import { requirePermission } from "../middleware/permission.middleware";
import { chatRateLimiter } from "../middleware/rate-limit.middleware";
import {
  validateBody,
  validateQuery,
} from "../middleware/validate.middleware";
import {
  chatSchema,
  chatStreamQuerySchema,
} from "../validators/chat.validator";

export const chatRouter = Router();

/**
 * POST /api/v1/chat?stream=true|false
 *
 * body: { orgId, conversationId?, question, topK? }
 */
chatRouter.post(
  "/",
  requireAuth,
  validateBody(chatSchema),
  validateQuery(chatStreamQuerySchema),
  requireOrgAccess,
  requirePermission("CHAT_ASK"),
  chatRateLimiter,
  chatController.chat
);
