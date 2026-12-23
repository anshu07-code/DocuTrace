import type { Request, Response } from "express";

import { withTransaction } from "../db";
import { getAuth } from "../middleware/auth.middleware";
import { getOrgAccess } from "../middleware/organization.middleware";
import {
  AUDIT_ACTIONS,
  auditService,
} from "../services/audit.service";
import { organizationService } from "../services/organization.service";
import { getAuditRequestMeta } from "../utils/audit-context";
import { AppError } from "../utils/errors";
import type {
  CreateOrganizationInput,
  UpdateMemberRoleInput,
  UpdateOrganizationInput,
} from "../validators/organization.validator";

function getUserIdParam(req: Request): string {
  const userId = req.params.userId;

  if (typeof userId !== "string" || userId.length === 0) {
    throw new AppError(
      400,
      "USER_ID_REQUIRED",
      "User id is required"
    );
  }

  return userId;
}

export const organizationController = {
  /**
   * POST /api/v1/organizations
   */
  async create(
    req: Request,
    res: Response
  ): Promise<void> {
    const auth = getAuth(res);
    const input = req.body as CreateOrganizationInput;

    const organization = await withTransaction(
      async () => {
        const created = await organizationService.create(
          auth.userId,
          input
        );

        res.locals.logOrgId = created.id;

        await auditService.log({
          orgId: created.id,
          actorUserId: auth.userId,
          action: AUDIT_ACTIONS.ORGANIZATION_CREATED,
          targetType: "organization",
          targetId: created.id,
          ...getAuditRequestMeta(req, res),
          metadata: {
            name: created.name,
            slug: created.slug,
          },
        });

        return created;
      }
    );

    res.status(201).json({ organization });
  },

  /**
   * GET /api/v1/organizations
   */
  async listMine(
    _req: Request,
    res: Response
  ): Promise<void> {
    const auth = getAuth(res);

    const organizations =
      await organizationService.listMine(auth.userId);

    res.status(200).json({ organizations });
  },

  /**
   * GET /api/v1/organizations/:orgId
   */
  async getOne(
    _req: Request,
    res: Response
  ): Promise<void> {
    const { organization, membership } =
      getOrgAccess(res);

    res.status(200).json({
      organization,
      myRole: membership.role,
    });
  },

  /**
   * PATCH /api/v1/organizations/:orgId
   */
  async update(
    req: Request,
    res: Response
  ): Promise<void> {
    const auth = getAuth(res);
    const { organization } = getOrgAccess(res);
    const input = req.body as UpdateOrganizationInput;

    const updated = await withTransaction(
      async () => {
        const organizationUpdated =
          await organizationService.updateSettings(
            organization.id,
            input
          );

        await auditService.log({
          orgId: organizationUpdated.id,
          actorUserId: auth.userId,
          action: AUDIT_ACTIONS.ORGANIZATION_UPDATED,
          targetType: "organization",
          targetId: organizationUpdated.id,
          ...getAuditRequestMeta(req, res),
          metadata: {
            name: organizationUpdated.name,
            retentionDays:
              organizationUpdated.retentionDays,
          },
        });

        return organizationUpdated;
      }
    );

    res.status(200).json({ organization: updated });
  },

  /**
   * GET /api/v1/organizations/:orgId/members
   */
  async listMembers(
    _req: Request,
    res: Response
  ): Promise<void> {
    const { organization } = getOrgAccess(res);

    const members = await organizationService.listMembers(
      organization.id
    );

    res.status(200).json({ members });
  },

  /**
   * PATCH /api/v1/organizations/:orgId/members/:userId
   */
  async updateMemberRole(
    req: Request,
    res: Response
  ): Promise<void> {
    const auth = getAuth(res);
    const { organization } = getOrgAccess(res);
    const targetUserId = getUserIdParam(req);
    const input = req.body as UpdateMemberRoleInput;

    const result = await withTransaction(async () => {
      const updated =
        await organizationService.updateMemberRole(
          organization.id,
          targetUserId,
          input.role
        );

      await auditService.log({
        orgId: organization.id,
        actorUserId: auth.userId,
        action: AUDIT_ACTIONS.MEMBER_ROLE_UPDATED,
        targetType: "user",
        targetId: targetUserId,
        ...getAuditRequestMeta(req, res),
        metadata: {
          previousRole: updated.previousRole,
          newRole: updated.membership.role,
        },
      });

      return updated;
    });

    res.status(200).json({
      membership: result.membership,
    });
  },

  /**
   * DELETE /api/v1/organizations/:orgId/members/:userId
   */
  async removeMember(
    req: Request,
    res: Response
  ): Promise<void> {
    const auth = getAuth(res);
    const { organization } = getOrgAccess(res);
    const targetUserId = getUserIdParam(req);

    const removed = await withTransaction(async () => {
      const removal = await organizationService.removeMember(
        organization.id,
        targetUserId
      );

      await auditService.log({
        orgId: organization.id,
        actorUserId: auth.userId,
        action: AUDIT_ACTIONS.MEMBER_REMOVED,
        targetType: "user",
        targetId: targetUserId,
        ...getAuditRequestMeta(req, res),
        metadata: {
          role: removal.role,
        },
      });

      return removal;
    });

    if (!removed) {
      throw new AppError(
        500,
        "MEMBER_REMOVE_FAILED",
        "Could not remove member"
      );
    }

    res.status(200).json({
      message: "Member removed",
    });
  },

  /**
   * POST /api/v1/organizations/:orgId/leave
   */
  async leave(
    req: Request,
    res: Response
  ): Promise<void> {
    const auth = getAuth(res);
    const { organization } = getOrgAccess(res);

    const membership = await withTransaction(async () => {
      const left = await organizationService.leaveOrganization(
        organization.id,
        auth.userId
      );

      await auditService.log({
        orgId: organization.id,
        actorUserId: auth.userId,
        action: AUDIT_ACTIONS.MEMBER_LEFT,
        targetType: "user",
        targetId: auth.userId,
        ...getAuditRequestMeta(req, res),
        metadata: {
          role: left.role,
        },
      });

      return left;
    });

    if (!membership) {
      throw new AppError(
        500,
        "LEAVE_ORGANIZATION_FAILED",
        "Could not leave organization"
      );
    }

    res.status(200).json({
      message: "Left organization",
    });
  },
};
