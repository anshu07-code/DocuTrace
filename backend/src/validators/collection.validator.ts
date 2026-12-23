import { z } from "zod";

import { roleSchema } from "./invitation.validator";

export const collectionVisibilitySchema = z.enum([
  "ORG",
  "RESTRICTED",
]);

export const createCollectionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Collection name must be at least 2 characters")
    .max(100, "Collection name must be at most 100 characters"),
  description: z
    .string()
    .trim()
    .max(1000, "Description must be at most 1000 characters")
    .optional(),
  visibility: collectionVisibilitySchema.default("ORG"),
});

export const updateCollectionSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Collection name must be at least 2 characters")
      .max(100, "Collection name must be at most 100 characters")
      .optional(),
    description: z
      .string()
      .trim()
      .max(1000, "Description must be at most 1000 characters")
      .nullable()
      .optional(),
    visibility: collectionVisibilitySchema.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.description !== undefined ||
      data.visibility !== undefined,
    {
      message: "At least one field is required",
    }
  );

export const addCollectionMemberSchema = z.discriminatedUnion(
  "subjectType",
  [
    z.object({
      subjectType: z.literal("USER"),
      subjectId: z.string().uuid("Valid user id required"),
    }),
    z.object({
      subjectType: z.literal("ROLE"),
      subjectId: roleSchema,
    }),
  ]
);

export type CreateCollectionInput = z.infer<
  typeof createCollectionSchema
>;

export type UpdateCollectionInput = z.infer<
  typeof updateCollectionSchema
>;

export type AddCollectionMemberInput = z.infer<
  typeof addCollectionMemberSchema
>;