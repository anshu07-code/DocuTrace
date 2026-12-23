import type { Request, Response } from "express";
import { z } from "zod";

import { withTransaction } from "../db";
import { getAuth } from "../middleware/auth.middleware";
import { getOrgAccess } from "../middleware/organization.middleware";
import {
  AUDIT_ACTIONS,
  auditService,
} from "../services/audit.service";
import {
  documentService,
  type DocumentActor,
} from "../services/document.service";
import { getAuditRequestMeta } from "../utils/audit-context";
import { AppError } from "../utils/errors";
import {
  documentChunksQuerySchema,
  listDocumentsQuerySchema,
  statusQuerySchema,
  type DocumentChunksQueryInput,
  type ListDocumentsQueryInput,
  type ReplaceDocumentPermissionsInput,
  type StatusQueryInput,
  type UpdateDocumentInput,
  type UploadDocumentInput,
} from "../validators/document.validator";

const documentIdSchema = z.string().uuid();
const versionIdSchema = z.string().uuid();

function getActor(res: Response): DocumentActor {
  const auth = getAuth(res);
  const { organization, membership } = getOrgAccess(res);

  return {
    orgId: organization.id,
    userId: auth.userId,
    role: membership.role,
  };
}

function getDocumentIdParam(req: Request): string {
  const parsed = documentIdSchema.safeParse(
    req.params.documentId
  );

  if (!parsed.success) {
    throw new AppError(
      400,
      "INVALID_DOCUMENT_ID",
      "Valid document id is required"
    );
  }

  return parsed.data;
}

function getListQuery(
  req: Request
): ListDocumentsQueryInput {
  const parsed = listDocumentsQuerySchema.safeParse(
    req.query
  );

  if (!parsed.success) {
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      "Invalid query parameters",
      parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      }))
    );
  }

  return parsed.data;
}

function getVersionIdParam(req: Request): string {
  const parsed = versionIdSchema.safeParse(
    req.params.versionId
  );

  if (!parsed.success) {
    throw new AppError(
      400,
      "INVALID_VERSION_ID",
      "Valid version id is required"
    );
  }

  return parsed.data;
}

function getStatusQuery(
  req: Request
): StatusQueryInput {
  const parsed = statusQuerySchema.safeParse(
    req.query
  );

  if (!parsed.success) {
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      "Invalid query parameters",
      parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      }))
    );
  }

  return parsed.data;
}

function getChunksQuery(
  req: Request
): DocumentChunksQueryInput {
  const parsed =
    documentChunksQuerySchema.safeParse(
      req.query
    );

  if (!parsed.success) {
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      "Invalid query parameters",
      parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      }))
    );
  }

  return parsed.data;
}

export const documentController = {
  /**
   * POST /api/v1/organizations/:orgId/documents
   * multipart/form-data: file + title + collectionId + ...
   */
  async upload(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);

    const file = req.file;

    if (!file) {
      throw new AppError(
        400,
        "FILE_REQUIRED",
        "Document file is required in field 'file'"
      );
    }

    const input = req.body as UploadDocumentInput;

    const document = await withTransaction(async () => {
      const uploaded = await documentService.upload(
        actor,
        input,
        file
      );

      await auditService.log({
        orgId: actor.orgId,
        actorUserId: actor.userId,
        action: AUDIT_ACTIONS.DOCUMENT_UPLOADED,
        targetType: "document",
        targetId: uploaded.id,
        ...getAuditRequestMeta(req, res),
        metadata: {
          collectionId: uploaded.collectionId,
          versionId: uploaded.activeVersionId,
          sizeBytes: file.size,
        },
      });

      return uploaded;
    });

    res.status(201).json({ document });
  },

  /**
   * GET /api/v1/organizations/:orgId/documents
   */
  async list(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const query = getListQuery(req);

    const result = await documentService.list(
      actor,
      query
    );

    res.status(200).json({
      documents: result.documents,
      total: result.total,
      limit: query.limit,
      offset: query.offset,
    });
  },

  /**
   * GET /api/v1/organizations/:orgId/documents/:documentId
   */
  async getOne(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const documentId = getDocumentIdParam(req);

    const document = await documentService.get(
      actor,
      documentId
    );

    res.status(200).json({ document });
  },

  /**
   * PATCH /api/v1/organizations/:orgId/documents/:documentId
   */
  async update(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const documentId = getDocumentIdParam(req);
    const input = req.body as UpdateDocumentInput;

    const document = await withTransaction(async () => {
      const updated = await documentService.update(
        actor,
        documentId,
        input
      );

      await auditService.log({
        orgId: actor.orgId,
        actorUserId: actor.userId,
        action: AUDIT_ACTIONS.DOCUMENT_UPDATED,
        targetType: "document",
        targetId: updated.id,
        ...getAuditRequestMeta(req, res),
        metadata: {
          title: updated.title,
          collectionId: updated.collectionId,
          fields: Object.keys(input),
        },
      });

      return updated;
    });

    res.status(200).json({ document });
  },

  /**
   * DELETE /api/v1/organizations/:orgId/documents/:documentId
   * Soft delete karta hai.
   */
  async remove(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const documentId = getDocumentIdParam(req);

    const document = await withTransaction(async () => {
      const removed = await documentService.remove(
        actor,
        documentId
      );

      await auditService.log({
        orgId: actor.orgId,
        actorUserId: actor.userId,
        action: AUDIT_ACTIONS.DOCUMENT_DELETED,
        targetType: "document",
        targetId: removed.id,
        ...getAuditRequestMeta(req, res),
        metadata: {
          title: removed.title,
          collectionId: removed.collectionId,
        },
      });

      return removed;
    });

    res.status(200).json({
      message: "Document deleted",
      documentId: document.id,
    });
  },

  /**
   * GET /api/v1/organizations/:orgId/documents/:documentId/status
   */
  async status(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const documentId = getDocumentIdParam(req);
    const query = getStatusQuery(req);

    const status = await documentService.getStatus(
      actor,
      documentId,
      query.versionId
    );

    res.status(200).json({ status });
  },

  /**
   * GET /api/v1/organizations/:orgId/documents/:documentId/download
   */
  async download(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const documentId = getDocumentIdParam(req);

    const download =
      await documentService.getDownloadUrl(
        actor,
        documentId
      );

    await auditService.log({
      orgId: actor.orgId,
      actorUserId: actor.userId,
      action: AUDIT_ACTIONS.DOCUMENT_DOWNLOADED,
      targetType: "document",
      targetId: documentId,
      ...getAuditRequestMeta(req, res),
      metadata: {
        versionId: download.versionId,
        versionNumber: download.versionNumber,
      },
    });

    res.status(200).json(download);
  },

  /**
   * POST /api/v1/organizations/:orgId/documents/:documentId/versions
   */
  async uploadVersion(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const documentId = getDocumentIdParam(req);

    const file = req.file;

    if (!file) {
      throw new AppError(
        400,
        "FILE_REQUIRED",
        "Document file is required in field 'file'"
      );
    }

    const version = await withTransaction(async () => {
      const uploaded =
        await documentService.uploadVersion(
          actor,
          documentId,
          file
        );

      await auditService.log({
        orgId: actor.orgId,
        actorUserId: actor.userId,
        action:
          AUDIT_ACTIONS.DOCUMENT_VERSION_UPLOADED,
        targetType: "document",
        targetId: documentId,
        ...getAuditRequestMeta(req, res),
        metadata: {
          versionId: uploaded.id,
          versionNumber: uploaded.versionNumber,
          sizeBytes: file.size,
        },
      });

      return uploaded;
    });

    res.status(201).json({ version });
  },

  /**
   * GET /api/v1/organizations/:orgId/documents/:documentId/versions
   */
  async listVersions(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const documentId = getDocumentIdParam(req);

    const result =
      await documentService.listVersions(
        actor,
        documentId
      );

    res.status(200).json(result);
  },

  /**
   * POST /api/v1/organizations/:orgId/documents/:documentId/versions/:versionId/activate
   */
  async activateVersion(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const documentId = getDocumentIdParam(req);
    const versionId = getVersionIdParam(req);

    const result = await withTransaction(async () => {
      const activated =
        await documentService.activateVersion(
          actor,
          documentId,
          versionId
        );

      await auditService.log({
        orgId: actor.orgId,
        actorUserId: actor.userId,
        action:
          AUDIT_ACTIONS.DOCUMENT_VERSION_ACTIVATED,
        targetType: "document",
        targetId: documentId,
        ...getAuditRequestMeta(req, res),
        metadata: {
          versionId,
          versionNumber: activated.versionNumber,
        },
      });

      return activated;
    });

    res.status(200).json({
      document: result.document,
    });
  },

  /**
   * GET /api/v1/organizations/:orgId/documents/:documentId/permissions
   */
  async listPermissions(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const documentId = getDocumentIdParam(req);

    const result =
      await documentService.listPermissions(
        actor,
        documentId
      );

    res.status(200).json(result);
  },

  /**
   * PUT /api/v1/organizations/:orgId/documents/:documentId/permissions
   */
  async replacePermissions(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const documentId = getDocumentIdParam(req);
    const input =
      req.body as ReplaceDocumentPermissionsInput;

    const result = await withTransaction(async () => {
      const replaced =
        await documentService.replacePermissions(
          actor,
          documentId,
          input
        );

      await auditService.log({
        orgId: actor.orgId,
        actorUserId: actor.userId,
        action:
          AUDIT_ACTIONS.DOCUMENT_PERMISSIONS_UPDATED,
        targetType: "document",
        targetId: documentId,
        ...getAuditRequestMeta(req, res),
        metadata: {
          count: replaced.permissions.length,
          entries: replaced.permissions.map(
            (permission) => ({
              subjectType:
                permission.subjectType,
              subjectId: permission.subjectId,
              effect: permission.effect,
            })
          ),
        },
      });

      return replaced;
    });

    res.status(200).json(result);
  },

  /**
   * GET /api/v1/organizations/:orgId/documents/:documentId/chunks
   */
  async chunks(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const documentId = getDocumentIdParam(req);
    const query = getChunksQuery(req);

    const result = await documentService.getChunks(
      actor,
      documentId,
      query
    );

    res.status(200).json(result);
  },
};