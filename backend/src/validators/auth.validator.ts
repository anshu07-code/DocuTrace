import { z } from "zod";

/**
 * Email:
 * - aage/peeche ke spaces hatao
 * - lowercase karo
 * - max 254 characters
 * - valid email format
 */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Email is too long")
  .email("Please enter a valid email address");

/**
 * Password:
 * - minimum 10 characters
 * - maximum 128 characters
 *
 * Note: password ko trim nahi karte.
 * Spaces bhi password ka part hote hain.
 */
export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .max(128, "Password must be at most 128 characters");

/**
 * Email verification / password reset / invite token.
 *
 * Hamara generated token ~43 characters ka hota hai.
 * 512 future ke liye safe upper limit hai.
 */
export const tokenSchema = z
  .string()
  .trim()
  .min(1, "Token is required")
  .max(512, "Token is too long");

export const registerSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name must be at most 100 characters"),

  email: emailSchema,

  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,

  // Login me purana password bhi accept karna hai.
  // Isliye yahan min 10 nahi lagate.
  password: z
    .string()
    .min(1, "Password is required")
    .max(128, "Password is too long"),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: tokenSchema,
  password: passwordSchema,
});

export const verifyEmailSchema = z.object({
  token: tokenSchema,
});

export const resendVerificationSchema = z.object({
  email: emailSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<
  typeof forgotPasswordSchema
>;
export type ResetPasswordInput = z.infer<
  typeof resetPasswordSchema
>;
export type VerifyEmailInput = z.infer<
  typeof verifyEmailSchema
>;
export type ResendVerificationInput = z.infer<
  typeof resendVerificationSchema
>;

const avatarDataUrlSchema = z
  .string()
  .max(700_000, "Profile photo is too large")
  .regex(
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/,
    "Profile photo must be a PNG, JPEG, or WebP image"
  );

export const updateProfileSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(100, "Name must be at most 100 characters")
      .optional(),

    avatarUrl: z
      .union([avatarDataUrlSchema, z.null()])
      .optional(),
  })
  .refine(
    (data) =>
      data.displayName !== undefined ||
      data.avatarUrl !== undefined,
    {
      message: "Provide a display name or profile photo to update",
    }
  );

export type UpdateProfileInput = z.infer<
  typeof updateProfileSchema
>;