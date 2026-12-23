import { Router } from "express";

import { documentController } from "../controllers/document.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { requireOrgAccess } from "../middleware/organization.middleware";
import { requirePermission } from "../middleware/permission.middleware";
import { uploadRateLimiter } from "../middleware/rate-limit.middleware";
import { uploadDocumentFile } from "../middleware/upload.middleware";
import { validateBody } from "../middleware/validate.middleware";
import {
  replaceDocumentPermissionsSchema,
  updateDocumentSchema,
  uploadDocumentSchema,
} from "../validators/document.validator";

export const documentRouter = Router({
  mergeParams: true,
});

/**
 * POST /api/v1/organizations/:orgId/documents
 */
documentRouter.post(
  "/",
  requireAuth,
  requireOrgAccess,
  requirePermission("DOCUMENT_UPLOAD"),
  uploadRateLimiter,
  uploadDocumentFile,
  validateBody(uploadDocumentSchema),
  documentController.upload
);

/**
 * GET /api/v1/organizations/:orgId/documents
 */
documentRouter.get(
  "/",
  requireAuth,
  requireOrgAccess,
  documentController.list
);

/**
 * GET /api/v1/organizations/:orgId/documents/:documentId/status
 */
documentRouter.get(
  "/:documentId/status",
  requireAuth,
  requireOrgAccess,
  documentController.status
);

/**
 * GET /api/v1/organizations/:orgId/documents/:documentId/download
 */
documentRouter.get(
  "/:documentId/download",
  requireAuth,
  requireOrgAccess,
  documentController.download
);

/**
 * POST /api/v1/organizations/:orgId/documents/:documentId/versions
 * multipart/form-data: file
 */
documentRouter.post(
  "/:documentId/versions",
  requireAuth,
  requireOrgAccess,
  requirePermission("DOCUMENT_UPLOAD"),
  uploadRateLimiter,
  uploadDocumentFile,
  documentController.uploadVersion
);

/**
 * GET /api/v1/organizations/:orgId/documents/:documentId/versions
 */
documentRouter.get(
  "/:documentId/versions",
  requireAuth,
  requireOrgAccess,
  documentController.listVersions
);

/**
 * POST /api/v1/organizations/:orgId/documents/:documentId/versions/:versionId/activate
 */
documentRouter.post(
  "/:documentId/versions/:versionId/activate",
  requireAuth,
  requireOrgAccess,
  requirePermission("DOCUMENT_UPLOAD"),
  documentController.activateVersion
);

/**
 * GET /api/v1/organizations/:orgId/documents/:documentId/permissions
 */
documentRouter.get(
  "/:documentId/permissions",
  requireAuth,
  requireOrgAccess,
  requirePermission("DOCUMENT_MANAGE_PERMISSIONS"),
  documentController.listPermissions
);

/**
 * PUT /api/v1/organizations/:orgId/documents/:documentId/permissions
 * body: { permissions: [{ subjectType, subjectId, effect }] }
 */
documentRouter.put(
  "/:documentId/permissions",
  requireAuth,
  requireOrgAccess,
  requirePermission("DOCUMENT_MANAGE_PERMISSIONS"),
  validateBody(replaceDocumentPermissionsSchema),
  documentController.replacePermissions
);

/**
 * GET /api/v1/organizations/:orgId/documents/:documentId/chunks
 * query: versionId?, limit?, offset?
 */
documentRouter.get(
  "/:documentId/chunks",
  requireAuth,
  requireOrgAccess,
  requirePermission("DOCUMENT_MANAGE_PERMISSIONS"),
  documentController.chunks
);

/**
 * GET /api/v1/organizations/:orgId/documents/:documentId
 */
documentRouter.get(
  "/:documentId",
  requireAuth,
  requireOrgAccess,
  documentController.getOne
);

/**
 * PATCH /api/v1/organizations/:orgId/documents/:documentId
 */
documentRouter.patch(
  "/:documentId",
  requireAuth,
  requireOrgAccess,
  requirePermission("DOCUMENT_UPLOAD"),
  validateBody(updateDocumentSchema),
  documentController.update
);

/**
 * DELETE /api/v1/organizations/:orgId/documents/:documentId
 */
documentRouter.delete(
  "/:documentId",
  requireAuth,
  requireOrgAccess,
  requirePermission("DOCUMENT_DELETE"),
  documentController.remove
);