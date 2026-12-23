import { z } from "zod";

import { roleSchema } from "./invitation.validator";

export const createOrganizationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Organization name must be at least 2 characters")
    .max(100, "Organization name must be at most 100 characters"),
});

/**
 * PATCH /organizations/:orgId
 *
 * Slug immutable hai, isliye yahan accept nahi karte.
 */
export const updateOrganizationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Organization name must be at least 2 characters")
      .max(100, "Organization name must be at most 100 characters")
      .optional(),
    retentionDays: z
      .number()
      .int("Retention days must be a whole number")
      .min(1, "Retention days must be at least 1")
      .max(3650, "Retention days must be at most 3650")
      .optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.retentionDays !== undefined,
    {
      message: "At least one field is required",
    }
  );

export const updateMemberRoleSchema = z.object({
  role: roleSchema,
});

export type CreateOrganizationInput = z.infer<
  typeof createOrganizationSchema
>;

export type UpdateOrganizationInput = z.infer<
  typeof updateOrganizationSchema
>;

export type UpdateMemberRoleInput = z.infer<
  typeof updateMemberRoleSchema
>;
