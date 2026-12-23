import { z } from "zod";

export const listAuditLogsQuerySchema = z.object({
  orgId: z.string().uuid(),
  action: z.string().trim().min(1).max(100).optional(),
  actorUserId: z.string().uuid().optional(),
  targetType: z.string().trim().min(1).max(50).optional(),
  targetId: z.string().trim().min(1).max(100).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(50),
  offset: z.coerce
    .number()
    .int()
    .min(0)
    .max(100_000)
    .default(0),
});

export type ListAuditLogsQueryInput = z.infer<
  typeof listAuditLogsQuerySchema
>;
