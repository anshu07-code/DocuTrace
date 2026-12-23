import type { Role } from "@prisma/client";
import type {
  Request,
  RequestHandler,
  Response,
} from "express";

import { AppError } from "../utils/errors";
import { verifyAccessToken } from "../utils/tokens";

export type AuthContext = {
  userId: string;
  orgId: string | null;
  role: Role | null;
};

function getBearerToken(req: Request): string | null {
  const header = req.header("authorization");

  if (!header) {
    return null;
  }

  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();

  if (!token) {
    return null;
  }

  return token;
}

/**
 * Protected routes ke liye middleware.
 *
 * Token verify karta hai aur res.locals.auth me
 * user ki info save karta hai.
 */
export const requireAuth: RequestHandler = (
  req,
  res,
  next
) => {
  try {
    const token = getBearerToken(req);

    if (!token) {
      throw new AppError(
        401,
        "AUTH_REQUIRED",
        "Authentication required"
      );
    }

    const claims = verifyAccessToken(token);

    const auth: AuthContext = {
      userId: claims.sub,
      orgId: claims.orgId,
      role: claims.role,
    };

    res.locals.auth = auth;

    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Controller me auth nikalne ke liye.
 *
 * Ye token verify nahi karta.
 * Bas requireAuth ke save kiye hue data ko padhta hai.
 */
export function getAuth(res: Response): AuthContext {
  const auth = res.locals.auth as
    | AuthContext
    | undefined;

  if (!auth) {
    throw new AppError(
      401,
      "AUTH_REQUIRED",
      "Authentication required"
    );
  }

  return auth;
}
