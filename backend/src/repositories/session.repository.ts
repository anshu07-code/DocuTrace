import { randomUUID } from "node:crypto";

import type { Prisma } from "@prisma/client";

import { prisma } from "../db";

/**
 * DB se kaunse fields wapas laane hain.
 * tokenHash intentionally nahi hai.
 */
const sessionSelect = {
  id: true,
  userId: true,
  orgId: true,
  familyId: true,
  expiresAt: true,
  revokedAt: true,
  replacedBySessionId: true,
  ip: true,
  userAgent: true,
  createdAt: true,
} satisfies Prisma.RefreshSessionSelect;

/**
 * Naya refresh session create karne ke liye
 * kya input chahiye.
 */
export type CreateRefreshSessionData = {
  userId: string;
  orgId: string | null;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  ip?: string | null;
  userAgent?: string | null;
};

export const refreshSessionRepository = {
    
  create(data: CreateRefreshSessionData) {
    return prisma.refreshSession.create({
      data: {
        userId: data.userId,
        orgId: data.orgId,
        familyId: data.familyId,
        tokenHash: data.tokenHash,
        expiresAt: data.expiresAt,
        ip: data.ip ?? null,
        userAgent: data.userAgent ?? null,
      },
      select: sessionSelect,
    });
  },

  findByTokenHash(tokenHash: string) {
    return prisma.refreshSession.findUnique({
      where: { tokenHash },
      select: sessionSelect,
    });
  },

  revoke(sessionId: string) {
    return prisma.refreshSession.updateMany({
      where: {
        id: sessionId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  },

  revokeFamily(familyId: string) {
    return prisma.refreshSession.updateMany({
      where: {
        familyId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  },

  revokeAllForUser(userId: string) {
    return prisma.refreshSession.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  },

  rotate(params: {
    oldSessionId: string;
    newSession: CreateRefreshSessionData;
  }) {
    return prisma.$transaction(async (tx) => {
      const now = new Date();
      const newSessionId = randomUUID();

      const revoked = await tx.refreshSession.updateMany({
        where: {
          id: params.oldSessionId,
          revokedAt: null,
          expiresAt: {
            gt: now,
          },
        },
        data: {
          revokedAt: now,
          replacedBySessionId: newSessionId,
        },
      });

      if (revoked.count !== 1) {
        return null;
      }

      return tx.refreshSession.create({
        data: {
          id: newSessionId,
          userId: params.newSession.userId,
          orgId: params.newSession.orgId,
          familyId: params.newSession.familyId,
          tokenHash: params.newSession.tokenHash,
          expiresAt: params.newSession.expiresAt,
          ip: params.newSession.ip ?? null,
          userAgent: params.newSession.userAgent ?? null,
        },
        select: sessionSelect,
      });
    });
  },

  deleteExpired(now = new Date()) {
    return prisma.refreshSession.deleteMany({
      where: {
        expiresAt: {
          lt: now,
        },
      },
    });
  },
};