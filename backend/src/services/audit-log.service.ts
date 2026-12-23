import { auditLogRepository } from "../repositories/audit-log.repository";
import { AppError } from "../utils/errors";
import type { ListAuditLogsQueryInput } from "../validators/audit-log.validator";

export type AuditLogActor = {
  orgId: string;
};

async function listForOrg(
  actor: AuditLogActor,
  query: ListAuditLogsQueryInput
) {
  if (
    query.from &&
    query.to &&
    query.from.getTime() > query.to.getTime()
  ) {
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      "`from` must be earlier than or equal to `to`"
    );
  }

  return auditLogRepository.listForOrg({
    orgId: actor.orgId,
    ...(query.action
      ? { action: query.action }
      : {}),
    ...(query.actorUserId
      ? { actorUserId: query.actorUserId }
      : {}),
    ...(query.targetType
      ? { targetType: query.targetType }
      : {}),
    ...(query.targetId
      ? { targetId: query.targetId }
      : {}),
    ...(query.from ? { from: query.from } : {}),
    ...(query.to ? { to: query.to } : {}),
    limit: query.limit,
    offset: query.offset,
  });
}

export const auditLogService = {
  listForOrg,
};
