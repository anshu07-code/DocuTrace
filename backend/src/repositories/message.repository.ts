import type { Prisma } from "@prisma/client";

import { prisma } from "../db";

const messageSelect = {
  id: true,
  orgId: true,
  conversationId: true,
  role: true,
  content: true,
  citations: true,
  abstained: true,
  latencyMs: true,
  promptTokens: true,
  completionTokens: true,
  totalTokens: true,
  model: true,
  promptVersion: true,
  retrievalConfigHash: true,
  status: true,
  errorCode: true,
  createdAt: true,
} satisfies Prisma.MessageSelect;

const conversationSummarySelect = {
  id: true,
  orgId: true,
  userId: true,
  title: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ConversationSelect;

export type MessageRecord = Prisma.MessageGetPayload<{
  select: typeof messageSelect;
}>;

export type MessageConversationRecord =
  Prisma.ConversationGetPayload<{
    select: typeof conversationSummarySelect;
  }>;

export type CreateUserMessageParams = {
  orgId: string;
  conversationId: string;
  content: string;
  newTitle?: string;
};

export type SaveAssistantResponseParams = {
  orgId: string;
  userId: string;
  conversationId: string;
  content: string;
  citations: Prisma.InputJsonValue;
  abstained: boolean;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  model: string | null;
  promptVersion: string | null;
  retrievalConfigHash: string | null;
};

export type SaveFailedAssistantParams = {
  orgId: string;
  conversationId: string;
  errorCode: string;
  latencyMs?: number;
};

export const messageRepository = {
  listForConversation(
    orgId: string,
    conversationId: string
  ) {
    return prisma.message.findMany({
      where: {
        orgId,
        conversationId,
      },
      select: messageSelect,
      orderBy: [
        { createdAt: "asc" },
        { id: "asc" },
      ],
    });
  },

  /**
   * Multi-turn rewrite ke liye last N completed messages, chronological
   * order me (purana -> naya). Failed assistant messages exclude hote hain.
   */
  async listRecentCompleted(
    orgId: string,
    conversationId: string,
    limit: number
  ): Promise<MessageRecord[]> {
    if (limit <= 0) {
      return [];
    }

    const rows = await prisma.message.findMany({
      where: {
        orgId,
        conversationId,
        status: "COMPLETED",
      },
      select: messageSelect,
      orderBy: [
        { createdAt: "desc" },
        { id: "desc" },
      ],
      take: limit,
    });

    return rows.reverse();
  },

  /**
   * User message ko save karta hai aur conversation ka updatedAt touch
   * karta hai. Pehle message par auto-title bhi isi transaction me set
   * hota hai.
   */
  createUserMessage(
    params: CreateUserMessageParams
  ): Promise<{
    message: MessageRecord;
    conversation: MessageConversationRecord;
  }> {
    return prisma.$transaction(async (tx) => {
      const message = await tx.message.create({
        data: {
          orgId: params.orgId,
          conversationId: params.conversationId,
          role: "USER",
          content: params.content,
          citations: [],
          abstained: false,
          status: "COMPLETED",
        },
        select: messageSelect,
      });

      const conversation = await tx.conversation.update({
        where: { id: params.conversationId },
        data: {
          updatedAt: new Date(),
          ...(params.newTitle !== undefined
            ? { title: params.newTitle }
            : {}),
        },
        select: conversationSummarySelect,
      });

      return { message, conversation };
    });
  },

  /**
   * Assistant message + usage record + conversation updatedAt ek saath.
   *
   * Citations JSON snapshot immutable hota hai: document baad me delete
   * ho jaye to bhi quote/page/title saved rehte hain.
   */
  saveAssistantResponse(
    params: SaveAssistantResponseParams
  ): Promise<{
    message: MessageRecord;
    conversation: MessageConversationRecord;
  }> {
    return prisma.$transaction(async (tx) => {
      const message = await tx.message.create({
        data: {
          orgId: params.orgId,
          conversationId: params.conversationId,
          role: "ASSISTANT",
          content: params.content,
          citations: params.citations,
          abstained: params.abstained,
          latencyMs: params.latencyMs,
          promptTokens: params.promptTokens,
          completionTokens: params.completionTokens,
          totalTokens: params.totalTokens,
          model: params.model,
          promptVersion: params.promptVersion,
          retrievalConfigHash: params.retrievalConfigHash,
          status: "COMPLETED",
        },
        select: messageSelect,
      });

      await tx.usageRecord.create({
        data: {
          orgId: params.orgId,
          userId: params.userId,
          conversationId: params.conversationId,
          messageId: message.id,
          model: params.model,
          promptTokens: params.promptTokens,
          completionTokens: params.completionTokens,
          totalTokens: params.totalTokens,
          latencyMs: params.latencyMs,
          abstained: params.abstained,
        },
      });

      const conversation = await tx.conversation.update({
        where: { id: params.conversationId },
        data: { updatedAt: new Date() },
        select: conversationSummarySelect,
      });

      return { message, conversation };
    });
  },

  /**
   * AI/stream failure par partial answer save nahi karte; ek FAILED
   * assistant placeholder save karte hain taaki client retry kar sake.
   */
  saveFailedAssistant(
    params: SaveFailedAssistantParams
  ): Promise<MessageRecord> {
    return prisma.$transaction(async (tx) => {
      const message = await tx.message.create({
        data: {
          orgId: params.orgId,
          conversationId: params.conversationId,
          role: "ASSISTANT",
          content: "",
          citations: [],
          abstained: false,
          latencyMs: params.latencyMs ?? null,
          status: "FAILED",
          errorCode: params.errorCode,
        },
        select: messageSelect,
      });

      await tx.conversation.update({
        where: { id: params.conversationId },
        data: { updatedAt: new Date() },
      });

      return message;
    });
  },
};
