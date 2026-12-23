import { z } from "zod";

const dateValueSchema = z
  .string()
  .trim()
  .min(1, "Date is required")
  .refine(
    (value) => !Number.isNaN(Date.parse(value)),
    "Invalid date value"
  );

export const searchSchema = z
  .object({
    orgId: z
      .string()
      .uuid("Valid organization id required"),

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
      .default(5),

    collectionId: z
      .string()
      .uuid("Valid collection id required")
      .optional(),

    documentIds: z
      .array(z.string().uuid("Valid document id required"))
      .min(1, "At least one document id is required")
      .max(100, "Too many document ids")
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "Duplicate document ids are not allowed"
      )
      .optional(),

    language: z
      .string()
      .trim()
      .min(2, "Language is too short")
      .max(20, "Language is too long")
      .optional(),

    dateFrom: dateValueSchema.optional(),
    dateTo: dateValueSchema.optional(),
  })
  .refine(
    (data) =>
      !data.dateFrom ||
      !data.dateTo ||
      new Date(data.dateFrom).getTime() <=
        new Date(data.dateTo).getTime(),
    {
      message: "dateFrom must be before or equal to dateTo",
      path: ["dateTo"],
    }
  );

export type SearchInput = z.infer<typeof searchSchema>;
