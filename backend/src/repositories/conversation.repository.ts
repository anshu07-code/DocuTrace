import type { Prisma } from "@prisma/client";

import { prisma } from "../db";

const conversationSelect = {
  id: true,
  orgId: true,
  userId: true,
  title: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ConversationSelect;

export type ConversationRecord =
  Prisma.ConversationGetPayload<{
    select: typeof conversationSelect;
  }>;

export type ListConversationsParams = {
  orgId: string;
  userId: string;
  search?: string;
  limit: number;
  offset: number;
};

export const conversationRepository = {
  create(
    orgId: string,
    userId: string,
    title: string
  ) {
    return prisma.conversation.create({
      data: {
        orgId,
        userId,
        title,
      },
      select: conversationSelect,
    });
  },

  /**
   * Conversation hamesha owner (org + user) ke scope me dhoondhte hain.
   * Dusre user ki conversation id guess karne par bhi 404 milega.
   */
  findForUser(
    orgId: string,
    userId: string,
    conversationId: string
  ) {
    return prisma.conversation.findFirst({
      where: {
        id: conversationId,
        orgId,
        userId,
      },
      select: conversationSelect,
    });
  },

  async listForUser(
    params: ListConversationsParams
  ): Promise<{
    conversations: ConversationRecord[];
    total: number;
  }> {
    const where: Prisma.ConversationWhereInput = {
      orgId: params.orgId,
      userId: params.userId,
    };

    if (params.search && params.search.length > 0) {
      where.title = {
        contains: params.search,
        mode: "insensitive",
      };
    }

    const [conversations, total] = await prisma.$transaction([
      prisma.conversation.findMany({
        where,
        select: conversationSelect,
        orderBy: [
          { updatedAt: "desc" },
          { id: "desc" },
        ],
        skip: params.offset,
        take: params.limit,
      }),
      prisma.conversation.count({ where }),
    ]);

    return { conversations, total };
  },

  /**
   * Ownership check ke saath title update.
   * Conversation nahi mili / kisi aur ki hai to null.
   */
  async updateTitle(
    orgId: string,
    userId: string,
    conversationId: string,
    title: string
  ): Promise<ConversationRecord | null> {
    const result = await prisma.conversation.updateMany({
      where: {
        id: conversationId,
        orgId,
        userId,
      },
      data: { title },
    });

    if (result.count === 0) {
      return null;
    }

    return prisma.conversation.findUnique({
      where: { id: conversationId },
      select: conversationSelect,
    });
  },

  /**
   * Hard delete: messages cascade delete hote hain (DB FK),
   * usage records preserve rehte hain with conversationId = null.
   */
  async deleteForUser(
    orgId: string,
    userId: string,
    conversationId: string
  ): Promise<boolean> {
    const result = await prisma.conversation.deleteMany({
      where: {
        id: conversationId,
        orgId,
        userId,
      },
    });

    return result.count > 0;
  },
};
