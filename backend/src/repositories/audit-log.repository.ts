import type { Prisma } from "@prisma/client";

import { prisma } from "../db";

const auditLogSelect = {
  id: true,
  orgId: true,
  actorUserId: true,
  action: true,
  targetType: true,
  targetId: true,
  requestId: true,
  ip: true,
  userAgent: true,
  metadata: true,
  createdAt: true,
} satisfies Prisma.AuditLogSelect;

export type AuditLogRecord =
  Prisma.AuditLogGetPayload<{
    select: typeof auditLogSelect;
  }>;

export type CreateAuditLogData = {
  orgId?: string | null;
  actorUserId?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  requestId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Prisma.InputJsonValue;
};

const auditLogViewSelect = {
  ...auditLogSelect,
  actor: {
    select: {
      id: true,
      email: true,
      displayName: true,
    },
  },
} satisfies Prisma.AuditLogSelect;

export type AuditLogViewRecord =
  Prisma.AuditLogGetPayload<{
    select: typeof auditLogViewSelect;
  }>;

export type ListAuditLogsFilters = {
  orgId: string;
  action?: string;
  actorUserId?: string;
  targetType?: string;
  targetId?: string;
  from?: Date;
  to?: Date;
  limit: number;
  offset: number;
};

export const auditLogRepository = {
  create(data: CreateAuditLogData) {
    return prisma.auditLog.create({
      data: {
        orgId: data.orgId ?? null,
        actorUserId: data.actorUserId ?? null,
        action: data.action,
        targetType: data.targetType ?? null,
        targetId: data.targetId ?? null,
        requestId: data.requestId ?? null,
        ip: data.ip ?? null,
        userAgent: data.userAgent ?? null,
        metadata: data.metadata ?? {},
      },
      select: auditLogSelect,
    });
  },

  async listForOrg(
    filters: ListAuditLogsFilters
  ): Promise<{
    logs: AuditLogViewRecord[];
    total: number;
  }> {
    const where: Prisma.AuditLogWhereInput = {
      orgId: filters.orgId,
      ...(filters.action
        ? { action: filters.action }
        : {}),
      ...(filters.actorUserId
        ? { actorUserId: filters.actorUserId }
        : {}),
      ...(filters.targetType
        ? { targetType: filters.targetType }
        : {}),
      ...(filters.targetId
        ? { targetId: filters.targetId }
        : {}),
      ...(filters.from || filters.to
        ? {
            createdAt: {
              ...(filters.from
                ? { gte: filters.from }
                : {}),
              ...(filters.to ? { lte: filters.to } : {}),
            },
          }
        : {}),
    };

    const [logs, total] = await prisma.$transaction([
      prisma.auditLog.findMany({
        where,
        select: auditLogViewSelect,
        orderBy: [
          { createdAt: "desc" },
          { id: "desc" },
        ],
        take: filters.limit,
        skip: filters.offset,
      }),
      prisma.auditLog.count({ where }),
    ]);

    return { logs, total };
  },
};
