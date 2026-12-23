import { Router } from "express";

import { platformAdminController } from "../controllers/platform-admin.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requirePlatformAdmin } from "../middleware/platform-admin.middleware";

export const adminRouter = Router();

/**
 * POST /api/v1/admin/organizations/:orgId/suspend
 */
adminRouter.post(
  "/organizations/:orgId/suspend",
  requireAuth,
  requirePlatformAdmin,
  platformAdminController.suspend
);

/**
 * POST /api/v1/admin/organizations/:orgId/unsuspend
 */
adminRouter.post(
  "/organizations/:orgId/unsuspend",
  requireAuth,
  requirePlatformAdmin,
  platformAdminController.unsuspend
);
