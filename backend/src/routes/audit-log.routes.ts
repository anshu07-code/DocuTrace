import { Router } from "express";

import { auditLogController } from "../controllers/audit-log.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requireOrgAccess } from "../middleware/organization.middleware";
import { requirePermission } from "../middleware/permission.middleware";
import { validateQuery } from "../middleware/validate.middleware";
import { listAuditLogsQuerySchema } from "../validators/audit-log.validator";

export const auditLogRouter = Router();

/**
 * GET /api/v1/audit-logs
 *
 * Sirf org admin (audit:view) apne org ka audit log dekh sakta hai.
 * Filters query me aate hain; response paginated hai.
 */
auditLogRouter.get(
  "/",
  requireAuth,
  validateQuery(listAuditLogsQuerySchema),
  requireOrgAccess,
  requirePermission("AUDIT_VIEW"),
  auditLogController.list
);
