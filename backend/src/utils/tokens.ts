import {
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

import type { Role } from "@prisma/client";
import {
  sign,
  verify,
  TokenExpiredError,
} from "jsonwebtoken";

import { config } from "../config";
import { AppError } from "./errors";

const ACCESS_TOKEN_ISSUER = "docutrace-api";
const ACCESS_TOKEN_AUDIENCE = "docutrace-web";

const ROLES = new Set<string>([
  "ORG_ADMIN",
  "MANAGER",
  "EMPLOYEE",
]);

function isRole(value: unknown): value is Role {
  return (
    typeof value === "string" &&
    ROLES.has(value)
  );
}

export type AccessTokenClaims =
  | {
      sub: string;
      orgId: null;
      role: null;
    }
  | {
      sub: string;
      orgId: string;
      role: Role;
    };

/**
 * Access token banata hai.
 *
 * sub = user id
 * orgId = selected organization
 * role = us organization me user ka role
 */
export function signAccessToken(
  claims: AccessTokenClaims
): string {
  return sign(
    {
      ...claims,
      type: "access",
    },
    config.jwtSecret,
    {
      algorithm: "HS256",
      expiresIn: config.accessTokenTtlSeconds,
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
    }
  );
}

function invalidAccessToken() {
  return new AppError(
    401,
    "ACCESS_TOKEN_INVALID",
    "Invalid access token"
  );
}

/**
 * Access token verify karta hai.
 *
 * Expired token ke liye alag error code deta hai,
 * taaki frontend refresh kar sake.
 */
export function verifyAccessToken(
  token: string
): AccessTokenClaims {
  try {
    const decoded = verify(
      token,
      config.jwtSecret,
      {
        algorithms: ["HS256"],
        issuer: ACCESS_TOKEN_ISSUER,
        audience: ACCESS_TOKEN_AUDIENCE,
      }
    );

    if (typeof decoded === "string") {
      throw invalidAccessToken();
    }

    if (decoded.type !== "access") {
      throw invalidAccessToken();
    }

    if (
      typeof decoded.sub !== "string" ||
      decoded.sub.length === 0
    ) {
      throw invalidAccessToken();
    }

    if (decoded.orgId === null) {
      if (decoded.role !== null) {
        throw invalidAccessToken();
      }

      return {
        sub: decoded.sub,
        orgId: null,
        role: null,
      };
    }

    if (
      typeof decoded.orgId === "string" &&
      isRole(decoded.role)
    ) {
      return {
        sub: decoded.sub,
        orgId: decoded.orgId,
        role: decoded.role,
      };
    }

    throw invalidAccessToken();
  } catch (error) {
    if (error instanceof TokenExpiredError) {
      throw new AppError(
        401,
        "ACCESS_TOKEN_EXPIRED",
        "Access token expired"
      );
    }

    if (error instanceof AppError) {
      throw error;
    }

    throw invalidAccessToken();
  }
}

/**
 * Refresh token, email token, invite token ke liye
 * high-entropy random string.
 *
 * Default: 32 bytes = 256 bits.
 */
export function generateOpaqueToken(
  byteLength = 32
): string {
  if (
    !Number.isInteger(byteLength) ||
    byteLength < 16
  ) {
    throw new Error(
      "Token byte length must be at least 16"
    );
  }

  return randomBytes(byteLength).toString(
    "base64url"
  );
}

/**
 * Raw token ka deterministic hash.
 *
 * DB me ye hash store hota hai, raw token nahi.
 */
export function hashToken(token: string): string {
  if (!token) {
    throw new Error("Token must not be empty");
  }

  return createHmac(
    "sha256",
    config.tokenPepper
  )
    .update(token)
    .digest("hex");
}

/**
 * Do strings ko timing-safe tarike se compare karta hai.
 *
 * Normal === early exit kar sakta hai.
 */
export function safeEqual(
  left: string,
  right: string
): boolean {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(
    leftBuffer,
    rightBuffer
  );
}

/**
 * Abhi se X seconds baad ka Date.
 *
 * DB ke expiresAt column ke liye.
 */
export function expiresAtFromNow(
  seconds: number
): Date {
  if (
    !Number.isFinite(seconds) ||
    seconds <= 0
  ) {
    throw new Error(
      "seconds must be a positive number"
    );
  }

  return new Date(
    Date.now() + seconds * 1000
  );
}