import type { Prisma } from "@prisma/client";

import { prisma } from "../db";

/**
 * Safe user select.
 *
 * passwordHash kabhi include nahi hota.
 * Isliye ye object controller/client tak ja sakta hai.
 */
const safeUserSelect = {
  id: true,
  email: true,
  displayName: true,
  avatarUrl: true,
  emailVerifiedAt: true,
  isPlatformAdmin: true,
  isActive: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

/**
 * Auth user select.
 *
 * Login ke waqt passwordHash chahiye hota hai.
 * Isliye ye select sirf auth service use karega.
 */
const authUserSelect = {
  ...safeUserSelect,
  passwordHash: true,
} satisfies Prisma.UserSelect;

export type SafeUser = Prisma.UserGetPayload<{
  select: typeof safeUserSelect;
}>;

export type AuthUser = Prisma.UserGetPayload<{
  select: typeof authUserSelect;
}>;

type CreateUserData = {
  email: string;
  passwordHash: string;
  displayName: string;
};

export const userRepository = {
  /**
   * Safe user by email.
   *
   * Duplicate check, forgot password, resend verification
   * jaise cases me use hoga.
   */
  findByEmail(email: string) {
    return prisma.user.findUnique({
      where: { email },
      select: safeUserSelect,
    });
  },

  /**
   * Auth user by email.
   *
   * Sirf login ke liye, kyunki isme passwordHash hota hai.
   */
  findByEmailForAuth(email: string) {
    return prisma.user.findUnique({
      where: { email },
      select: authUserSelect,
    });
  },

  /**
   * Safe user by id.
   *
   * /me, auth middleware, admin checks ke liye.
   */
  findById(userId: string) {
    return prisma.user.findUnique({
      where: { id: userId },
      select: safeUserSelect,
    });
  },

  /**
   * Naya user create karta hai.
   *
   * passwordHash service se aayega.
   * isPlatformAdmin ya isActive client se nahi aayega.
   */
  create(data: CreateUserData) {
    return prisma.user.create({
      data,
      select: safeUserSelect,
    });
  },

  /**
   * Email verified mark karta hai.
   *
   * updateMany isliye use kiya hai taaki dobara click karne par
   * error na aaye. Agar already verified hai, count 0 aayega.
   */
  markEmailVerified(userId: string) {
    return prisma.user.updateMany({
      where: {
        id: userId,
        emailVerifiedAt: null,
      },
      data: {
        emailVerifiedAt: new Date(),
      },
    });
  },

  /**
   * Password hash update karta hai.
   *
   * Service pehle naya password hash banayega,
   * phir ye method call karega.
   */
  updatePassword(
    userId: string,
    passwordHash: string
  ) {
    return prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
      select: safeUserSelect,
    });
  },

  updateProfile(
    userId: string,
    data: {
      displayName?: string;
      avatarUrl?: string | null;
    }
  ) {
    return prisma.user.update({
      where: { id: userId },
      data,
      select: safeUserSelect,
    });
  },
};