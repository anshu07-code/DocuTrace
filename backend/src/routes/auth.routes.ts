import { Router } from "express";

import { authController } from "../controllers/auth.controller";
import { requireAuth } from "../middleware/auth.middleware";
import {
  authTokenRateLimiter,
  emailRecoveryRateLimiter,
  loginRateLimiter,
  registerRateLimiter,
} from "../middleware/rate-limit.middleware";
import { validateBody } from "../middleware/validate.middleware";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from "../validators/auth.validator";

export const authRouter = Router();

/**
 * POST /api/v1/auth/register
 */
authRouter.post(
  "/register",
  registerRateLimiter,
  validateBody(registerSchema),
  authController.register
);

/**
 * POST /api/v1/auth/login
 */
authRouter.post(
  "/login",
  loginRateLimiter,
  validateBody(loginSchema),
  authController.login
);

/**
 * POST /api/v1/auth/refresh
 *
 * Refresh token cookie se aata hai,
 * isliye body validation nahi karte.
 */
authRouter.post(
  "/refresh",
  authController.refresh
);

/**
 * POST /api/v1/auth/logout
 *
 * Logout idempotent hai:
 * cookie ho ya na ho, error nahi denge.
 */
authRouter.post(
  "/logout",
  authController.logout
);

/**
 * GET /api/v1/auth/me
 *
 * Protected route: access token chahiye.
 */
authRouter.get(
  "/me",
  requireAuth,
  authController.me
);

authRouter.patch(
  "/me",
  requireAuth,
  validateBody(updateProfileSchema),
  authController.updateMe
);

/**
 * POST /api/v1/auth/verify-email
 */
authRouter.post(
  "/verify-email",
  authTokenRateLimiter,
  validateBody(verifyEmailSchema),
  authController.verifyEmail
);

/**
 * POST /api/v1/auth/resend-verification
 */
authRouter.post(
  "/resend-verification",
  emailRecoveryRateLimiter,
  validateBody(resendVerificationSchema),
  authController.resendVerification
);

/**
 * POST /api/v1/auth/forgot-password
 */
authRouter.post(
  "/forgot-password",
  emailRecoveryRateLimiter,
  validateBody(forgotPasswordSchema),
  authController.forgotPassword
);

/**
 * POST /api/v1/auth/reset-password
 */
authRouter.post(
  "/reset-password",
  authTokenRateLimiter,
  validateBody(resetPasswordSchema),
  authController.resetPassword
);