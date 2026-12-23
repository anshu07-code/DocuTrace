import type { Role } from "@prisma/client";

import { logger } from "../utils/logger";
import { measureStage } from "../utils/metrics";
import type { SearchInput } from "../validators/search.validator";
import { accessScopeService } from "./access-scope.service";
import { aiService } from "./ai.service";

export type SearchActor = {
  orgId: string;
  userId: string;
  role: Role;
};

export type SearchHit = {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  collectionId: string;
  collectionName: string;
  activeVersionId: string | null;
  ordinal: number;
  text: string;
  tokenCount: number;
  pageStart: number;
  pageEnd: number;
  headingPath: string[];
  blockIds: string[];
  score: number;
  rank: number;
};

export type SearchResult = {
  question: string;
  topK: number;
  hits: SearchHit[];
  meta: {
    accessibleDocumentCount: number;
    searchableDocumentCount: number;
    hitCount: number;
  };
};

function parseOptionalDate(
  value: string | undefined
): Date | undefined {
  if (!value) {
    return undefined;
  }

  return new Date(value);
}

async function search(
  actor: SearchActor,
  input: SearchInput
): Promise<SearchResult> {
  const builtScope = await measureStage(
    "access_scope",
    () =>
      accessScopeService.build(actor, {
        collectionId: input.collectionId,
        documentIds: input.documentIds,
        language: input.language,
        dateFrom: parseOptionalDate(input.dateFrom),
        dateTo: parseOptionalDate(input.dateTo),
      })
  );

  const baseResult = {
    question: input.question,
    topK: input.topK,
  };

  // Koi indexed/searchable document nahi to AI call ki zaroorat nahi.
  if (builtScope.searchableDocumentIds.length === 0) {
    return {
      ...baseResult,
      hits: [],
      meta: {
        accessibleDocumentCount:
          builtScope.documents.length,
        searchableDocumentCount: 0,
        hitCount: 0,
      },
    };
  }

  const aiHits = await measureStage(
    "ai_search",
    () =>
      aiService.searchChunks({
        question: input.question,
        scope: builtScope.scope,
        topK: input.topK,
      })
  );

  const documentsById = new Map(
    builtScope.documents.map((document) => [
      document.id,
      document,
    ])
  );

  const hits: SearchHit[] = [];

  for (const hit of aiHits) {
    const document = documentsById.get(hit.document_id);

    // Defense in depth: AI scope ke bahar ka hit ho to drop karo.
    if (!document) {
      logger.warn(
        { documentId: hit.document_id },
        "dropping AI search hit outside access scope"
      );
      continue;
    }

    hits.push({
      chunkId: hit.chunk_id,
      documentId: hit.document_id,
      documentTitle: document.title,
      collectionId: document.collectionId,
      collectionName: document.collectionName,
      activeVersionId: document.activeVersionId,
      ordinal: hit.ordinal,
      text: hit.text,
      tokenCount: hit.token_count,
      pageStart: hit.page_start,
      pageEnd: hit.page_end,
      headingPath: hit.heading_path,
      blockIds: hit.block_ids,
      score: hit.score,
      rank: hit.rank,
    });
  }

  return {
    ...baseResult,
    hits,
    meta: {
      accessibleDocumentCount:
        builtScope.documents.length,
      searchableDocumentCount:
        builtScope.searchableDocumentIds.length,
      hitCount: hits.length,
    },
  };
}

export const searchService = {
  search,
};
