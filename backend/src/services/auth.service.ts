import { randomUUID } from "node:crypto";

import {
  Prisma,
  type EmailTokenPurpose,
} from "@prisma/client";

import { config } from "../config";
import {
  afterCommit,
  withTransaction,
} from "../db";
import { emailTokenRepository } from "../repositories/email-token.repository";
import { refreshSessionRepository } from "../repositories/session.repository";
import {
  userRepository,
  type AuthUser,
  type SafeUser,
} from "../repositories/user.repository";
import { AppError } from "../utils/errors";
import { logger } from "../utils/logger";
import {
  hashPassword,
  passwordNeedsRehash,
  verifyPassword,
} from "../utils/password";
import {
  expiresAtFromNow,
  generateOpaqueToken,
  hashToken,
  signAccessToken,
} from "../utils/tokens";
import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResendVerificationInput,
  ResetPasswordInput,
  UpdateProfileInput,
  VerifyEmailInput,
} from "../validators/auth.validator";
import {
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "./email.service";
import {
  AUDIT_ACTIONS,
  auditService,
} from "./audit.service";

const DAY_IN_SECONDS = 24 * 60 * 60;

const REGISTER_MESSAGE =
  "If this email can be registered, we have sent a verification link.";

const RESEND_VERIFICATION_MESSAGE =
  "If the account exists and is unverified, a verification email has been sent.";

const FORGOT_PASSWORD_MESSAGE =
  "If an account exists for this email, a password reset link has been sent.";

export type AuthResult = {
  user: SafeUser;
  accessToken: string;
  refreshToken: string;
};

export type SessionContext = {
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
};

function invalidCredentials(): AppError {
  return new AppError(
    401,
    "INVALID_CREDENTIALS",
    "Invalid email or password"
  );
}

function invalidRefreshToken(): AppError {
  return new AppError(
    401,
    "INVALID_REFRESH_TOKEN",
    "Invalid or expired refresh token"
  );
}

function invalidEmailToken(): AppError {
  return new AppError(
    400,
    "INVALID_OR_EXPIRED_TOKEN",
    "Invalid or expired token"
  );
}

/**
 * AuthUser me passwordHash hota hai.
 * Usko hata kar safe user return karte hain.
 */
function toSafeUser(user: AuthUser): SafeUser {
  const { passwordHash: _passwordHash, ...safeUser } = user;
  return safeUser;
}

/**
 * Unknown email par bhi password verify jaisa time lena chahiye,
 * warna attacker pata laga sakta hai ki email exist karta hai ya nahi.
 */
let dummyPasswordHash: Promise<string> | null = null;

function getDummyPasswordHash(): Promise<string> {
  if (!dummyPasswordHash) {
    dummyPasswordHash = hashPassword(
      "dummy-password-for-timing-only"
    );
  }
  return dummyPasswordHash;
}

async function createSession(
  userId: string,
  context: SessionContext
): Promise<{ accessToken: string; refreshToken: string }> {
  const refreshToken = generateOpaqueToken();
  const tokenHash = hashToken(refreshToken);
  const familyId = randomUUID();

  const expiresAt = expiresAtFromNow(
    config.refreshTokenTtlDays * DAY_IN_SECONDS
  );

  await refreshSessionRepository.create({
    userId,
    orgId: null,
    familyId,
    tokenHash,
    expiresAt,
    ip: context.ip ?? null,
    userAgent: context.userAgent ?? null,
  });

  const accessToken = signAccessToken({
    sub: userId,
    orgId: null,
    role: null,
  });

  return { accessToken, refreshToken };
}

async function issueEmailToken(
  userId: string,
  purpose: EmailTokenPurpose,
  ttlSeconds: number
): Promise<string> {
  await emailTokenRepository.invalidateForUser(
    userId,
    purpose
  );

  const rawToken = generateOpaqueToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = expiresAtFromNow(ttlSeconds);

  await emailTokenRepository.create({
    userId,
    purpose,
    tokenHash,
    expiresAt,
  });

  return rawToken;
}

async function consumeEmailToken(
  rawToken: string,
  purpose: EmailTokenPurpose
): Promise<{ userId: string; tokenId: string }> {
  const tokenHash = hashToken(rawToken);
  const token =
    await emailTokenRepository.findByTokenHash(tokenHash);

  if (
    !token ||
    token.purpose !== purpose ||
    token.usedAt !== null ||
    token.expiresAt.getTime() <= Date.now()
  ) {
    throw invalidEmailToken();
  }

  const consumed = await emailTokenRepository.consume(
    token.id
  );

  if (consumed.count !== 1) {
    throw invalidEmailToken();
  }

  return {
    userId: token.userId,
    tokenId: token.id,
  };
}

async function createUserSafely(input: {
  email: string;
  passwordHash: string;
  displayName: string;
}): Promise<SafeUser | null> {
  try {
    return await userRepository.create(input);
  } catch (error) {
    // P2002 = unique constraint failed
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return null;
    }

    throw error;
  }
}

async function register(
  input: RegisterInput
): Promise<{ message: string; createdUserId: string | null }> {
  const existing = await userRepository.findByEmail(
    input.email
  );

  if (existing) {
    return {
      message: REGISTER_MESSAGE,
      createdUserId: null,
    };
  }

  const passwordHash = await hashPassword(input.password);

  const user = await createUserSafely({
    email: input.email,
    passwordHash,
    displayName: input.displayName,
  });

  if (!user) {
    return {
      message: REGISTER_MESSAGE,
      createdUserId: null,
    };
  }

  try {
    const rawToken = await issueEmailToken(
      user.id,
      "EMAIL_VERIFICATION",
      config.emailVerificationTtlHours * 3600
    );

    // Email external side effect hai; DB transaction commit hone ke baad
    // hi bhejna hai taaki rollback par dead link na jaye.
    await afterCommit(async () => {
      try {
        await sendVerificationEmail({
          to: user.email,
          displayName: user.displayName,
          token: rawToken,
        });
      } catch (error) {
        logger.error(
          { err: error, userId: user.id },
          "failed to send verification email"
        );
      }
    });
  } catch (error) {
    logger.error(
      { err: error, userId: user.id },
      "failed to issue verification email token"
    );
  }

  return {
    message: REGISTER_MESSAGE,
    createdUserId: user.id,
  };
}

async function login(
  input: LoginInput,
  context: SessionContext
): Promise<AuthResult> {
  const user = await userRepository.findByEmailForAuth(
    input.email
  );

  if (!user) {
    await verifyPassword(
      await getDummyPasswordHash(),
      input.password
    );
    throw invalidCredentials();
  }

  const passwordValid = await verifyPassword(
    user.passwordHash,
    input.password
  );

  if (!passwordValid || !user.isActive) {
    throw invalidCredentials();
  }

  if (
    config.requireEmailVerification &&
    !user.emailVerifiedAt
  ) {
    throw new AppError(
      403,
      "EMAIL_NOT_VERIFIED",
      "Please verify your email first"
    );
  }

  if (passwordNeedsRehash(user.passwordHash)) {
    const newHash = await hashPassword(input.password);

    await userRepository.updatePassword(
      user.id,
      newHash
    );
  }

  const tokens = await createSession(user.id, context);

  return {
    user: toSafeUser(user),
    ...tokens,
  };
}

async function refresh(
  refreshToken: string,
  context: SessionContext
): Promise<AuthResult> {
  if (!refreshToken) {
    throw invalidRefreshToken();
  }

  const tokenHash = hashToken(refreshToken);
  const session =
    await refreshSessionRepository.findByTokenHash(
      tokenHash
    );

  if (!session) {
    throw invalidRefreshToken();
  }

  // Purana revoked token dobara use hua = reuse attack.
  if (session.revokedAt !== null) {
    await withTransaction(async () => {
      await refreshSessionRepository.revokeFamily(
        session.familyId
      );

      logger.warn(
        {
          userId: session.userId,
          familyId: session.familyId,
        },
        "refresh token reuse detected"
      );

      await auditService.log({
        orgId: session.orgId,
        actorUserId: session.userId,
        action: AUDIT_ACTIONS.REFRESH_REUSE_DETECTED,
        targetType: "refresh_session",
        targetId: session.id,
        requestId: context.requestId ?? null,
        ip: context.ip ?? null,
        userAgent: context.userAgent ?? null,
        metadata: {
          familyId: session.familyId,
        },
      });
    });

    // Transaction commit hone ke baad hi 401 throw karte hain, taaki
    // revoke + audit dono persist rahein.
    throw invalidRefreshToken();
  }

  if (session.expiresAt.getTime() <= Date.now()) {
    throw invalidRefreshToken();
  }

  const user = await userRepository.findById(
    session.userId
  );

  if (!user || !user.isActive) {
    await withTransaction(async () => {
      await refreshSessionRepository.revokeFamily(
        session.familyId
      );
    });
    throw invalidRefreshToken();
  }

  const newRefreshToken = generateOpaqueToken();

  return withTransaction(async () => {
    const newSession =
      await refreshSessionRepository.rotate({
        oldSessionId: session.id,
        newSession: {
          userId: user.id,
          // Abhi login org ke bina hota hai.
          // Org select feature aane par yahan session.orgId use karenge.
          orgId: null,
          familyId: session.familyId,
          tokenHash: hashToken(newRefreshToken),
          expiresAt: expiresAtFromNow(
            config.refreshTokenTtlDays * DAY_IN_SECONDS
          ),
          ip: context.ip ?? null,
          userAgent: context.userAgent ?? null,
        },
      });

    if (!newSession) {
      throw invalidRefreshToken();
    }

    const accessToken = signAccessToken({
      sub: user.id,
      orgId: null,
      role: null,
    });

    // Rotation + audit ek hi transaction me: audit fail par purana
    // session revoke + naya session create dono rollback.
    await auditService.log({
      orgId: session.orgId,
      actorUserId: user.id,
      action: AUDIT_ACTIONS.REFRESH_SUCCEEDED,
      targetType: "user",
      targetId: user.id,
      requestId: context.requestId ?? null,
      ip: context.ip ?? null,
      userAgent: context.userAgent ?? null,
    });

    return {
      user,
      accessToken,
      refreshToken: newRefreshToken,
    };
  });
}

async function logout(
  refreshToken: string | undefined
): Promise<{ userId: string | null }> {
  if (!refreshToken) {
    return { userId: null };
  }

  const tokenHash = hashToken(refreshToken);
  const session =
    await refreshSessionRepository.findByTokenHash(
      tokenHash
    );

  if (!session) {
    return { userId: null };
  }

  if (session.revokedAt === null) {
    await refreshSessionRepository.revoke(session.id);
  }

  return { userId: session.userId };
}

async function verifyEmail(
  input: VerifyEmailInput
): Promise<{ message: string; userId: string }> {
  const { userId } = await consumeEmailToken(
    input.token,
    "EMAIL_VERIFICATION"
  );

  await userRepository.markEmailVerified(userId);

  await emailTokenRepository.invalidateForUser(
    userId,
    "EMAIL_VERIFICATION"
  );

  return {
    message: "Email verified successfully",
    userId,
  };
}

async function resendVerification(
  input: ResendVerificationInput
): Promise<{ message: string; affectedUserId: string | null }> {
  const user = await userRepository.findByEmail(
    input.email
  );
  let affectedUserId: string | null = null;

  if (
    user &&
    user.isActive &&
    user.emailVerifiedAt === null
  ) {
    try {
      const rawToken = await issueEmailToken(
        user.id,
        "EMAIL_VERIFICATION",
        config.emailVerificationTtlHours * 3600
      );
      affectedUserId = user.id;

      await afterCommit(async () => {
        try {
          await sendVerificationEmail({
            to: user.email,
            displayName: user.displayName,
            token: rawToken,
          });
        } catch (error) {
          logger.error(
            { err: error, userId: user.id },
            "failed to resend verification email"
          );
        }
      });
    } catch (error) {
      logger.error(
        { err: error, userId: user.id },
        "failed to issue verification email token"
      );
    }
  }

  return {
    message: RESEND_VERIFICATION_MESSAGE,
    affectedUserId,
  };
}

async function forgotPassword(
  input: ForgotPasswordInput
): Promise<{ message: string; affectedUserId: string | null }> {
  const user = await userRepository.findByEmail(
    input.email
  );
  let affectedUserId: string | null = null;

  if (user && user.isActive) {
    try {
      const rawToken = await issueEmailToken(
        user.id,
        "PASSWORD_RESET",
        config.passwordResetTtlMinutes * 60
      );
      affectedUserId = user.id;

      await afterCommit(async () => {
        try {
          await sendPasswordResetEmail({
            to: user.email,
            displayName: user.displayName,
            token: rawToken,
          });
        } catch (error) {
          logger.error(
            { err: error, userId: user.id },
            "failed to send password reset email"
          );
        }
      });
    } catch (error) {
      logger.error(
        { err: error, userId: user.id },
        "failed to issue password reset token"
      );
    }
  }

  return {
    message: FORGOT_PASSWORD_MESSAGE,
    affectedUserId,
  };
}

async function resetPassword(
  input: ResetPasswordInput
): Promise<{ message: string; userId: string }> {
  const { userId } = await consumeEmailToken(
    input.token,
    "PASSWORD_RESET"
  );

  const passwordHash = await hashPassword(
    input.password
  );

  await userRepository.updatePassword(
    userId,
    passwordHash
  );

  // Password reset email prove karta hai ki email user ka hi hai.
  await userRepository.markEmailVerified(userId);

  // Saare old sessions band.
  await refreshSessionRepository.revokeAllForUser(
    userId
  );

  await emailTokenRepository.invalidateForUser(
    userId,
    "PASSWORD_RESET"
  );

  return {
    message: "Password reset successfully",
    userId,
  };
}

async function getCurrentUser(
  userId: string
): Promise<SafeUser> {
  const user = await userRepository.findById(userId);

  if (!user || !user.isActive) {
    throw new AppError(
      401,
      "AUTH_REQUIRED",
      "Authentication required"
    );
  }

  return user;
}

async function updateProfile(
  userId: string,
  input: UpdateProfileInput
): Promise<SafeUser> {
  const current = await userRepository.findById(userId);

  if (!current || !current.isActive) {
    throw new AppError(
      401,
      "AUTH_REQUIRED",
      "Authentication required"
    );
  }

  return userRepository.updateProfile(userId, {
    ...(input.displayName !== undefined
      ? { displayName: input.displayName }
      : {}),
    ...(input.avatarUrl !== undefined
      ? { avatarUrl: input.avatarUrl }
      : {}),
  });
}

export const authService = {
  register,
  login,
  refresh,
  logout,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  getCurrentUser,
  updateProfile,
};