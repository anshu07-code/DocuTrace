import { createHash, randomUUID } from "node:crypto";
import {
  Prisma,
  type Role,
} from "@prisma/client";

import { config } from "../config";
import {
  afterCommit,
  onRollback,
  withTransaction,
} from "../db";
import { enqueueDocumentIngestion } from "../queues/document.queue";
import { collectionRepository } from "../repositories/collection.repository";
import {
  documentRepository,
  type DocumentDetailRecord,
  type DocumentVersionRecord,
  type VisibleDocumentActor,
} from "../repositories/document.repository";
import { membershipRepository } from "../repositories/membership.repository";
import { permissionRepository } from "../repositories/permission.repository";
import { AppError } from "../utils/errors";
import {
  sanitizeDocumentFilename,
  validateDocumentBuffer,
} from "../utils/file-validation";
import { logger } from "../utils/logger";
import type {
  DocumentChunksQueryInput,
  ListDocumentsQueryInput,
  ReplaceDocumentPermissionsInput,
  UpdateDocumentInput,
  UploadDocumentInput,
} from "../validators/document.validator";
import { storageService } from "./storage.service";

export type DocumentActor = {
  orgId: string;
  userId: string;
  role: Role;
};

async function resolveVisibilityActor(
  actor: DocumentActor
): Promise<VisibleDocumentActor> {
  const permissions = await permissionRepository.listForRole(
    actor.role
  );

  return {
    ...actor,
    canReadOrgDocuments:
      permissions.includes("DOCUMENT_READ"),
  };
}

async function getVisibleDocumentOrThrow(
  actor: VisibleDocumentActor,
  documentId: string
): Promise<DocumentDetailRecord> {
  const document = await documentRepository.findVisibleById(
    actor,
    documentId
  );

  if (!document) {
    throw new AppError(
      404,
      "DOCUMENT_NOT_FOUND",
      "Document not found"
    );
  }

  return document;
}

function ensureCanManageDocument(
  actor: DocumentActor,
  collectionCreatedById: string
): void {
  if (actor.role === "ORG_ADMIN") {
    return;
  }

  // Manager sirf apni banayi collection ke documents manage kar sakta hai.
  if (
    actor.role === "MANAGER" &&
    collectionCreatedById === actor.userId
  ) {
    return;
  }

  throw new AppError(
    403,
    "FORBIDDEN",
    "You can only manage documents in collections you created"
  );
}

async function cleanupUploadedDocument(
  documentId: string,
  storagePath: string
): Promise<void> {
  try {
    await documentRepository.deleteDocumentHard(documentId);
  } catch (error) {
    logger.error(
      { err: error, documentId },
      "failed to cleanup document row after upload failure"
    );
  }

  try {
    await storageService.removeObject(storagePath);
  } catch (error) {
    logger.error(
      { err: error, storagePath },
      "failed to cleanup storage blob after upload failure"
    );
  }
}

async function cleanupFailedVersion(
  orgId: string,
  documentId: string,
  versionId: string,
  storagePath: string
): Promise<void> {
  try {
    await documentRepository.deleteUnuploadedVersion(
      orgId,
      documentId,
      versionId
    );
  } catch (error) {
    logger.error(
      { err: error, documentId, versionId },
      "failed to cleanup document version row after upload failure"
    );
  }

  try {
    await storageService.removeObject(storagePath);
  } catch (error) {
    logger.error(
      { err: error, storagePath },
      "failed to cleanup document version blob after upload failure"
    );
  }
}

async function list(
  actor: DocumentActor,
  filters: ListDocumentsQueryInput
) {
  const visibilityActor =
    await resolveVisibilityActor(actor);

  return documentRepository.listVisible(
    visibilityActor,
    filters
  );
}

async function get(
  actor: DocumentActor,
  documentId: string
): Promise<DocumentDetailRecord> {
  const visibilityActor =
    await resolveVisibilityActor(actor);

  return getVisibleDocumentOrThrow(
    visibilityActor,
    documentId
  );
}

async function upload(
  actor: DocumentActor,
  input: UploadDocumentInput,
  file: Express.Multer.File
): Promise<DocumentDetailRecord> {
  return withTransaction(async () => {
    const collection =
      await collectionRepository.findVisibleById(
        {
          orgId: actor.orgId,
          userId: actor.userId,
          role: actor.role,
        },
        input.collectionId
      );

    if (!collection) {
      throw new AppError(
        404,
        "COLLECTION_NOT_FOUND",
        "Collection not found"
      );
    }

    if (collection.archivedAt !== null) {
      throw new AppError(
        409,
        "COLLECTION_ARCHIVED",
        "Archived collection cannot receive documents"
      );
    }

    const detected = validateDocumentBuffer(
      file.buffer,
      file.originalname
    );

    const safeFilename = sanitizeDocumentFilename(
      file.originalname,
      detected.extension
    );

    const sha256 = createHash("sha256")
      .update(file.buffer)
      .digest("hex");

    const existing =
      await documentRepository.findByOrgAndSha256(
        actor.orgId,
        sha256
      );

    if (existing) {
      // Agar existing doc actor ko dikh raha hai, tabhi uska id
      // response me dete hain. Warna existence leak ho sakti hai.
      const visibilityActor =
        await resolveVisibilityActor(actor);

      const visibleExisting =
        existing.deletedAt === null
          ? await documentRepository.findVisibleById(
              visibilityActor,
              existing.id
            )
          : null;

      throw new AppError(
        409,
        "DUPLICATE_DOCUMENT",
        "A document with the same content already exists in this organization",
        visibleExisting
          ? { existingDocumentId: existing.id }
          : undefined
      );
    }

    const documentId = randomUUID();
    const versionId = randomUUID();

    const storagePath = `org/${actor.orgId}/documents/${documentId}/v1/${safeFilename}`;

    // External object ko transaction rollback par cleanup karo.
    onRollback(() =>
      storageService.removeObject(storagePath)
    );

    await storageService.uploadObject(
      storagePath,
      file.buffer,
      detected.mimeType
    );

    try {
      await documentRepository.createWithFirstVersion({
        documentId,
        versionId,
        orgId: actor.orgId,
        collectionId: input.collectionId,
        title: input.title,
        description: input.description ?? null,
        language: input.language,
        sourceUrl: input.sourceUrl ?? null,
        sha256,
        createdById: actor.userId,
        originalFilename: safeFilename,
        storagePath,
        sizeBytes: file.size,
        mimeType: detected.mimeType,
      });
    } catch (error) {
      if (
        error instanceof
          Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new AppError(
          409,
          "DUPLICATE_DOCUMENT",
          "A document with the same content already exists in this organization"
        );
      }

      throw error;
    }

    // BullMQ me job DB commit ke baad hi dalni hai, warna worker
    // uncommitted document/version ko dekh kar permanently fail kar sakta hai.
    await afterCommit(async () => {
      try {
        const jobId = await enqueueDocumentIngestion({
          orgId: actor.orgId,
          collectionId: input.collectionId,
          documentId,
          versionId,
          versionNumber: 1,
          storagePath,
          indexGeneration: 1,
        });

        if (jobId) {
          try {
            await documentRepository.markVersionQueued(
              actor.orgId,
              versionId,
              jobId
            );
          } catch (error) {
            // Job queue me already hai. Worker aage status update kar lega.
            logger.error(
              { err: error, versionId },
              "failed to mark document version queued"
            );
          }
        }
      } catch (error) {
        logger.error(
          { err: error, documentId, versionId },
          "failed to enqueue document ingestion"
        );

        // Transaction commit ho chuka hai; queue failure par document
        // aur storage blob ko compensate karo.
        await cleanupUploadedDocument(
          documentId,
          storagePath
        );

        throw new AppError(
          503,
          "QUEUE_UNAVAILABLE",
          "Document processing queue is unavailable. Please try again."
        );
      }
    });

    const visibilityActor =
      await resolveVisibilityActor(actor);

    const document =
      await documentRepository.findVisibleById(
        visibilityActor,
        documentId
      );

    if (!document) {
      throw new AppError(
        500,
        "DOCUMENT_LOAD_FAILED",
        "Document was created but could not be loaded"
      );
    }

    return document;
  });
}

async function uploadVersion(
  actor: DocumentActor,
  documentId: string,
  file: Express.Multer.File
): Promise<DocumentVersionRecord> {
  return withTransaction(async () => {
    const visibilityActor =
      await resolveVisibilityActor(actor);

    const existing = await getVisibleDocumentOrThrow(
      visibilityActor,
      documentId
    );

    const detected = validateDocumentBuffer(
      file.buffer,
      file.originalname
    );

    const safeFilename = sanitizeDocumentFilename(
      file.originalname,
      detected.extension
    );

    const sha256 = createHash("sha256")
      .update(file.buffer)
      .digest("hex");

    const versionId = randomUUID();

    const created =
      await documentRepository.createNextVersion({
        versionId,
        orgId: actor.orgId,
        documentId,
        originalFilename: safeFilename,
        sizeBytes: file.size,
        sha256,
        mimeType: detected.mimeType,
      });

    if (created.status === "document_not_found") {
      throw new AppError(
        404,
        "DOCUMENT_NOT_FOUND",
        "Document not found"
      );
    }

    if (created.status === "duplicate") {
      throw new AppError(
        409,
        "DUPLICATE_VERSION",
        "This file is already uploaded as a version of this document",
        {
          existingVersionId:
            created.existingVersionId,
          versionNumber: created.versionNumber,
          status: created.versionStatus,
        }
      );
    }

    const { storagePath } = created;

    onRollback(() =>
      storageService.removeObject(storagePath)
    );

    await storageService.uploadObject(
      storagePath,
      file.buffer,
      detected.mimeType
    );

    // Version row + audit commit hone ke baad hi BullMQ job enqueue.
    await afterCommit(async () => {
      try {
        const jobId = await enqueueDocumentIngestion({
          orgId: actor.orgId,
          collectionId: existing.collectionId,
          documentId,
          versionId,
          versionNumber: created.versionNumber,
          storagePath,
          indexGeneration: 1,
        });

        if (jobId) {
          try {
            await documentRepository.markVersionQueued(
              actor.orgId,
              versionId,
              jobId
            );
          } catch (error) {
            logger.error(
              { err: error, versionId },
              "failed to mark document version queued"
            );
          }
        }
      } catch (error) {
        logger.error(
          { err: error, documentId, versionId },
          "failed to enqueue document version ingestion"
        );

        await cleanupFailedVersion(
          actor.orgId,
          documentId,
          versionId,
          storagePath
        );

        throw new AppError(
          503,
          "QUEUE_UNAVAILABLE",
          "Document processing queue is unavailable. Please try again."
        );
      }
    });

    const version =
      await documentRepository.findVersionById(
        actor.orgId,
        documentId,
        versionId
      );

    if (!version) {
      throw new AppError(
        500,
        "DOCUMENT_VERSION_LOAD_FAILED",
        "Document version was created but could not be loaded"
      );
    }

    return version;
  });
}

async function listVersions(
  actor: DocumentActor,
  documentId: string
) {
  const visibilityActor =
    await resolveVisibilityActor(actor);

  const document = await getVisibleDocumentOrThrow(
    visibilityActor,
    documentId
  );

  return {
    documentId: document.id,
    activeVersionId: document.activeVersionId,
    versions: document.versions.map((version) => ({
      ...version,
      isActive:
        version.id === document.activeVersionId,
    })),
  };
}

async function activateVersion(
  actor: DocumentActor,
  documentId: string,
  versionId: string
) {
  const visibilityActor =
    await resolveVisibilityActor(actor);

  await getVisibleDocumentOrThrow(
    visibilityActor,
    documentId
  );

  const result =
    await documentRepository.activateVersion({
      orgId: actor.orgId,
      documentId,
      versionId,
    });

  if (result.status === "document_not_found") {
    throw new AppError(
      404,
      "DOCUMENT_NOT_FOUND",
      "Document not found"
    );
  }

  if (result.status === "version_not_found") {
    throw new AppError(
      404,
      "DOCUMENT_VERSION_NOT_FOUND",
      "Document version not found"
    );
  }

  if (result.status === "version_not_ready") {
    throw new AppError(
      409,
      "DOCUMENT_VERSION_NOT_READY",
      "Only successfully indexed versions can be activated",
      { status: result.versionStatus }
    );
  }

  const document = await getVisibleDocumentOrThrow(
    visibilityActor,
    documentId
  );

  return {
    document,
    versionNumber: result.versionNumber,
  };
}

async function listPermissions(
  actor: DocumentActor,
  documentId: string
) {
  const visibilityActor =
    await resolveVisibilityActor(actor);

  const existing = await getVisibleDocumentOrThrow(
    visibilityActor,
    documentId
  );

  ensureCanManageDocument(
    actor,
    existing.collection.createdById
  );

  const permissions =
    await documentRepository.listPermissions(
      actor.orgId,
      documentId
    );

  return {
    documentId,
    permissions,
  };
}

async function replacePermissions(
  actor: DocumentActor,
  documentId: string,
  input: ReplaceDocumentPermissionsInput
) {
  const visibilityActor =
    await resolveVisibilityActor(actor);

  const existing = await getVisibleDocumentOrThrow(
    visibilityActor,
    documentId
  );

  ensureCanManageDocument(
    actor,
    existing.collection.createdById
  );

  for (const permission of input.permissions) {
    if (permission.subjectType === "USER") {
      const member =
        await membershipRepository.findByOrgAndUser(
          actor.orgId,
          permission.subjectId
        );

      if (!member) {
        throw new AppError(
          404,
          "ORG_MEMBER_NOT_FOUND",
          "User is not a member of this organization",
          { subjectId: permission.subjectId }
        );
      }
    }
  }

  const result =
    await documentRepository.replacePermissions({
      orgId: actor.orgId,
      documentId,
      permissions: input.permissions,
    });

  if (result.status === "document_not_found") {
    throw new AppError(
      404,
      "DOCUMENT_NOT_FOUND",
      "Document not found"
    );
  }

  return {
    documentId,
    permissions: result.permissions,
  };
}

async function update(
  actor: DocumentActor,
  documentId: string,
  input: UpdateDocumentInput
): Promise<DocumentDetailRecord> {
  const visibilityActor =
    await resolveVisibilityActor(actor);

  const existing = await getVisibleDocumentOrThrow(
    visibilityActor,
    documentId
  );

  ensureCanManageDocument(
    actor,
    existing.collection.createdById
  );

  // Agar document dusri collection me move ho raha hai,
  // target collection visible + non-archived honi chahiye.
  if (
    input.collectionId !== undefined &&
    input.collectionId !== existing.collectionId
  ) {
    const targetCollection =
      await collectionRepository.findVisibleById(
        {
          orgId: actor.orgId,
          userId: actor.userId,
          role: actor.role,
        },
        input.collectionId
      );

    if (!targetCollection) {
      throw new AppError(
        404,
        "COLLECTION_NOT_FOUND",
        "Target collection not found"
      );
    }

    if (targetCollection.archivedAt !== null) {
      throw new AppError(
        409,
        "COLLECTION_ARCHIVED",
        "Archived collection cannot receive documents"
      );
    }
  }

  await documentRepository.updateMetadata(
    actor.orgId,
    documentId,
    {
      ...(input.title !== undefined
        ? { title: input.title }
        : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.language !== undefined
        ? { language: input.language }
        : {}),
      ...(input.sourceUrl !== undefined
        ? { sourceUrl: input.sourceUrl }
        : {}),
      ...(input.collectionId !== undefined
        ? { collectionId: input.collectionId }
        : {}),
    }
  );

  return getVisibleDocumentOrThrow(
    visibilityActor,
    documentId
  );
}

async function remove(
  actor: DocumentActor,
  documentId: string
): Promise<DocumentDetailRecord> {
  const visibilityActor =
    await resolveVisibilityActor(actor);

  const existing = await getVisibleDocumentOrThrow(
    visibilityActor,
    documentId
  );

  ensureCanManageDocument(
    actor,
    existing.collection.createdById
  );

  const result = await documentRepository.softDelete(
    actor.orgId,
    documentId
  );

  if (result.count === 0) {
    throw new AppError(
      404,
      "DOCUMENT_NOT_FOUND",
      "Document not found"
    );
  }

  return existing;
}

async function getStatus(
  actor: DocumentActor,
  documentId: string,
  versionId?: string
) {
  const visibilityActor =
    await resolveVisibilityActor(actor);

  const document = await getVisibleDocumentOrThrow(
    visibilityActor,
    documentId
  );

  const version = versionId
    ? document.versions.find(
        (item) => item.id === versionId
      )
    : document.activeVersion;

  if (!version) {
    if (versionId) {
      throw new AppError(
        404,
        "DOCUMENT_VERSION_NOT_FOUND",
        "Document version not found"
      );
    }

    throw new AppError(
      409,
      "DOCUMENT_NO_ACTIVE_VERSION",
      "Document has no active version"
    );
  }

  return {
    documentId: document.id,
    versionId: version.id,
    versionNumber: version.versionNumber,
    status: version.status,
    stage: version.stage,
    errorCode: version.errorCode,
    bullJobId: version.bullJobId,
    pageCount: version.pageCount,
    chunkCount: version.chunkCount,
    pageCoveragePercent: version.pageCoveragePercent,
    indexedAt: version.indexedAt,
    updatedAt: version.updatedAt,
  };
}

async function getDownloadUrl(
  actor: DocumentActor,
  documentId: string
) {
  const visibilityActor =
    await resolveVisibilityActor(actor);

  const info =
    await documentRepository.findVisibleDownloadInfo(
      visibilityActor,
      documentId
    );

  if (!info) {
    throw new AppError(
      404,
      "DOCUMENT_NOT_FOUND",
      "Document not found"
    );
  }

  if (!info.activeVersion) {
    throw new AppError(
      409,
      "DOCUMENT_NO_ACTIVE_VERSION",
      "Document has no active version"
    );
  }

  const url =
    await storageService.createSignedDownloadUrl(
      info.activeVersion.storagePath,
      config.signedDownloadUrlTtlSeconds
    );

  return {
    url,
    expiresInSeconds:
      config.signedDownloadUrlTtlSeconds,
    filename: info.activeVersion.originalFilename,
    versionId: info.activeVersion.id,
    versionNumber: info.activeVersion.versionNumber,
  };
}

async function getChunks(
  actor: DocumentActor,
  documentId: string,
  query: DocumentChunksQueryInput
) {
  const visibilityActor =
    await resolveVisibilityActor(actor);

  const document = await getVisibleDocumentOrThrow(
    visibilityActor,
    documentId
  );

  ensureCanManageDocument(
    actor,
    document.collection.createdById
  );

  const version = query.versionId
    ? document.versions.find(
        (item) => item.id === query.versionId
      )
    : document.activeVersion;

  if (!version) {
    if (query.versionId) {
      throw new AppError(
        404,
        "DOCUMENT_VERSION_NOT_FOUND",
        "Document version not found"
      );
    }

    throw new AppError(
      409,
      "DOCUMENT_NO_ACTIVE_VERSION",
      "Document has no active version"
    );
  }

  const result = await documentRepository.listChunks({
    orgId: actor.orgId,
    documentId,
    versionId: version.id,
    limit: query.limit,
    offset: query.offset,
  });

  return {
    documentId: document.id,
    versionId: version.id,
    versionNumber: version.versionNumber,
    versionStatus: version.status,
    total: result.total,
    limit: query.limit,
    offset: query.offset,
    chunks: result.chunks,
  };
}

export const documentService = {
  list,
  get,
  upload,
  uploadVersion,
  listVersions,
  activateVersion,
  listPermissions,
  replacePermissions,
  update,
  remove,
  getStatus,
  getDownloadUrl,
  getChunks,
};