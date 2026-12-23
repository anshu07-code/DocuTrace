import { Router } from "express";

import { invitationController } from "../controllers/invitation.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { validateBody } from "../middleware/validate.middleware";
import { acceptInvitationSchema } from "../validators/invitation.validator";

export const invitationRouter = Router();

/**
 * POST /api/v1/invitations/accept
 *
 * Logged-in user apna invite accept karta hai.
 */
invitationRouter.post(
  "/accept",
  requireAuth,
  validateBody(acceptInvitationSchema),
  invitationController.accept
);