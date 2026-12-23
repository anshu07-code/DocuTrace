import type { RequestHandler } from "express";

import { getAuth } from "./auth.middleware";
import { userRepository } from "../repositories/user.repository";
import { AppError } from "../utils/errors";

/**
 * Platform-admin route ke liye.
 *
 * isPlatformAdmin JWT me nahi hota, isliye DB se
 * user check karte hain.
 */
export const requirePlatformAdmin: RequestHandler = async (
  _req,
  res,
  next
) => {
  try {
    const auth = getAuth(res);
    const user = await userRepository.findById(auth.userId);

    if (!user || !user.isActive) {
      throw new AppError(
        401,
        "AUTH_REQUIRED",
        "Authentication required"
      );
    }

    if (!user.isPlatformAdmin) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Platform admin access required"
      );
    }

    res.locals.platformAdmin = user;
    next();
  } catch (error) {
    next(error);
  }
};
