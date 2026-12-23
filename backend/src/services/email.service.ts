import type { Role } from "@prisma/client";

import { config } from "../config";
import { AppError } from "../utils/errors";
import { logger } from "../utils/logger";

const RESEND_API_URL = "https://api.resend.com/emails";

export type SendEmailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function singleLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function buildActionLink(path: string, token: string): string {
  const url = new URL(path, config.appBaseUrl);
  url.searchParams.set("token", token);
  return url.toString();
}

async function sendWithResend(
  input: SendEmailInput
): Promise<void> {
  try {
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.emailFrom,
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");

      logger.error(
        {
          status: response.status,
          body,
        },
        "resend email failed"
      );

      throw new AppError(
        502,
        "EMAIL_SEND_FAILED",
        "Failed to send email"
      );
    }

    logger.info(
      {
        provider: "resend",
        to: input.to,
        subject: input.subject,
      },
      "email sent"
    );
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    logger.error(
      { err: error },
      "email provider request failed"
    );

    throw new AppError(
      502,
      "EMAIL_SEND_FAILED",
      "Failed to send email"
    );
  }
}

export async function sendEmail(
  input: SendEmailInput
): Promise<void> {
  if (config.emailProvider === "console") {
    logger.info(
      {
        provider: "console",
        to: input.to,
        subject: input.subject,
        text: input.text,
      },
      "email (console provider)"
    );
    return;
  }

  await sendWithResend(input);
}

export async function sendVerificationEmail(input: {
  to: string;
  displayName: string;
  token: string;
}): Promise<void> {
  const link = buildActionLink(
    "/verify-email",
    input.token
  );

  const safeName = escapeHtml(input.displayName);
  const safeLink = escapeHtml(link);
  const expiresInHours =
    config.emailVerificationTtlHours;

  await sendEmail({
    to: input.to,
    subject: "Verify your DocuTrace email",
    text: [
      `Hi ${input.displayName},`,
      "",
      "Please verify your email address:",
      link,
      "",
      `This link expires in ${expiresInHours} hours.`,
      "",
      "If you did not create this account, you can ignore this email.",
    ].join("\n"),
    html: [
      `<p>Hi ${safeName},</p>`,
      "<p>Please verify your email address:</p>",
      `<p><a href="${safeLink}">Verify email</a></p>`,
      `<p>This link expires in ${expiresInHours} hours.</p>`,
      "<p>If you did not create this account, you can ignore this email.</p>",
    ].join(""),
  });
}

export async function sendPasswordResetEmail(input: {
  to: string;
  displayName: string;
  token: string;
}): Promise<void> {
  const link = buildActionLink(
    "/reset-password",
    input.token
  );

  const safeName = escapeHtml(input.displayName);
  const safeLink = escapeHtml(link);
  const expiresInMinutes =
    config.passwordResetTtlMinutes;

  await sendEmail({
    to: input.to,
    subject: "Reset your DocuTrace password",
    text: [
      `Hi ${input.displayName},`,
      "",
      "Reset your password:",
      link,
      "",
      `This link expires in ${expiresInMinutes} minutes.`,
      "",
      "If you did not request this, you can ignore this email.",
    ].join("\n"),
    html: [
      `<p>Hi ${safeName},</p>`,
      "<p>Reset your password:</p>",
      `<p><a href="${safeLink}">Reset password</a></p>`,
      `<p>This link expires in ${expiresInMinutes} minutes.</p>`,
      "<p>If you did not request this, you can ignore this email.</p>",
    ].join(""),
  });
}

export async function sendInvitationEmail(input: {
  to: string;
  inviterName: string;
  organizationName: string;
  role: Role;
  token: string;
}): Promise<void> {
  const link = buildActionLink(
    "/accept-invitation",
    input.token
  );

  const safeInviter = escapeHtml(input.inviterName);
  const safeOrg = escapeHtml(input.organizationName);
  const safeRole = escapeHtml(input.role);
  const safeLink = escapeHtml(link);
  const expiresInDays = config.invitationTtlDays;

  await sendEmail({
    to: input.to,
    subject: singleLine(
      `You are invited to join ${input.organizationName} on DocuTrace`
    ),
    text: [
      "Hi,",
      "",
      `${input.inviterName} invited you to join ${input.organizationName} as ${input.role}.`,
      "",
      "Accept the invitation:",
      link,
      "",
      `This invitation expires in ${expiresInDays} days.`,
    ].join("\n"),
    html: [
      "<p>Hi,</p>",
      `<p>${safeInviter} invited you to join <strong>${safeOrg}</strong> as <strong>${safeRole}</strong>.</p>`,
      `<p><a href="${safeLink}">Accept invitation</a></p>`,
      `<p>This invitation expires in ${expiresInDays} days.</p>`,
    ].join(""),
  });
}