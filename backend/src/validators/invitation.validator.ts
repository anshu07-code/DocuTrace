import { z } from "zod";

import { emailSchema, tokenSchema } from "./auth.validator";

export const roleSchema = z.enum([
  "ORG_ADMIN",
  "MANAGER",
  "EMPLOYEE",
]);

export const createInvitationSchema = z.object({
  email: emailSchema,
  role: roleSchema,
});

export const acceptInvitationSchema = z.object({
  token: tokenSchema,
});

export type CreateInvitationInput = z.infer<
  typeof createInvitationSchema
>;

export type AcceptInvitationInput = z.infer<
  typeof acceptInvitationSchema
>;