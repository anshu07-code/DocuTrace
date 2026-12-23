import type { Request, Response } from "express";

import { withTransaction } from "../db";
import { getAuth } from "../middleware/auth.middleware";
import { getOrgAccess } from "../middleware/organization.middleware";
import {
  AUDIT_ACTIONS,
  auditService,
} from "../services/audit.service";
import { invitationService } from "../services/invitation.service";
import { getAuditRequestMeta } from "../utils/audit-context";
import { AppError } from "../utils/errors";
import type {
  AcceptInvitationInput,
  CreateInvitationInput,
} from "../validators/invitation.validator";

export const invitationController = {
  /**
   * POST /api/v1/organizations/:orgId/invitations
   */
  async create(
    req: Request,
    res: Response
  ): Promise<void> {
    const auth = getAuth(res);
    const { organization } = getOrgAccess(res);
    const input = req.body as CreateInvitationInput;

    const invitation = await withTransaction(
      async () => {
        const created = await invitationService.create(
          auth.userId,
          organization.id,
          input
        );

        await auditService.log({
          orgId: organization.id,
          actorUserId: auth.userId,
          action: AUDIT_ACTIONS.INVITATION_CREATED,
          targetType: "invitation",
          targetId: created.id,
          ...getAuditRequestMeta(req, res),
          metadata: {
            email: created.email,
            role: created.role,
          },
        });

        return created;
      }
    );

    res.status(201).json({ invitation });
  },

  /**
   * GET /api/v1/organizations/:orgId/invitations
   */
  async list(
    _req: Request,
    res: Response
  ): Promise<void> {
    const { organization } = getOrgAccess(res);

    const invitations =
      await invitationService.listForOrg(organization.id);

    res.status(200).json({ invitations });
  },

  /**
   * DELETE /api/v1/organizations/:orgId/invitations/:invitationId
   */
  async revoke(
    req: Request,
    res: Response
  ): Promise<void> {
    const auth = getAuth(res);
    const { organization } = getOrgAccess(res);
    const invitationId = req.params.invitationId;

    if (
      typeof invitationId !== "string" ||
      invitationId.length === 0
    ) {
      throw new AppError(
        400,
        "INVITATION_ID_REQUIRED",
        "Invitation id is required"
      );
    }

    await withTransaction(async () => {
      await invitationService.revoke(
        organization.id,
        invitationId
      );

      await auditService.log({
        orgId: organization.id,
        actorUserId: auth.userId,
        action: AUDIT_ACTIONS.INVITATION_REVOKED,
        targetType: "invitation",
        targetId: invitationId,
        ...getAuditRequestMeta(req, res),
      });
    });

    res.status(200).json({
      message: "Invitation revoked",
    });
  },

  /**
   * POST /api/v1/invitations/accept
   */
  async accept(
    req: Request,
    res: Response
  ): Promise<void> {
    const auth = getAuth(res);
    const input = req.body as AcceptInvitationInput;

    const result = await withTransaction(async () => {
      const accepted = await invitationService.accept(
        auth.userId,
        input
      );

      res.locals.logOrgId = accepted.organizationId;

      await auditService.log({
        orgId: accepted.organizationId,
        actorUserId: auth.userId,
        action: AUDIT_ACTIONS.INVITATION_ACCEPTED,
        targetType: "invitation",
        targetId: accepted.invitationId,
        ...getAuditRequestMeta(req, res),
        metadata: {
          role: accepted.role,
        },
      });

      return accepted;
    });

    res.status(200).json({
      message: "Invitation accepted",
      organizationId: result.organizationId,
      role: result.role,
    });
  },
};