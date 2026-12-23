import { Router } from "express";

import { analyticsController } from "../controllers/analytics.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requireOrgAccess } from "../middleware/organization.middleware";
import { requirePermission } from "../middleware/permission.middleware";
import { validateQuery } from "../middleware/validate.middleware";
import {
  analyticsBaseQuerySchema,
  analyticsUnansweredQuerySchema,
  analyticsWindowQuerySchema,
} from "../validators/analytics.validator";

export const analyticsRouter = Router();

/**
 * Analytics endpoints org-scoped hain:
 * auth -> query validation -> org membership -> analytics:view.
 */
analyticsRouter.get(
  "/overview",
  requireAuth,
  validateQuery(analyticsWindowQuerySchema),
  requireOrgAccess,
  requirePermission("ANALYTICS_VIEW"),
  analyticsController.overview
);

analyticsRouter.get(
  "/usage",
  requireAuth,
  validateQuery(analyticsWindowQuerySchema),
  requireOrgAccess,
  requirePermission("ANALYTICS_VIEW"),
  analyticsController.usage
);

analyticsRouter.get(
  "/retrieval",
  requireAuth,
  validateQuery(analyticsBaseQuerySchema),
  requireOrgAccess,
  requirePermission("ANALYTICS_VIEW"),
  analyticsController.retrieval
);

analyticsRouter.get(
  "/unanswered",
  requireAuth,
  validateQuery(analyticsUnansweredQuerySchema),
  requireOrgAccess,
  requirePermission("ANALYTICS_VIEW"),
  analyticsController.unanswered
);
