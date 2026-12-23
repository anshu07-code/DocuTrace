import { z } from "zod";

const orgIdSchema = z
  .string()
  .uuid("Valid organization id required");

const titleSchema = z
  .string()
  .trim()
  .min(1, "Conversation title is required")
  .max(120, "Conversation title must be at most 120 characters");

export const createConversationSchema = z.object({
  orgId: orgIdSchema,
  title: titleSchema.optional(),
});

export const updateConversationSchema = z.object({
  orgId: orgIdSchema,
  title: titleSchema,
});

export const listConversationsQuerySchema = z.object({
  orgId: orgIdSchema,
  search: z
    .string()
    .trim()
    .max(100, "Search query must be at most 100 characters")
    .optional(),
  limit: z.coerce
    .number()
    .int("limit must be a whole number")
    .min(1, "limit must be at least 1")
    .max(100, "limit must be at most 100")
    .default(20),
  offset: z.coerce
    .number()
    .int("offset must be a whole number")
    .min(0, "offset must be at least 0")
    .default(0),
});

export const conversationOrgQuerySchema = z.object({
  orgId: orgIdSchema,
});

export type CreateConversationInput = z.infer<
  typeof createConversationSchema
>;

export type UpdateConversationInput = z.infer<
  typeof updateConversationSchema
>;

export type ListConversationsQueryInput = z.infer<
  typeof listConversationsQuerySchema
>;

export type ConversationOrgQueryInput = z.infer<
  typeof conversationOrgQuerySchema
>;
