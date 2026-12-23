import { Router } from "express";

import { collectionController } from "../controllers/collection.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requireOrgAccess } from "../middleware/organization.middleware";
import { requirePermission } from "../middleware/permission.middleware";
import { validateBody } from "../middleware/validate.middleware";
import {
  addCollectionMemberSchema,
  createCollectionSchema,
  updateCollectionSchema,
} from "../validators/collection.validator";

/**
 * mergeParams: true zaroori hai kyunki parent router se
 * :orgId param child router me aana chahiye.
 */
export const collectionRouter = Router({
  mergeParams: true,
});

collectionRouter.post(
  "/",
  requireAuth,
  requireOrgAccess,
  requirePermission("COLLECTION_CREATE"),
  validateBody(createCollectionSchema),
  collectionController.create
);

collectionRouter.get(
  "/",
  requireAuth,
  requireOrgAccess,
  collectionController.list
);

collectionRouter.get(
  "/:collectionId/members",
  requireAuth,
  requireOrgAccess,
  requirePermission("COLLECTION_MANAGE"),
  collectionController.listMembers
);

collectionRouter.post(
  "/:collectionId/members",
  requireAuth,
  requireOrgAccess,
  requirePermission("COLLECTION_MANAGE"),
  validateBody(addCollectionMemberSchema),
  collectionController.addMember
);

collectionRouter.delete(
  "/:collectionId/members/:subjectType/:subjectId",
  requireAuth,
  requireOrgAccess,
  requirePermission("COLLECTION_MANAGE"),
  collectionController.removeMember
);

collectionRouter.get(
  "/:collectionId",
  requireAuth,
  requireOrgAccess,
  collectionController.getOne
);

collectionRouter.patch(
  "/:collectionId",
  requireAuth,
  requireOrgAccess,
  requirePermission("COLLECTION_MANAGE"),
  validateBody(updateCollectionSchema),
  collectionController.update
);

collectionRouter.delete(
  "/:collectionId",
  requireAuth,
  requireOrgAccess,
  requirePermission("COLLECTION_MANAGE"),
  collectionController.archive
);