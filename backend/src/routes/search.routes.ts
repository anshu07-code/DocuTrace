import { Router } from "express";

import { searchController } from "../controllers/search.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requireOrgAccess } from "../middleware/organization.middleware";
import { validateBody } from "../middleware/validate.middleware";
import { searchSchema } from "../validators/search.validator";

export const searchRouter = Router();

/**
 * POST /api/v1/search
 *
 * body: { orgId, question, topK?, collectionId?, documentIds?, language?, dateFrom?, dateTo? }
 */
searchRouter.post(
  "/",
  requireAuth,
  validateBody(searchSchema),
  requireOrgAccess,
  searchController.search
);
