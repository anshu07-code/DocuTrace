import type {
  DocumentStatus,
  Role,
} from "@prisma/client";

import { documentRepository } from "../repositories/document.repository";
import { permissionRepository } from "../repositories/permission.repository";
import type { AccessScopePayload } from "./ai.service";

export type AccessScopeActor = {
  orgId: string;
  userId: string;
  role: Role;
};

export type AccessScopeFilters = {
  collectionId?: string;
  documentIds?: string[];
  language?: string;
  dateFrom?: Date;
  dateTo?: Date;
};

export type AccessibleDocumentSummary = {
  id: string;
  title: string;
  language: string;
  collectionId: string;
  collectionName: string;
  activeVersionId: string | null;
  activeVersionStatus: DocumentStatus | null;
};

export type BuiltAccessScope = {
  scope: AccessScopePayload;
  documents: AccessibleDocumentSummary[];
  searchableDocumentIds: string[];
};

const SEARCHABLE_STATUSES: ReadonlySet<DocumentStatus> =
  new Set(["INDEXED", "INDEXED_LOW_TEXT"]);

/**
 * Express backend hi authorization authority hai.
 *
 * Ye builder wahi `visibleDocumentWhere` rule use karta hai jo
 * document API use karti hai, aur AI service ke liye explicit
 * allowed document ids banata hai. `allow_all` hamesha false rehta hai.
 */
async function build(
  actor: AccessScopeActor,
  filters: AccessScopeFilters = {}
): Promise<BuiltAccessScope> {
  const permissions =
    await permissionRepository.listForRole(actor.role);

  const rows =
    await documentRepository.listVisibleForRetrieval(
      {
        orgId: actor.orgId,
        userId: actor.userId,
        role: actor.role,
        canReadOrgDocuments:
          permissions.includes("DOCUMENT_READ"),
      },
      filters
    );

  const documents: AccessibleDocumentSummary[] =
    rows.map((row) => ({
      id: row.id,
      title: row.title,
      language: row.language,
      collectionId: row.collectionId,
      collectionName: row.collection.name,
      activeVersionId: row.activeVersionId,
      activeVersionStatus:
        row.activeVersion?.status ?? null,
    }));

  const searchableDocumentIds = documents
    .filter(
      (document) =>
        document.activeVersionId !== null &&
        document.activeVersionStatus !== null &&
        SEARCHABLE_STATUSES.has(
          document.activeVersionStatus
        )
    )
    .map((document) => document.id)
    .sort();

  const scope: AccessScopePayload = {
    tenant_id: actor.orgId,
    user_id: actor.userId,
    document_ids: documents
      .map((document) => document.id)
      .sort(),
    allow_all: false,
  };

  return {
    scope,
    documents,
    searchableDocumentIds,
  };
}

export const accessScopeService = {
  build,
};
