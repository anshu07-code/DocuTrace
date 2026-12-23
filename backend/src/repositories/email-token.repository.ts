import type {
  EmailTokenPurpose,
  Prisma,
} from "@prisma/client";

import { prisma } from "../db";

/**
 * DB se kaunse fields wapas laane hain.
 *
 * tokenHash intentionally nahi hai.
 */
const tokenSelect = {
  id: true,
  userId: true,
  purpose: true,
  expiresAt: true,
  usedAt: true,
  createdAt: true,
} satisfies Prisma.EmailTokenSelect;

/**
 * Naya token create karne ke liye input.
 */
export type CreateEmailTokenData = {
  userId: string;
  purpose: EmailTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
};

export const emailTokenRepository = {
  /**
   * Naya email token create karta hai.
   */
  create(data: CreateEmailTokenData) {
    return prisma.emailToken.create({
      data: {
        userId: data.userId,
        purpose: data.purpose,
        tokenHash: data.tokenHash,
        expiresAt: data.expiresAt,
      },
      select: tokenSelect,
    });
  },

  /**
   * Token hash se token dhoondhta hai.
   */
  findByTokenHash(tokenHash: string) {
    return prisma.emailToken.findUnique({
      where: { tokenHash },
      select: tokenSelect,
    });
  },

  /**
   * Token ko single-use banata hai.
   *
   * Sirf tab update hoga jab:
   * - token unused ho
   * - token expired na ho
   *
   * Return count:
   * - 1 = token consume hua
   * - 0 = already used / expired / not found
   */
  consume(tokenId: string) {
    const now = new Date();

    return prisma.emailToken.updateMany({
      where: {
        id: tokenId,
        usedAt: null,
        expiresAt: {
          gt: now,
        },
      },
      data: {
        usedAt: now,
      },
    });
  },

  /**
   * User ke purane unused tokens invalidate karta hai.
   *
   * Naya verification/reset link bhejne se pehle call karo.
   */
  invalidateForUser(
    userId: string,
    purpose: EmailTokenPurpose
  ) {
    return prisma.emailToken.updateMany({
      where: {
        userId,
        purpose,
        usedAt: null,
      },
      data: {
        usedAt: new Date(),
      },
    });
  },

  /**
   * Expired tokens delete karta hai.
   */
  deleteExpired(now = new Date()) {
    return prisma.emailToken.deleteMany({
      where: {
        expiresAt: {
          lt: now,
        },
      },
    });
  },
};