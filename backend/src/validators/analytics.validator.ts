import { z } from "zod";

const orgIdSchema = z.string().uuid();

const daysSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(90)
  .default(30);

export const analyticsBaseQuerySchema = z.object({
  orgId: orgIdSchema,
});

export const analyticsWindowQuerySchema = z.object({
  orgId: orgIdSchema,
  days: daysSchema,
});

export const analyticsUnansweredQuerySchema = z.object({
  orgId: orgIdSchema,
  days: daysSchema,
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .default(10),
});

export type AnalyticsBaseQueryInput = z.infer<
  typeof analyticsBaseQuerySchema
>;

export type AnalyticsWindowQueryInput = z.infer<
  typeof analyticsWindowQuerySchema
>;

export type AnalyticsUnansweredQueryInput = z.infer<
  typeof analyticsUnansweredQuerySchema
>;
