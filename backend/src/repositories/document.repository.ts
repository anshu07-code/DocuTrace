import type {
  DocumentPermissionEffect,
  DocumentStatus,
  Prisma,
  Role,
  SubjectType,
} from "@prisma/client";

import { prisma } from "../db";

const versionPublicSelect = {
  id: true,
  orgId: true,
  documentId: true,
  versionNumber: true,
  originalFilename: true,
  sizeBytes: true,
  sha256: true,
  mimeType: true,
  pageCount: true,
  status: true,
  stage: true,
  errorCode: true,
  bullJobId: true,
  indexGeneration: true,
  chunkCount: true,
  pageCoveragePercent: true,
  chunkerVersion: true,
  embeddingModel: true,
  indexedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.DocumentVersionSelect;

const collectionSummarySelect = {
  id: true,
  name: true,
  visibility: true,
  createdById: true,
  archivedAt: true,
} satisfies Prisma.CollectionSelect;

const documentSummarySelect = {
  id: true,
  orgId: true,
  collectionId: true,
  title: true,
  description: true,
  language: true,
  sourceUrl: true,
  sha256: true,
  activeVersionId: true,
  createdById: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  collection: {
    select: collectionSummarySelect,
  },
  activeVersion: {
    select: versionPublicSelect,
  },
} satisfies Prisma.DocumentSelect;

const documentDetailSelect = {
  ...documentSummarySelect,
  versions: {
    select: versionPublicSelect,
    orderBy: {
      versionNumber: "desc" as const,
    },
  },
} satisfies Prisma.DocumentSelect;

export type DocumentRecord =
  Prisma.DocumentGetPayload<{
    select: typeof documentSummarySelect;
  }>;

export type DocumentDetailRecord =
  Prisma.DocumentGetPayload<{
    select: typeof documentDetailSelect;
  }>;

export type VisibleDocumentActor = {
  orgId: string;
  userId: string;
  role: Role;
  canReadOrgDocuments: boolean;
};

const retrievalDocumentSelect = {
  id: true,
  title: true,
  language: true,
  collectionId: true,
  activeVersionId: true,
  collection: {
    select: {
      id: true,
      name: true,
    },
  },
  activeVersion: {
    select: {
      id: true,
      status: true,
    },
  },
} satisfies Prisma.DocumentSelect;

export type RetrievalDocumentRecord =
  Prisma.DocumentGetPayload<{
    select: typeof retrievalDocumentSelect;
  }>;

export type RetrievalDocumentFilters = {
  collectionId?: string;
  documentIds?: string[];
  language?: string;
  dateFrom?: Date;
  dateTo?: Date;
};

export type CreateDocumentWithVersionData = {
  documentId: string;
  versionId: string;
  orgId: string;
  collectionId: string;
  title: string;
  description?: string | null;
  language: string;
  sourceUrl?: string | null;
  sha256: string;
  createdById: string;
  originalFilename: string;
  storagePath: string;
  sizeBytes: number;
  mimeType: string;
};

export type UpdateDocumentMetadataData = {
  title?: string;
  description?: string | null;
  language?: string;
  sourceUrl?: string | null;
  collectionId?: string;
};

const versionIngestionSelect = {
  id: true,
  orgId: true,
  documentId: true,
  versionNumber: true,
  originalFilename: true,
  storagePath: true,
  mimeType: true,
  status: true,
  indexGeneration: true,
  document: {
    select: {
      id: true,
      collectionId: true,
      deletedAt: true,
    },
  },
} satisfies Prisma.DocumentVersionSelect;

export type VersionIngestionRecord =
  Prisma.DocumentVersionGetPayload<{
    select: typeof versionIngestionSelect;
  }>;

export type VersionIngestionStageUpdate = {
  status?: DocumentStatus;
  stage: string | null;
  errorCode?: string | null;
};

export type CompleteVersionIngestionData = {
  orgId: string;
  documentId: string;
  versionId: string;
  indexGeneration: number;
  pageCount: number;
  chunkCount: number;
  pageCoveragePercent: number;
  chunkerVersion: string;
  embeddingModel: string;
  lowText: boolean;
};

export type DocumentVersionRecord =
  Prisma.DocumentVersionGetPayload<{
    select: typeof versionPublicSelect;
  }>;

const documentPermissionSelect = {
  id: true,
  orgId: true,
  documentId: true,
  subjectType: true,
  subjectId: true,
  effect: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.DocumentPermissionSelect;

export type DocumentPermissionRecord =
  Prisma.DocumentPermissionGetPayload<{
    select: typeof documentPermissionSelect;
  }>;

export type CreateNextVersionData = {
  versionId: string;
  orgId: string;
  documentId: string;
  originalFilename: string;
  sizeBytes: number;
  sha256: string;
  mimeType: string;
};

export type CreateNextVersionResult =
  | {
      status: "created";
      version: DocumentVersionRecord;
      versionNumber: number;
      storagePath: string;
    }
  | { status: "document_not_found" }
  | {
      status: "duplicate";
      existingVersionId: string;
      versionNumber: number;
      versionStatus: DocumentStatus;
    };

export type ActivateVersionResult =
  | {
      status: "activated";
      activeVersionId: string;
      versionNumber: number;
      supersededVersionId: string | null;
    }
  | { status: "document_not_found" }
  | { status: "version_not_found" }
  | {
      status: "version_not_ready";
      versionStatus: DocumentStatus;
    };

export type ReplaceDocumentPermissionInput = {
  subjectType: SubjectType;
  subjectId: string;
  effect: DocumentPermissionEffect;
};

export type ReplaceDocumentPermissionsResult =
  | {
      status: "replaced";
      permissions: DocumentPermissionRecord[];
    }
  | { status: "document_not_found" };

type RawChunkRow = {
  chunk_id: string;
  document_id: string;
  version_id: string;
  ordinal: number;
  text: string;
  token_count: number;
  page_start: number;
  page_end: number;
  heading_path: string[];
  block_ids: string[];
  chunker_version: string;
  embedding_model: string;
  is_active: boolean;
  created_at: Date;
};

export type ChunkDebugRecord = {
  chunkId: string;
  documentId: string;
  versionId: string;
  ordinal: number;
  text: string;
  tokenCount: number;
  pageStart: number;
  pageEnd: number;
  headingPath: string[];
  blockIds: string[];
  chunkerVersion: string;
  embeddingModel: string;
  isActive: boolean;
  createdAt: Date;
};

/**
 * Document access ka single source of truth.
 *
 * can_read(user, doc) =
 *   doc.orgId == actor.orgId
 *   AND doc.deletedAt IS NULL
 *   AND collection active (archivedAt null)
 *   AND (
 *     collection visible to actor
 *     OR explicit document ALLOW permission
 *   )
 *   AND NOT explicit document DENY permission
 *
 * DENY always wins.
 */
function visibleDocumentWhere(
  actor: VisibleDocumentActor
): Prisma.DocumentWhereInput {
  const memberSubjectOr: Prisma.CollectionMemberWhereInput[] =
    [
      {
        subjectType: "USER",
        subjectId: actor.userId,
      },
      {
        subjectType: "ROLE",
        subjectId: actor.role,
      },
    ];

  const permissionSubjectOr: Prisma.DocumentPermissionWhereInput[] =
    [
      {
        subjectType: "USER",
        subjectId: actor.userId,
      },
      {
        subjectType: "ROLE",
        subjectId: actor.role,
      },
    ];

  const collectionVisibility: Prisma.CollectionWhereInput[] =
    [
      {
        visibility: "RESTRICTED",
        members: {
          some: {
            orgId: actor.orgId,
            OR: memberSubjectOr,
          },
        },
      },
    ];

  if (actor.canReadOrgDocuments) {
    collectionVisibility.unshift({
      visibility: "ORG",
    });
  }

  return {
    orgId: actor.orgId,
    deletedAt: null,
    collection: {
      orgId: actor.orgId,
      archivedAt: null,
    },
    AND: [
      {
        OR: [
          {
            collection: {
              orgId: actor.orgId,
              archivedAt: null,
              OR: collectionVisibility,
            },
          },
          {
            permissions: {
              some: {
                orgId: actor.orgId,
                effect: "ALLOW",
                OR: permissionSubjectOr,
              },
            },
          },
        ],
      },
      {
        NOT: {
          permissions: {
            some: {
              orgId: actor.orgId,
              effect: "DENY",
              OR: permissionSubjectOr,
            },
          },
        },
      },
    ],
  };
}

/**
 * Document row ko FOR UPDATE lock karta hai.
 *
 * Kyun?
 * - Do parallel version uploads same versionNumber na lein.
 * - Do parallel permission PUT same document ki permissions mix na karein.
 * - Activation ke waqt document delete na ho jaye.
 */
async function lockDocumentRow(
  tx: Prisma.TransactionClient,
  orgId: string,
  documentId: string
): Promise<boolean> {
  const rows = await tx.$queryRaw<
    Array<{ id: string }>
  >`
    SELECT id
    FROM app."Document"
    WHERE id = ${documentId}::uuid
      AND "orgId" = ${orgId}::uuid
      AND "deletedAt" IS NULL
    FOR UPDATE
  `;

  return rows.length > 0;
}

export const documentRepository = {
  findByOrgAndSha256(
    orgId: string,
    sha256: string
  ) {
    return prisma.document.findUnique({
      where: {
        orgId_sha256: {
          orgId,
          sha256,
        },
      },
      select: {
        id: true,
        title: true,
        deletedAt: true,
      },
    });
  },

  createWithFirstVersion(
    data: CreateDocumentWithVersionData
  ) {
    return prisma.$transaction(async (tx) => {
      await tx.document.create({
        data: {
          id: data.documentId,
          orgId: data.orgId,
          collectionId: data.collectionId,
          title: data.title,
          description: data.description ?? null,
          language: data.language,
          sourceUrl: data.sourceUrl ?? null,
          sha256: data.sha256,
          createdById: data.createdById,
        },
        select: { id: true },
      });

      await tx.documentVersion.create({
        data: {
          id: data.versionId,
          orgId: data.orgId,
          documentId: data.documentId,
          versionNumber: 1,
          originalFilename: data.originalFilename,
          storagePath: data.storagePath,
          sizeBytes: data.sizeBytes,
          sha256: data.sha256,
          mimeType: data.mimeType,
          status: "UPLOADED",
          indexGeneration: 1,
        },
        select: { id: true },
      });

      return tx.document.update({
        where: { id: data.documentId },
        data: {
          activeVersionId: data.versionId,
        },
        select: documentSummarySelect,
      });
    });
  },

  markVersionQueued(
    orgId: string,
    versionId: string,
    bullJobId: string
  ) {
    return prisma.documentVersion.updateMany({
      where: {
        id: versionId,
        orgId,
        // Worker already process kar raha ho to status wapas QUEUED na karo.
        status: "UPLOADED",
      },
      data: {
        status: "QUEUED",
        bullJobId,
        errorCode: null,
      },
    });
  },

  deleteDocumentHard(documentId: string) {
    return prisma.document.deleteMany({
      where: { id: documentId },
    });
  },

  listVisible(
    actor: VisibleDocumentActor,
    filters: {
      collectionId?: string;
      limit: number;
      offset: number;
    }
  ): Promise<{
    documents: DocumentRecord[];
    total: number;
  }> {
    const where: Prisma.DocumentWhereInput = {
      ...visibleDocumentWhere(actor),
      ...(filters.collectionId
        ? { collectionId: filters.collectionId }
        : {}),
    };

    return prisma
      .$transaction([
        prisma.document.findMany({
          where,
          select: documentSummarySelect,
          orderBy: { createdAt: "desc" },
          skip: filters.offset,
          take: filters.limit,
        }),
        prisma.document.count({ where }),
      ])
      .then(([documents, total]) => ({
        documents,
        total,
      }));
  },

  /**
   * Retrieval ke liye user ke visible documents laata hai.
   *
   * Ye wahi `visibleDocumentWhere` predicate use karta hai jo
   * document list/detail API use karti hai. Isliye search scope me
   * koi naya permission rule duplicate nahi hota.
   */
  listVisibleForRetrieval(
    actor: VisibleDocumentActor,
    filters: RetrievalDocumentFilters = {}
  ): Promise<RetrievalDocumentRecord[]> {
    const dateFilter: Prisma.DateTimeFilter = {};

    if (filters.dateFrom) {
      dateFilter.gte = filters.dateFrom;
    }

    if (filters.dateTo) {
      dateFilter.lte = filters.dateTo;
    }

    const where: Prisma.DocumentWhereInput = {
      ...visibleDocumentWhere(actor),
      ...(filters.collectionId
        ? { collectionId: filters.collectionId }
        : {}),
      ...(filters.documentIds
        ? { id: { in: filters.documentIds } }
        : {}),
      ...(filters.language
        ? {
            language: {
              equals: filters.language,
              mode: "insensitive",
            },
          }
        : {}),
      ...(filters.dateFrom || filters.dateTo
        ? { createdAt: dateFilter }
        : {}),
    };

    return prisma.document.findMany({
      where,
      select: retrievalDocumentSelect,
      orderBy: [{ id: "asc" }],
    });
  },

  findVisibleById(
    actor: VisibleDocumentActor,
    documentId: string
  ) {
    return prisma.document.findFirst({
      where: {
        ...visibleDocumentWhere(actor),
        id: documentId,
      },
      select: documentDetailSelect,
    });
  },

  findVisibleDownloadInfo(
    actor: VisibleDocumentActor,
    documentId: string
  ) {
    return prisma.document.findFirst({
      where: {
        ...visibleDocumentWhere(actor),
        id: documentId,
      },
      select: {
        id: true,
        activeVersionId: true,
        activeVersion: {
          select: {
            id: true,
            versionNumber: true,
            storagePath: true,
            originalFilename: true,
          },
        },
      },
    });
  },

  async updateMetadata(
    orgId: string,
    documentId: string,
    data: UpdateDocumentMetadataData
  ): Promise<DocumentRecord | null> {
    return prisma.$transaction(async (tx) => {
      await tx.document.updateMany({
        where: {
          id: documentId,
          orgId,
          deletedAt: null,
        },
        data,
      });

      return tx.document.findUnique({
        where: { id: documentId },
        select: documentSummarySelect,
      });
    });
  },

  softDelete(
    orgId: string,
    documentId: string
  ) {
    return prisma.document.updateMany({
      where: {
        id: documentId,
        orgId,
        deletedAt: null,
      },
      data: {
        deletedAt: new Date(),
      },
    });
  },

  /**
   * Historical messages ke citation snapshots ke liye document ka
   * current existence/deleted status laata hai.
   *
   * Document soft-deleted ho ya row missing ho to UI "source removed"
   * dikha sakti hai, lekin stored citation snapshot immutable rehta hai.
   */
  findCitationSources(
    orgId: string,
    documentIds: string[]
  ) {
    if (documentIds.length === 0) {
      return Promise.resolve([]);
    }

    return prisma.document.findMany({
      where: {
        orgId,
        id: { in: documentIds },
      },
      select: {
        id: true,
        deletedAt: true,
      },
    });
  },

  // -----------------------------------------------------------------------
  // Version management
  // -----------------------------------------------------------------------

  findVersionById(
    orgId: string,
    documentId: string,
    versionId: string
  ) {
    return prisma.documentVersion.findFirst({
      where: {
        id: versionId,
        orgId,
        documentId,
      },
      select: versionPublicSelect,
    });
  },

  createNextVersion(
    data: CreateNextVersionData
  ): Promise<CreateNextVersionResult> {
    return prisma.$transaction(async (tx) => {
      const locked = await lockDocumentRow(
        tx,
        data.orgId,
        data.documentId
      );

      if (!locked) {
        return {
          status: "document_not_found" as const,
        };
      }

      const duplicate =
        await tx.documentVersion.findFirst({
          where: {
            orgId: data.orgId,
            documentId: data.documentId,
            sha256: data.sha256,
          },
          select: {
            id: true,
            versionNumber: true,
            status: true,
          },
        });

      if (duplicate) {
        return {
          status: "duplicate" as const,
          existingVersionId: duplicate.id,
          versionNumber: duplicate.versionNumber,
          versionStatus: duplicate.status,
        };
      }

      const last =
        await tx.documentVersion.findFirst({
          where: {
            orgId: data.orgId,
            documentId: data.documentId,
          },
          orderBy: {
            versionNumber: "desc",
          },
          select: {
            versionNumber: true,
          },
        });

      const versionNumber =
        (last?.versionNumber ?? 0) + 1;

      const storagePath =
        `org/${data.orgId}/documents/${data.documentId}` +
        `/v${versionNumber}/${data.originalFilename}`;

      const version =
        await tx.documentVersion.create({
          data: {
            id: data.versionId,
            orgId: data.orgId,
            documentId: data.documentId,
            versionNumber,
            originalFilename:
              data.originalFilename,
            storagePath,
            sizeBytes: data.sizeBytes,
            sha256: data.sha256,
            mimeType: data.mimeType,
            status: "UPLOADED",
            indexGeneration: 1,
          },
          select: versionPublicSelect,
        });

      return {
        status: "created" as const,
        version,
        versionNumber,
        storagePath,
      };
    });
  },

  deleteUnuploadedVersion(
    orgId: string,
    documentId: string,
    versionId: string
  ) {
    return prisma.documentVersion.deleteMany({
      where: {
        id: versionId,
        orgId,
        documentId,
        status: "UPLOADED",
      },
    });
  },

  activateVersion(params: {
    orgId: string;
    documentId: string;
    versionId: string;
  }): Promise<ActivateVersionResult> {
    return prisma.$transaction(async (tx) => {
      const locked = await lockDocumentRow(
        tx,
        params.orgId,
        params.documentId
      );

      if (!locked) {
        return {
          status: "document_not_found" as const,
        };
      }

      const document = await tx.document.findUnique(
        {
          where: { id: params.documentId },
          select: {
            activeVersionId: true,
          },
        }
      );

      if (!document) {
        return {
          status: "document_not_found" as const,
        };
      }

      const target =
        await tx.documentVersion.findFirst({
          where: {
            id: params.versionId,
            orgId: params.orgId,
            documentId: params.documentId,
          },
          select: {
            id: true,
            versionNumber: true,
            status: true,
            pageCoveragePercent: true,
          },
        });

      if (!target) {
        return {
          status: "version_not_found" as const,
        };
      }

      const searchable =
        target.status === "INDEXED" ||
        target.status === "INDEXED_LOW_TEXT" ||
        target.status === "SUPERSEDED";

      if (!searchable) {
        return {
          status: "version_not_ready" as const,
          versionStatus: target.status,
        };
      }

      // SUPERSEDED purana status bhool jata hai.
      // Low-text version wapas activate ho to coverage se detect karo.
      const activeStatus:
        | "INDEXED"
        | "INDEXED_LOW_TEXT" =
        target.status === "INDEXED_LOW_TEXT" ||
        (target.status === "SUPERSEDED" &&
          target.pageCoveragePercent !== null &&
          target.pageCoveragePercent < 30)
          ? "INDEXED_LOW_TEXT"
          : "INDEXED";

      let supersededVersionId: string | null =
        null;

      if (
        document.activeVersionId &&
        document.activeVersionId !== target.id
      ) {
        const previous =
          await tx.documentVersion.findFirst(
            {
              where: {
                id: document.activeVersionId,
                orgId: params.orgId,
                documentId: params.documentId,
              },
              select: {
                id: true,
                status: true,
              },
            }
          );

        if (previous) {
          const previousSearchable =
            previous.status === "INDEXED" ||
            previous.status === "INDEXED_LOW_TEXT";

          await tx.documentVersion.updateMany({
            where: {
              id: previous.id,
              orgId: params.orgId,
              documentId: params.documentId,
              status: {
                in: [
                  "INDEXED",
                  "INDEXED_LOW_TEXT",
                ],
              },
            },
            data: {
              status: "SUPERSEDED",
            },
          });

          if (previousSearchable) {
            supersededVersionId = previous.id;
          }
        }
      }

      await tx.documentVersion.update({
        where: { id: target.id },
        data: {
          status: activeStatus,
          stage: null,
          errorCode: null,
        },
      });

      await tx.document.update({
        where: { id: params.documentId },
        data: {
          activeVersionId: target.id,
        },
      });

      // Metadata aur search chunks ek hi transaction me switch.
      await tx.$executeRaw`
        UPDATE public.chunks
        SET is_active = (version_id = ${target.id})
        WHERE org_id = ${params.orgId}
          AND document_id = ${params.documentId}
      `;

      return {
        status: "activated" as const,
        activeVersionId: target.id,
        versionNumber: target.versionNumber,
        supersededVersionId,
      };
    });
  },

  // -----------------------------------------------------------------------
  // Document permissions
  // -----------------------------------------------------------------------

  listPermissions(
    orgId: string,
    documentId: string
  ) {
    return prisma.documentPermission.findMany({
      where: {
        orgId,
        documentId,
      },
      select: documentPermissionSelect,
      orderBy: [
        { subjectType: "asc" },
        { subjectId: "asc" },
      ],
    });
  },

  replacePermissions(params: {
    orgId: string;
    documentId: string;
    permissions: ReplaceDocumentPermissionInput[];
  }): Promise<ReplaceDocumentPermissionsResult> {
    return prisma.$transaction(async (tx) => {
      const locked = await lockDocumentRow(
        tx,
        params.orgId,
        params.documentId
      );

      if (!locked) {
        return {
          status: "document_not_found" as const,
        };
      }

      await tx.documentPermission.deleteMany({
        where: {
          orgId: params.orgId,
          documentId: params.documentId,
        },
      });

      if (params.permissions.length > 0) {
        await tx.documentPermission.createMany({
          data: params.permissions.map(
            (permission) => ({
              orgId: params.orgId,
              documentId: params.documentId,
              subjectType:
                permission.subjectType,
              subjectId: permission.subjectId,
              effect: permission.effect,
            })
          ),
        });
      }

      const permissions =
        await tx.documentPermission.findMany({
          where: {
            orgId: params.orgId,
            documentId: params.documentId,
          },
          select: documentPermissionSelect,
          orderBy: [
            { subjectType: "asc" },
            { subjectId: "asc" },
          ],
        });

      return {
        status: "replaced" as const,
        permissions,
      };
    });
  },

  // -----------------------------------------------------------------------
  // Chunk debug (AI-owned public.chunks table, read-only from backend)
  // -----------------------------------------------------------------------

  async listChunks(params: {
    orgId: string;
    documentId: string;
    versionId: string;
    limit: number;
    offset: number;
  }): Promise<{
    chunks: ChunkDebugRecord[];
    total: number;
  }> {
    const rows = await prisma.$queryRaw<
      RawChunkRow[]
    >`
      SELECT
        chunk_id,
        document_id,
        version_id,
        ordinal,
        text,
        token_count,
        page_start,
        page_end,
        heading_path,
        block_ids,
        chunker_version,
        embedding_model,
        is_active,
        created_at
      FROM public.chunks
      WHERE org_id = ${params.orgId}
        AND document_id = ${params.documentId}
        AND version_id = ${params.versionId}
      ORDER BY ordinal ASC
      LIMIT ${params.limit}
      OFFSET ${params.offset}
    `;

    const countRows = await prisma.$queryRaw<
      Array<{ count: number }>
    >`
      SELECT COUNT(*)::int AS count
      FROM public.chunks
      WHERE org_id = ${params.orgId}
        AND document_id = ${params.documentId}
        AND version_id = ${params.versionId}
    `;

    return {
      total: countRows[0]?.count ?? 0,
      chunks: rows.map((row) => ({
        chunkId: row.chunk_id,
        documentId: row.document_id,
        versionId: row.version_id,
        ordinal: row.ordinal,
        text: row.text,
        tokenCount: row.token_count,
        pageStart: row.page_start,
        pageEnd: row.page_end,
        headingPath: row.heading_path,
        blockIds: row.block_ids,
        chunkerVersion:
          row.chunker_version,
        embeddingModel:
          row.embedding_model,
        isActive: row.is_active,
        createdAt: row.created_at,
      })),
    };
  },

  // -----------------------------------------------------------------------
  // Ingestion worker support
  // -----------------------------------------------------------------------

  findVersionForIngestion(
    orgId: string,
    versionId: string
  ): Promise<VersionIngestionRecord | null> {
    return prisma.documentVersion.findFirst({
      where: {
        id: versionId,
        orgId,
      },
      select: versionIngestionSelect,
    });
  },

  /**
   * Progress update sirf tab hoga jab version same org ka ho aur
   * indexGeneration match kare. Purana job naye reindex job ko
   * overwrite nahi kar sakta.
   */
  markVersionIngestionState(
    orgId: string,
    versionId: string,
    indexGeneration: number,
    data: VersionIngestionStageUpdate
  ) {
    return prisma.documentVersion.updateMany({
      where: {
        id: versionId,
        orgId,
        indexGeneration,
      },
      data,
    });
  },

  /**
   * Final success in one transaction:
   *  - version ko INDEXED / INDEXED_LOW_TEXT karo
   *  - document.activeVersionId naye version par set karo
   *  - purane active version ko SUPERSEDED karo
   *
   * Agar job stale hai (generation mismatch) to kuch update nahi hota.
   */
  completeVersionIngestion(
    data: CompleteVersionIngestionData
  ): Promise<
    | { updated: true; versionNumber: number }
    | { updated: false; versionNumber: null }
  > {
    return prisma.$transaction(async (tx) => {
      const version = await tx.documentVersion.findFirst({
        where: {
          id: data.versionId,
          orgId: data.orgId,
          documentId: data.documentId,
          indexGeneration: data.indexGeneration,
        },
        select: {
          id: true,
          versionNumber: true,
        },
      });

      if (!version) {
        return {
          updated: false as const,
          versionNumber: null,
        };
      }

      const document = await tx.document.findFirst({
        where: {
          id: data.documentId,
          orgId: data.orgId,
          deletedAt: null,
        },
        select: {
          id: true,
          activeVersionId: true,
        },
      });

      if (!document) {
        return {
          updated: false as const,
          versionNumber: null,
        };
      }

      if (
        document.activeVersionId &&
        document.activeVersionId !== data.versionId
      ) {
        await tx.documentVersion.updateMany({
          where: {
            id: document.activeVersionId,
            orgId: data.orgId,
            documentId: data.documentId,
            status: {
              in: ["INDEXED", "INDEXED_LOW_TEXT"],
            },
          },
          data: {
            status: "SUPERSEDED",
          },
        });
      }

      await tx.documentVersion.update({
        where: {
          id: data.versionId,
        },
        data: {
          status: data.lowText
            ? "INDEXED_LOW_TEXT"
            : "INDEXED",
          stage: null,
          errorCode: null,
          pageCount: data.pageCount,
          chunkCount: data.chunkCount,
          pageCoveragePercent:
            data.pageCoveragePercent,
          chunkerVersion: data.chunkerVersion,
          embeddingModel: data.embeddingModel,
          indexedAt: new Date(),
        },
      });

      await tx.document.update({
        where: {
          id: data.documentId,
        },
        data: {
          activeVersionId: data.versionId,
        },
      });

      // Metadata activation ke saath hi chunks switch karo.
      // Same transaction hai, isliye failure par dono rollback honge.
      await tx.$executeRaw`
        UPDATE public.chunks
        SET is_active = (version_id = ${data.versionId})
        WHERE org_id = ${data.orgId}
          AND document_id = ${data.documentId}
      `;

      return {
        updated: true as const,
        versionNumber: version.versionNumber,
      };
    });
  },

  /**
   * Permanent failure ya retries khatam hone par version FAILED karo.
   * activeVersionId ko nahi chhedte: purana indexed version serve karta rahega.
   */
  failVersionIngestion(
    orgId: string,
    documentId: string,
    versionId: string,
    indexGeneration: number,
    errorCode: string
  ) {
    return prisma.documentVersion.updateMany({
      where: {
        id: versionId,
        orgId,
        documentId,
        indexGeneration,
        status: {
          in: [
            "UPLOADED",
            "QUEUED",
            "PROCESSING",
            "FAILED",
          ],
        },
      },
      data: {
        status: "FAILED",
        stage: null,
        errorCode,
      },
    });
  },
};