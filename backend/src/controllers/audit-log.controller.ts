import type { Request, Response } from "express";

import { getOrgAccess } from "../middleware/organization.middleware";
import { auditLogService } from "../services/audit-log.service";
import { AppError } from "../utils/errors";
import type { ListAuditLogsQueryInput } from "../validators/audit-log.validator";

function getValidatedQuery(
  res: Response
): ListAuditLogsQueryInput {
  const query = res.locals.validatedQuery as
    | ListAuditLogsQueryInput
    | undefined;

  if (!query) {
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      "Invalid query parameters"
    );
  }

  return query;
}

export const auditLogController = {
  /**
   * GET /api/v1/audit-logs?orgId=&action=&actorUserId=&targetType=
   *     &targetId=&from=&to=&limit=&offset=
   */
  async list(
    _req: Request,
    res: Response
  ): Promise<void> {
    const { organization } = getOrgAccess(res);
    const query = getValidatedQuery(res);

    const result = await auditLogService.listForOrg(
      { orgId: organization.id },
      query
    );

    res.status(200).json({
      logs: result.logs,
      total: result.total,
      limit: query.limit,
      offset: query.offset,
    });
  },
};
