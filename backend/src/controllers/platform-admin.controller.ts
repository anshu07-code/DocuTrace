import type { Request, Response } from "express";

import { withTransaction } from "../db";
import { getAuth } from "../middleware/auth.middleware";
import {
  AUDIT_ACTIONS,
  auditService,
} from "../services/audit.service";
import { platformAdminService } from "../services/platform-admin.service";
import { getAuditRequestMeta } from "../utils/audit-context";
import { AppError } from "../utils/errors";

function getOrgId(req: Request): string {
  const orgId = req.params.orgId;

  if (typeof orgId !== "string" || orgId.length === 0) {
    throw new AppError(
      400,
      "ORG_ID_REQUIRED",
      "Organization id is required"
    );
  }

  return orgId;
}

export const platformAdminController = {
  /**
   * POST /api/v1/admin/organizations/:orgId/suspend
   */
  async suspend(
    req: Request,
    res: Response
  ): Promise<void> {
    const auth = getAuth(res);
    const orgId = getOrgId(req);

    const result = await withTransaction(async () => {
      const suspended =
        await platformAdminService.suspendOrganization(
          orgId
        );

      res.locals.logOrgId = suspended.organization.id;

      if (suspended.changed) {
        await auditService.log({
          orgId: suspended.organization.id,
          actorUserId: auth.userId,
          action: AUDIT_ACTIONS.ORGANIZATION_SUSPENDED,
          targetType: "organization",
          targetId: suspended.organization.id,
          ...getAuditRequestMeta(req, res),
        });
      }

      return suspended;
    });

    res.status(200).json({
      organization: result.organization,
    });
  },

  /**
   * POST /api/v1/admin/organizations/:orgId/unsuspend
   */
  async unsuspend(
    req: Request,
    res: Response
  ): Promise<void> {
    const auth = getAuth(res);
    const orgId = getOrgId(req);

    const result = await withTransaction(async () => {
      const unsuspended =
        await platformAdminService.unsuspendOrganization(
          orgId
        );

      res.locals.logOrgId = unsuspended.organization.id;

      if (unsuspended.changed) {
        await auditService.log({
          orgId: unsuspended.organization.id,
          actorUserId: auth.userId,
          action: AUDIT_ACTIONS.ORGANIZATION_UNSUSPENDED,
          targetType: "organization",
          targetId: unsuspended.organization.id,
          ...getAuditRequestMeta(req, res),
        });
      }

      return unsuspended;
    });

    res.status(200).json({
      organization: result.organization,
    });
  },
};
