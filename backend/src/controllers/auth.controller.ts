import type {
  CookieOptions,
  Request,
  Response,
} from "express";

import { config } from "../config";
import { withTransaction } from "../db";
import { getAuth } from "../middleware/auth.middleware";
import type { SessionContext } from "../services/auth.service";
import { authService } from "../services/auth.service";
import {
  AUDIT_ACTIONS,
  auditService,
} from "../services/audit.service";
import { getAuditRequestMeta } from "../utils/audit-context";
import { AppError } from "../utils/errors";
import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResendVerificationInput,
  ResetPasswordInput,
  UpdateProfileInput,
  VerifyEmailInput,
} from "../validators/auth.validator";

/**
 * Refresh cookie ke common options.
 *
 * httpOnly  → JavaScript se cookie read nahi ho sakti
 * secure    → production me sirf HTTPS par jayegi
 * sameSite  → CSRF se kafi protection
 * path      → cookie sirf auth endpoints ko jayegi
 */
const refreshCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: config.refreshCookieSecure,
  sameSite: "lax",
  path: config.refreshCookiePath,
};

function setRefreshCookie(
  res: Response,
  refreshToken: string
): void {
  res.cookie(config.refreshCookieName, refreshToken, {
    ...refreshCookieOptions,
    maxAge:
      config.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(
    config.refreshCookieName,
    refreshCookieOptions
  );
}

function getRefreshTokenFromCookie(
  req: Request
): string | undefined {
  const cookies = req.cookies as
    | Record<string, unknown>
    | undefined;

  const value = cookies?.[config.refreshCookieName];

  if (typeof value !== "string" || value.length === 0) {
    return undefined;
  }

  return value;
}

function getSessionContext(
  req: Request,
  res: Response
): SessionContext {
  const requestId = res.locals.requestId;

  return {
    ip: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
    requestId:
      typeof requestId === "string" ? requestId : null,
  };
}

export const authController = {
  /**
   * POST /api/v1/auth/register
   */
  async register(
    req: Request,
    res: Response
  ): Promise<void> {
    const input = req.body as RegisterInput;

    const result = await withTransaction(async () => {
      const registered = await authService.register(input);

      if (registered.createdUserId) {
        res.locals.logUserId =
          registered.createdUserId;

        await auditService.log({
          actorUserId: registered.createdUserId,
          action: AUDIT_ACTIONS.USER_REGISTERED,
          targetType: "user",
          targetId: registered.createdUserId,
          ...getAuditRequestMeta(req, res),
        });
      }

      return registered;
    });

    res.status(201).json({ message: result.message });
  },

  /**
   * POST /api/v1/auth/login
   */
  async login(
    req: Request,
    res: Response
  ): Promise<void> {
    const input = req.body as LoginInput;

    let result: Awaited<ReturnType<typeof authService.login>>;

    try {
      result = await withTransaction(async () => {
        const loggedIn = await authService.login(
          input,
          getSessionContext(req, res)
        );

        res.locals.logUserId = loggedIn.user.id;

        // Login session creation + audit ek hi transaction me hain.
        // Audit fail hua to session bhi rollback ho jata hai aur cookie
        // response se pehle hi fail ho jati hai.
        await auditService.log({
          actorUserId: loggedIn.user.id,
          action: AUDIT_ACTIONS.LOGIN_SUCCEEDED,
          targetType: "user",
          targetId: loggedIn.user.id,
          ...getAuditRequestMeta(req, res),
        });

        return loggedIn;
      });
    } catch (error) {
      if (
        error instanceof AppError &&
        error.code !== "AUDIT_LOG_WRITE_FAILED"
      ) {
        await auditService.log({
          action: AUDIT_ACTIONS.LOGIN_FAILED,
          targetType: "user",
          ...getAuditRequestMeta(req, res),
          metadata: {
            reason: error.code,
          },
        });
      }

      throw error;
    }

    res.locals.logUserId = result.user.id;
    res.setHeader("Cache-Control", "no-store");

    setRefreshCookie(res, result.refreshToken);

    res.status(200).json({
      user: result.user,
      accessToken: result.accessToken,
    });
  },

  /**
   * POST /api/v1/auth/refresh
   */
  async refresh(
    req: Request,
    res: Response
  ): Promise<void> {
    const refreshToken =
      getRefreshTokenFromCookie(req);

    const result = await authService.refresh(
      refreshToken ?? "",
      getSessionContext(req, res)
    );

    res.locals.logUserId = result.user.id;
    res.setHeader("Cache-Control", "no-store");

    setRefreshCookie(res, result.refreshToken);

    res.status(200).json({
      user: result.user,
      accessToken: result.accessToken,
    });
  },

  /**
   * POST /api/v1/auth/logout
   */
  async logout(
    req: Request,
    res: Response
  ): Promise<void> {
    const refreshToken =
      getRefreshTokenFromCookie(req);

    const result = await withTransaction(async () => {
      const loggedOut = await authService.logout(
        refreshToken
      );

      if (loggedOut.userId) {
        res.locals.logUserId = loggedOut.userId;

        await auditService.log({
          actorUserId: loggedOut.userId,
          action: AUDIT_ACTIONS.LOGOUT,
          targetType: "user",
          targetId: loggedOut.userId,
          ...getAuditRequestMeta(req, res),
        });
      }

      return loggedOut;
    });

    clearRefreshCookie(res);

    void result;
    res.status(204).send();
  },

  /**
   * GET /api/v1/auth/me
   */
  async me(
    req: Request,
    res: Response
  ): Promise<void> {
    const auth = getAuth(res);

    const user = await authService.getCurrentUser(
      auth.userId
    );

    res.status(200).json({ user });
  },

  /**
   * PATCH /api/v1/auth/me
   */
  async updateMe(
    req: Request,
    res: Response
  ): Promise<void> {
    const auth = getAuth(res);
    const input = req.body as UpdateProfileInput;

    const user = await withTransaction(async () => {
      const updated = await authService.updateProfile(
        auth.userId,
        input
      );

      await auditService.log({
        actorUserId: updated.id,
        action: AUDIT_ACTIONS.PROFILE_UPDATED,
        targetType: "user",
        targetId: updated.id,
        ...getAuditRequestMeta(req, res),
        metadata: {
          fields: Object.keys(input),
        },
      });

      return updated;
    });

    res.locals.logUserId = user.id;
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ user });
  },

  /**
   * POST /api/v1/auth/verify-email
   */
  async verifyEmail(
    req: Request,
    res: Response
  ): Promise<void> {
    const input = req.body as VerifyEmailInput;

    const result = await withTransaction(async () => {
      const verified = await authService.verifyEmail(input);

      res.locals.logUserId = verified.userId;

      await auditService.log({
        actorUserId: verified.userId,
        action: AUDIT_ACTIONS.EMAIL_VERIFIED,
        targetType: "user",
        targetId: verified.userId,
        ...getAuditRequestMeta(req, res),
      });

      return verified;
    });

    res.status(200).json({ message: result.message });
  },

  /**
   * POST /api/v1/auth/resend-verification
   */
  async resendVerification(
    req: Request,
    res: Response
  ): Promise<void> {
    const input =
      req.body as ResendVerificationInput;

    const result = await withTransaction(async () => {
      const resent =
        await authService.resendVerification(input);

      if (resent.affectedUserId) {
        res.locals.logUserId = resent.affectedUserId;

        await auditService.log({
          actorUserId: resent.affectedUserId,
          action: AUDIT_ACTIONS.VERIFICATION_RESENT,
          targetType: "user",
          targetId: resent.affectedUserId,
          ...getAuditRequestMeta(req, res),
        });
      }

      return resent;
    });

    res.status(200).json({ message: result.message });
  },

  /**
   * POST /api/v1/auth/forgot-password
   */
  async forgotPassword(
    req: Request,
    res: Response
  ): Promise<void> {
    const input =
      req.body as ForgotPasswordInput;

    const result = await withTransaction(async () => {
      const requested =
        await authService.forgotPassword(input);

      if (requested.affectedUserId) {
        res.locals.logUserId = requested.affectedUserId;

        await auditService.log({
          actorUserId: requested.affectedUserId,
          action: AUDIT_ACTIONS.PASSWORD_RESET_REQUESTED,
          targetType: "user",
          targetId: requested.affectedUserId,
          ...getAuditRequestMeta(req, res),
        });
      }

      return requested;
    });

    res.status(200).json({ message: result.message });
  },

  /**
   * POST /api/v1/auth/reset-password
   */
  async resetPassword(
    req: Request,
    res: Response
  ): Promise<void> {
    const input =
      req.body as ResetPasswordInput;

    const result = await withTransaction(async () => {
      const reset = await authService.resetPassword(input);

      res.locals.logUserId = reset.userId;

      await auditService.log({
        actorUserId: reset.userId,
        action: AUDIT_ACTIONS.PASSWORD_RESET,
        targetType: "user",
        targetId: reset.userId,
        ...getAuditRequestMeta(req, res),
      });

      return reset;
    });

    // Reset ke baad saare sessions revoke ho jaate hain,
    // isliye browser ki cookie bhi hata do.
    clearRefreshCookie(res);

    res.status(200).json({ message: result.message });
  },
};