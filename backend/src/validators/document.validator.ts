import { z } from "zod";

import { roleSchema } from "./invitation.validator";

const emptyStringToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === ""
    ? undefined
    : value;

const emptyStringToNull = (value: unknown) =>
  typeof value === "string" && value.trim() === ""
    ? null
    : value;

export const uploadDocumentSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Title must be at least 2 characters")
    .max(200, "Title must be at most 200 characters"),

  description: z.preprocess(
    emptyStringToUndefined,
    z
      .string()
      .trim()
      .max(2000, "Description must be at most 2000 characters")
      .optional()
  ),

  language: z
    .string()
    .trim()
    .min(2, "Language must be at least 2 characters")
    .max(20, "Language must be at most 20 characters")
    .default("en"),

  collectionId: z
    .string()
    .uuid("Valid collection id required"),

  sourceUrl: z.preprocess(
    emptyStringToUndefined,
    z
      .string()
      .trim()
      .url("Source URL must be a valid URL")
      .max(2048)
      .optional()
  ),
});

export const updateDocumentSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, "Title must be at least 2 characters")
      .max(200, "Title must be at most 200 characters")
      .optional(),

    description: z.preprocess(
      emptyStringToNull,
      z
        .string()
        .trim()
        .max(2000)
        .nullable()
        .optional()
    ),

    language: z
      .string()
      .trim()
      .min(2)
      .max(20)
      .optional(),

    collectionId: z
      .string()
      .uuid("Valid collection id required")
      .optional(),

    sourceUrl: z.preprocess(
      emptyStringToNull,
      z
        .string()
        .trim()
        .url("Source URL must be a valid URL")
        .max(2048)
        .nullable()
        .optional()
    ),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.language !== undefined ||
      data.collectionId !== undefined ||
      data.sourceUrl !== undefined,
    {
      message: "At least one field is required",
    }
  );

export const listDocumentsQuerySchema = z.object({
  collectionId: z
    .string()
    .uuid("Valid collection id required")
    .optional(),

  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(20),

  offset: z.coerce
    .number()
    .int()
    .min(0)
    .default(0),
});

export const statusQuerySchema = z.object({
  versionId: z
    .string()
    .uuid("Valid version id required")
    .optional(),
});

export const documentChunksQuerySchema = z.object({
  versionId: z
    .string()
    .uuid("Valid version id required")
    .optional(),

  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(20),

  offset: z.coerce
    .number()
    .int()
    .min(0)
    .default(0),
});

const documentPermissionGrantSchema =
  z.discriminatedUnion("subjectType", [
    z.object({
      subjectType: z.literal("USER"),
      subjectId: z
        .string()
        .uuid("Valid user id required"),
      effect: z
        .enum(["ALLOW", "DENY"])
        .default("ALLOW"),
    }),
    z.object({
      subjectType: z.literal("ROLE"),
      subjectId: roleSchema,
      effect: z
        .enum(["ALLOW", "DENY"])
        .default("ALLOW"),
    }),
  ]);

export const replaceDocumentPermissionsSchema =
  z.object({
    permissions: z
      .array(documentPermissionGrantSchema)
      .max(200, "Too many permission entries")
      .refine(
        (entries) =>
          new Set(
            entries.map(
              (entry) =>
                `${entry.subjectType}:${entry.subjectId}`
            )
          ).size === entries.length,
        {
          message:
            "Duplicate permission subject is not allowed",
        }
      ),
  });

export type StatusQueryInput = z.infer<
  typeof statusQuerySchema
>;

export type DocumentChunksQueryInput = z.infer<
  typeof documentChunksQuerySchema
>;

export type ReplaceDocumentPermissionsInput =
  z.infer<typeof replaceDocumentPermissionsSchema>;

export type UploadDocumentInput = z.infer<
  typeof uploadDocumentSchema
>;

export type UpdateDocumentInput = z.infer<
  typeof updateDocumentSchema
>;

export type ListDocumentsQueryInput = z.infer<
  typeof listDocumentsQuerySchema
>;