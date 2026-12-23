import { z } from "zod";

export const chatSchema = z.object({
  orgId: z
    .string()
    .uuid("Valid organization id required"),

  conversationId: z
    .string()
    .uuid("Valid conversation id required")
    .optional(),

  question: z
    .string()
    .trim()
    .min(1, "Question is required")
    .max(2000, "Question is too long"),

  topK: z
    .number()
    .int("topK must be a whole number")
    .min(1, "topK must be at least 1")
    .max(20, "topK must be at most 20")
    .default(4),
});

export const chatStreamQuerySchema = z.object({
  stream: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
});

export type ChatInput = z.infer<typeof chatSchema>;
export type ChatStreamQueryInput = z.infer<
  typeof chatStreamQuerySchema
>;
