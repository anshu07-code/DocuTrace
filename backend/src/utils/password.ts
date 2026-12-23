import argon2 from "argon2";

import { logger } from "./logger";

/**
 * Argon2id parameters.
 *
 * memoryCost: 19 MiB
 * timeCost: 2 iterations
 * parallelism: 1 thread
 *
 * Ye OWASP ke recommended range me hai.
 */
const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
};

/**
 * Plain password ko hash me badalta hai.
 *
 * Database me sirf ye hash store hota hai.
 */
export async function hashPassword(
  password: string
): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

/**
 * Plain password aur stored hash compare karta hai.
 *
 * Match hone par true, warna false.
 */
export async function verifyPassword(
  hash: string,
  password: string
): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch (error) {
    // Invalid/corrupt hash format.
    logger.warn(
      { err: error },
      "password verification failed"
    );

    return false;
  }
}

/**
 * Check karta hai ki purana hash current parameters se
 * bana hai ya nahi.
 *
 * Agar false aaye, login ke baad password ko rehash
 * karke database me update kar sakte hain.
 */
export function passwordNeedsRehash(
  hash: string
): boolean {
  try {
    return argon2.needsRehash(hash, {
      memoryCost: ARGON2_OPTIONS.memoryCost,
      timeCost: ARGON2_OPTIONS.timeCost,
      parallelism: ARGON2_OPTIONS.parallelism,
    });
  } catch {
    return true;
  }
}