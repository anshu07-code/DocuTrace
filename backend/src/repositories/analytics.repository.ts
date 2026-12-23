import type { Prisma } from "@prisma/client";

import { prisma } from "../db";

function collectionScopeWhere(
  collectionIds: string[] | null
): { collectionId?: { in: string[] } } {
  return collectionIds !== null
    ? { collectionId: { in: collectionIds } }
    : {};
}

const usageRecordSelect = {
  id: true,
  orgId: true,
  userId: true,
  conversationId: true,
  messageId: true,
  model: true,
  promptTokens: true,
  completionTokens: true,
  totalTokens: true,
  latencyMs: true,
  abstained: true,
  createdAt: true,
  user: {
    select: {
      id: true,
      email: true,
      displayName: true,
    },
  },
} satisfies Prisma.UsageRecordSelect;

export type AnalyticsUsageRecord =
  Prisma.UsageRecordGetPayload<{
    select: typeof usageRecordSelect;
  }>;

const analyticsDocumentSelect = {
  id: true,
  title: true,
  collectionId: true,
  activeVersionId: true,
  activeVersion: {
    select: {
      id: true,
      versionNumber: true,
      status: true,
      errorCode: true,
      pageCount: true,
      chunkCount: true,
      sizeBytes: true,
      createdAt: true,
      indexedAt: true,
    },
  },
} satisfies Prisma.DocumentSelect;

export type AnalyticsDocumentRecord =
  Prisma.DocumentGetPayload<{
    select: typeof analyticsDocumentSelect;
  }>;

const analyticsVersionSelect = {
  id: true,
  documentId: true,
  versionNumber: true,
  status: true,
  errorCode: true,
  pageCount: true,
  chunkCount: true,
  sizeBytes: true,
  createdAt: true,
  indexedAt: true,
  document: {
    select: {
      title: true,
      collectionId: true,
    },
  },
} satisfies Prisma.DocumentVersionSelect;

export type AnalyticsVersionRecord =
  Prisma.DocumentVersionGetPayload<{
    select: typeof analyticsVersionSelect;
  }>;

const unansweredAssistantSelect = {
  id: true,
  conversationId: true,
  createdAt: true,
} satisfies Prisma.MessageSelect;

export type UnansweredAssistantRecord =
  Prisma.MessageGetPayload<{
    select: typeof unansweredAssistantSelect;
  }>;

const userMessageSelect = {
  id: true,
  conversationId: true,
  content: true,
  createdAt: true,
} satisfies Prisma.MessageSelect;

export type AnalyticsUserMessageRecord =
  Prisma.MessageGetPayload<{
    select: typeof userMessageSelect;
  }>;

export const analyticsRepository = {
  /**
   * Active (non-deleted) documents in org, optionally restricted to
   * manager-created collections.
   */
  listDocuments(
    orgId: string,
    collectionIds: string[] | null
  ): Promise<AnalyticsDocumentRecord[]> {
    return prisma.document.findMany({
      where: {
        orgId,
        deletedAt: null,
        ...collectionScopeWhere(collectionIds),
      },
      select: analyticsDocumentSelect,
      orderBy: {
        createdAt: "desc",
      },
    });
  },

  /**
   * Versions of non-deleted docs (including superseded history) for
   * storage usage and ingestion health.
   */
  listVersionsForIngestion(
    orgId: string,
    collectionIds: string[] | null
  ): Promise<AnalyticsVersionRecord[]> {
    return prisma.documentVersion.findMany({
      where: {
        orgId,
        document: {
          orgId,
          deletedAt: null,
          ...collectionScopeWhere(collectionIds),
        },
      },
      select: analyticsVersionSelect,
    });
  },

  listUsageRecords(
    orgId: string,
    from: Date,
    to: Date
  ): Promise<AnalyticsUsageRecord[]> {
    return prisma.usageRecord.findMany({
      where: {
        orgId,
        createdAt: {
          gte: from,
          lte: to,
        },
      },
      select: usageRecordSelect,
      orderBy: {
        createdAt: "asc",
      },
    });
  },

  listCollectionIdsCreatedBy(
    orgId: string,
    userId: string
  ): Promise<{ id: string }[]> {
    return prisma.collection.findMany({
      where: {
        orgId,
        createdById: userId,
      },
      select: {
        id: true,
      },
    });
  },

  listAbstainedAssistants(
    orgId: string,
    from: Date,
    to: Date,
    take: number
  ): Promise<UnansweredAssistantRecord[]> {
    return prisma.message.findMany({
      where: {
        orgId,
        role: "ASSISTANT",
        abstained: true,
        status: "COMPLETED",
        createdAt: {
          gte: from,
          lte: to,
        },
      },
      select: unansweredAssistantSelect,
      orderBy: {
        createdAt: "desc",
      },
      take,
    });
  },

  /**
   * Conversations me user messages fetch karte hain taaki abstained
   * assistant answer se just pehle wala question pair kar sakein.
   */
  countAbstainedAssistants(
    orgId: string,
    from: Date,
    to: Date
  ): Promise<number> {
    return prisma.message.count({
      where: {
        orgId,
        role: "ASSISTANT",
        abstained: true,
        status: "COMPLETED",
        createdAt: {
          gte: from,
          lte: to,
        },
      },
    });
  },

  listUserMessagesForConversations(
    orgId: string,
    conversationIds: string[],
    to: Date
  ): Promise<AnalyticsUserMessageRecord[]> {
    if (conversationIds.length === 0) {
      return Promise.resolve([]);
    }

    return prisma.message.findMany({
      where: {
        orgId,
        conversationId: {
          in: conversationIds,
        },
        role: "USER",
        createdAt: {
          lte: to,
        },
      },
      select: userMessageSelect,
      orderBy: {
        createdAt: "asc",
      },
    });
  },
};
