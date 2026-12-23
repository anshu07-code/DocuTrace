import type { Prisma } from "@prisma/client";

import { auditLogRepository } from "../repositories/audit-log.repository";
import { AppError } from "../utils/errors";
import { logger } from "../utils/logger";

/**
 * Action names ko constants me rakha hai
 * taaki spelling mistakes na ho.
 */
export const AUDIT_ACTIONS = {
  USER_REGISTERED: "user.registered",
  EMAIL_VERIFIED: "user.email_verified",
  LOGIN_SUCCEEDED: "auth.login_succeeded",
  LOGIN_FAILED: "auth.login_failed",
  REFRESH_SUCCEEDED: "auth.refresh_succeeded",
  LOGOUT: "auth.logout",
  PASSWORD_RESET: "user.password_reset",
  PROFILE_UPDATED: "user.profile_updated",
  PASSWORD_RESET_REQUESTED: "user.password_reset_requested",
  VERIFICATION_RESENT: "user.verification_resent",
  REFRESH_REUSE_DETECTED: "auth.refresh_reuse_detected",
  ORGANIZATION_CREATED: "organization.created",
  ORGANIZATION_UPDATED: "organization.updated",
  ORGANIZATION_SUSPENDED: "organization.suspended",
  ORGANIZATION_UNSUSPENDED: "organization.unsuspended",
  MEMBER_ROLE_UPDATED: "member.role_updated",
  MEMBER_REMOVED: "member.removed",
  MEMBER_LEFT: "member.left",
  INVITATION_CREATED: "invitation.created",
  INVITATION_REVOKED: "invitation.revoked",
  INVITATION_ACCEPTED: "invitation.accepted",
  COLLECTION_CREATED: "collection.created",
  COLLECTION_UPDATED: "collection.updated",
  COLLECTION_ARCHIVED: "collection.archived",
  COLLECTION_MEMBER_ADDED: "collection.member_added",
  COLLECTION_MEMBER_REMOVED: "collection.member_removed",
  DOCUMENT_UPLOADED: "document.uploaded",
  DOCUMENT_VERSION_UPLOADED:
    "document.version_uploaded",
  DOCUMENT_VERSION_ACTIVATED:
    "document.version_activated",
  DOCUMENT_PERMISSIONS_UPDATED:
    "document.permissions_updated",
  DOCUMENT_UPDATED: "document.updated",
  DOCUMENT_DELETED: "document.deleted",
  DOCUMENT_DOWNLOADED: "document.downloaded",
  CONVERSATION_CREATED: "conversation.created",
  CONVERSATION_RENAMED: "conversation.renamed",
  CONVERSATION_DELETED: "conversation.deleted",
  CHAT_ASKED: "chat.asked",
} as const;

export type AuditLogInput = {
  orgId?: string | null;
  actorUserId?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  requestId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Prisma.InputJsonValue;
};

async function log(input: AuditLogInput): Promise<void> {
  try {
    await auditLogRepository.create(input);
  } catch (error) {
    // Fail-closed: audit row na bane to mutation request ko fail
    // karna hai. Warna un-audited action system me chala jayega.
    logger.error(
      {
        err: error,
        action: input.action,
        orgId: input.orgId ?? null,
        actorUserId: input.actorUserId ?? null,
        requestId: input.requestId ?? null,
      },
      "failed to write audit log"
    );

    throw new AppError(
      500,
      "AUDIT_LOG_WRITE_FAILED",
      "Could not record audit event"
    );
  }
}

export const auditService = {
  log,
};
