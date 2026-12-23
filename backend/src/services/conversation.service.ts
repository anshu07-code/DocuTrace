import type { Prisma, Role } from "@prisma/client";

import {
  conversationRepository,
} from "../repositories/conversation.repository";
import { documentRepository } from "../repositories/document.repository";
import {
  messageRepository,
  type MessageRecord,
} from "../repositories/message.repository";
import { AppError } from "../utils/errors";
import type {
  ListConversationsQueryInput,
} from "../validators/conversation.validator";

export type ConversationActor = {
  orgId: string;
  userId: string;
  role: Role;
};

export type CitationSnapshot = {
  documentId: string;
  documentVersionId: string | null;
  documentTitle: string | null;
  chunkId: string;
  pageStart: number;
  pageEnd: number;
  quote: string;
  headingPath: string[];
};

export type CitationReadView = CitationSnapshot & {
  sourceRemoved: boolean;
};

export type MessageReadView = Omit<MessageRecord, "citations"> & {
  citations: CitationReadView[];
};

export function parseStoredCitations(
  value: Prisma.JsonValue
): CitationSnapshot[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const snapshots: CitationSnapshot[] = [];

  for (const item of value) {
    if (
      typeof item !== "object" ||
      item === null ||
      Array.isArray(item)
    ) {
      continue;
    }

    const obj = item as Record<string, unknown>;

    if (
      typeof obj.documentId !== "string" ||
      typeof obj.chunkId !== "string" ||
      typeof obj.quote !== "string" ||
      typeof obj.pageStart !== "number" ||
      typeof obj.pageEnd !== "number"
    ) {
      continue;
    }

    snapshots.push({
      documentId: obj.documentId,
      documentVersionId:
        typeof obj.documentVersionId === "string"
          ? obj.documentVersionId
          : null,
      documentTitle:
        typeof obj.documentTitle === "string"
          ? obj.documentTitle
          : null,
      chunkId: obj.chunkId,
      pageStart: obj.pageStart,
      pageEnd: obj.pageEnd,
      quote: obj.quote,
      headingPath: Array.isArray(obj.headingPath)
        ? obj.headingPath.filter(
            (entry): entry is string =>
              typeof entry === "string"
          )
        : [],
    });
  }

  return snapshots;
}

/**
 * Read path par citations ke saath live `sourceRemoved` flag add karta hai.
 *
 * Stored JSON snapshot immutable rehta hai; document delete hone par
 * hum snapshot ko badalte nahi, bas UI ke liye flag compute karte hain.
 */
async function decorateMessagesForRead(
  orgId: string,
  messages: MessageRecord[]
): Promise<MessageReadView[]> {
  const parsedByMessage = messages.map((message) => ({
    message,
    citations: parseStoredCitations(message.citations),
  }));

  const documentIds = Array.from(
    new Set(
      parsedByMessage.flatMap(({ citations }) =>
        citations.map((citation) => citation.documentId)
      )
    )
  );

  const sources = await documentRepository.findCitationSources(
    orgId,
    documentIds
  );
  const sourceById = new Map(
    sources.map((source) => [source.id, source])
  );

  return parsedByMessage.map(({ message, citations }) => ({
    ...message,
    citations: citations.map((citation) => {
      const source = sourceById.get(citation.documentId);
      return {
        ...citation,
        sourceRemoved:
          !source || source.deletedAt !== null,
      };
    }),
  }));
}

async function create(
  actor: ConversationActor,
  input: { title?: string }
) {
  return conversationRepository.create(
    actor.orgId,
    actor.userId,
    input.title?.trim() || "New conversation"
  );
}

async function list(
  actor: ConversationActor,
  query: ListConversationsQueryInput
) {
  const result = await conversationRepository.listForUser({
    orgId: actor.orgId,
    userId: actor.userId,
    search: query.search?.trim() || undefined,
    limit: query.limit,
    offset: query.offset,
  });

  return {
    conversations: result.conversations,
    total: result.total,
    limit: query.limit,
    offset: query.offset,
  };
}

async function get(
  actor: ConversationActor,
  conversationId: string
) {
  const conversation =
    await conversationRepository.findForUser(
      actor.orgId,
      actor.userId,
      conversationId
    );

  if (!conversation) {
    throw new AppError(
      404,
      "CONVERSATION_NOT_FOUND",
      "Conversation not found"
    );
  }

  const messages =
    await messageRepository.listForConversation(
      actor.orgId,
      conversation.id
    );

  return {
    conversation,
    messages: await decorateMessagesForRead(
      actor.orgId,
      messages
    ),
  };
}

async function rename(
  actor: ConversationActor,
  conversationId: string,
  title: string
) {
  const conversation =
    await conversationRepository.updateTitle(
      actor.orgId,
      actor.userId,
      conversationId,
      title
    );

  if (!conversation) {
    throw new AppError(
      404,
      "CONVERSATION_NOT_FOUND",
      "Conversation not found"
    );
  }

  return conversation;
}

async function remove(
  actor: ConversationActor,
  conversationId: string
): Promise<void> {
  const deleted =
    await conversationRepository.deleteForUser(
      actor.orgId,
      actor.userId,
      conversationId
    );

  if (!deleted) {
    throw new AppError(
      404,
      "CONVERSATION_NOT_FOUND",
      "Conversation not found"
    );
  }
}

export const conversationService = {
  create,
  list,
  get,
  rename,
  remove,
};
