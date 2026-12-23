import { Router } from "express";

import { invitationController } from "../controllers/invitation.controller";
import { organizationController } from "../controllers/organization.controller";
import { requireAuth } from "../middleware/auth.middleware";
import {
  requireOrgAccess,
  requireOrgAdmin,
} from "../middleware/organization.middleware";
import { requirePermission } from "../middleware/permission.middleware";
import { validateBody } from "../middleware/validate.middleware";
import { createInvitationSchema } from "../validators/invitation.validator";
import {
  createOrganizationSchema,
  updateMemberRoleSchema,
  updateOrganizationSchema,
} from "../validators/organization.validator";
import { collectionRouter } from "./collection.routes";
import { documentRouter } from "./document.routes";

export const organizationRouter = Router();

/**
 * POST /api/v1/organizations
 */
organizationRouter.post(
  "/",
  requireAuth,
  validateBody(createOrganizationSchema),
  organizationController.create
);

/**
 * GET /api/v1/organizations
 */
organizationRouter.get(
  "/",
  requireAuth,
  organizationController.listMine
);

/**
 * PATCH /api/v1/organizations/:orgId
 *
 * Sirf ORG_ADMIN org settings update kar sakta hai.
 */
organizationRouter.patch(
  "/:orgId",
  requireAuth,
  requireOrgAccess,
  requireOrgAdmin,
  validateBody(updateOrganizationSchema),
  organizationController.update
);

/**
 * POST /api/v1/organizations/:orgId/leave
 *
 * Koi bhi member apni membership chhod sakta hai.
 */
organizationRouter.post(
  "/:orgId/leave",
  requireAuth,
  requireOrgAccess,
  organizationController.leave
);

/**
 * GET /api/v1/organizations/:orgId/members
 */
organizationRouter.get(
  "/:orgId/members",
  requireAuth,
  requireOrgAccess,
  organizationController.listMembers
);

/**
 * PATCH /api/v1/organizations/:orgId/members/:userId
 */
organizationRouter.patch(
  "/:orgId/members/:userId",
  requireAuth,
  requireOrgAccess,
  requirePermission("MEMBER_UPDATE_ROLE"),
  validateBody(updateMemberRoleSchema),
  organizationController.updateMemberRole
);

/**
 * DELETE /api/v1/organizations/:orgId/members/:userId
 */
organizationRouter.delete(
  "/:orgId/members/:userId",
  requireAuth,
  requireOrgAccess,
  requirePermission("MEMBER_REMOVE"),
  organizationController.removeMember
);

/**
 * POST /api/v1/organizations/:orgId/invitations
 *
 * Ab hardcoded ORG_ADMIN nahi, DB permission check hoga.
 */
organizationRouter.post(
  "/:orgId/invitations",
  requireAuth,
  requireOrgAccess,
  requirePermission("MEMBER_INVITE"),
  validateBody(createInvitationSchema),
  invitationController.create
);

/**
 * GET /api/v1/organizations/:orgId/invitations
 */
organizationRouter.get(
  "/:orgId/invitations",
  requireAuth,
  requireOrgAccess,
  requirePermission("MEMBER_INVITE"),
  invitationController.list
);

/**
 * DELETE /api/v1/organizations/:orgId/invitations/:invitationId
 */
organizationRouter.delete(
  "/:orgId/invitations/:invitationId",
  requireAuth,
  requireOrgAccess,
  requirePermission("MEMBER_INVITE"),
  invitationController.revoke
);

/**
 * /api/v1/organizations/:orgId/collections/*
 */
organizationRouter.use(
  "/:orgId/collections",
  collectionRouter
);

/**
 * /api/v1/organizations/:orgId/documents/*
 */
organizationRouter.use(
  "/:orgId/documents",
  documentRouter
);

/**
 * GET /api/v1/organizations/:orgId
 */
organizationRouter.get(
  "/:orgId",
  requireAuth,
  requireOrgAccess,
  organizationController.getOne
);
