import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";

import { app } from "../../src/app";
import { config } from "../../src/config";
import { prisma } from "../../src/db";
import { AUDIT_ACTIONS } from "../../src/services/audit.service";
import {
  generateOpaqueToken,
  hashToken,
} from "../../src/utils/tokens";
import {
  TEST_PASSWORD,
  auditRowsForRequest,
  createVerifiedUser,
  resetDatabase,
} from "../helpers/api";

function getRefreshCookie(response: request.Response): string {
  const setCookie = response.headers["set-cookie"];
  const cookies = Array.isArray(setCookie)
    ? setCookie
    : setCookie
      ? [setCookie]
      : [];
  const prefix = `${config.refreshCookieName}=`;
  const cookie = cookies.find((value) =>
    value.startsWith(prefix)
  );

  if (!cookie) {
    throw new Error("refresh cookie was not set");
  }

  return cookie.split(";")[0] ?? "";
}

async function expectAudit(
  requestId: string,
  action: string,
  expectedCount = 1
): Promise<void> {
  const rows = await auditRowsForRequest(requestId);

  expect(rows).toHaveLength(expectedCount);

  if (expectedCount > 0) {
    expect(rows[0]?.action).toBe(action);
  }
}

describe("auth flows + audit coverage", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it("supports register, verify, login, refresh rotation, logout and audits each step", async () => {
    const email = `new-${randomUUID()}@example.test`;
    const registerRequestId = randomUUID();

    const registerResponse = await request(app)
      .post("/api/v1/auth/register")
      .set("x-request-id", registerRequestId)
      .send({
        displayName: "New User",
        email,
        password: TEST_PASSWORD,
      })
      .expect(201);

    expect(registerResponse.body.message).toEqual(
      expect.any(String)
    );

    const user = await prisma.user.findUniqueOrThrow({
      where: { email },
    });

    expect(user.emailVerifiedAt).toBeNull();
    await expectAudit(
      registerRequestId,
      AUDIT_ACTIONS.USER_REGISTERED
    );

    // Raw token email me jata hai; test me DB hash ko known token se replace karte hain.
    const verifyToken = generateOpaqueToken();
    const verification = await prisma.emailToken.findFirstOrThrow({
      where: {
        userId: user.id,
        purpose: "EMAIL_VERIFICATION",
      },
      orderBy: { createdAt: "desc" },
    });

    await prisma.emailToken.update({
      where: { id: verification.id },
      data: { tokenHash: hashToken(verifyToken) },
    });

    const verifyRequestId = randomUUID();
    await request(app)
      .post("/api/v1/auth/verify-email")
      .set("x-request-id", verifyRequestId)
      .send({ token: verifyToken })
      .expect(200);

    await expectAudit(
      verifyRequestId,
      AUDIT_ACTIONS.EMAIL_VERIFIED
    );

    const loginRequestId = randomUUID();
    const loginResponse = await request(app)
      .post("/api/v1/auth/login")
      .set("x-request-id", loginRequestId)
      .send({ email, password: TEST_PASSWORD })
      .expect(200);

    expect(loginResponse.body.user.email).toBe(email);
    expect(loginResponse.body.accessToken).toEqual(
      expect.any(String)
    );
    await expectAudit(
      loginRequestId,
      AUDIT_ACTIONS.LOGIN_SUCCEEDED
    );

    const cookie1 = getRefreshCookie(loginResponse);

    await request(app)
      .get("/api/v1/auth/me")
      .set(
        "Authorization",
        `Bearer ${loginResponse.body.accessToken}`
      )
      .expect(200);

    const refreshRequestId = randomUUID();
    const refreshResponse = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", cookie1)
      .set("x-request-id", refreshRequestId)
      .expect(200);

    const cookie2 = getRefreshCookie(refreshResponse);
    expect(cookie2).not.toBe(cookie1);
    await expectAudit(
      refreshRequestId,
      AUDIT_ACTIONS.REFRESH_SUCCEEDED
    );

    // Old refresh token reuse -> family revoke + audit event.
    const reuseRequestId = randomUUID();
    await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", cookie1)
      .set("x-request-id", reuseRequestId)
      .expect(401);

    await expectAudit(
      reuseRequestId,
      AUDIT_ACTIONS.REFRESH_REUSE_DETECTED
    );

    const logoutRequestId = randomUUID();
    await request(app)
      .post("/api/v1/auth/logout")
      .set("Cookie", cookie2)
      .set("x-request-id", logoutRequestId)
      .expect(204);

    await expectAudit(
      logoutRequestId,
      AUDIT_ACTIONS.LOGOUT
    );
  });

  it("records failed login and reset-password audit events", async () => {
    const { user, email } = await createVerifiedUser();

    const failedLoginRequestId = randomUUID();
    await request(app)
      .post("/api/v1/auth/login")
      .set("x-request-id", failedLoginRequestId)
      .send({ email, password: "WrongPassword1!" })
      .expect(401);

    await expectAudit(
      failedLoginRequestId,
      AUDIT_ACTIONS.LOGIN_FAILED
    );

    const rawResetToken = generateOpaqueToken();
    await prisma.emailToken.create({
      data: {
        userId: user.id,
        purpose: "PASSWORD_RESET",
        tokenHash: hashToken(rawResetToken),
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      },
    });

    const resetRequestId = randomUUID();
    await request(app)
      .post("/api/v1/auth/reset-password")
      .set("x-request-id", resetRequestId)
      .send({
        token: rawResetToken,
        password: "NewPassword123!",
      })
      .expect(200);

    await expectAudit(
      resetRequestId,
      AUDIT_ACTIONS.PASSWORD_RESET
    );

    await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "NewPassword123!" })
      .expect(200);
  });

  it("audits resend/forgot only when a token is actually issued", async () => {
    const { email } = await createVerifiedUser();

    // Verified user ke liye resend no-op hai -> koi audit row nahi.
    const noopResendRequestId = randomUUID();
    await request(app)
      .post("/api/v1/auth/resend-verification")
      .set("x-request-id", noopResendRequestId)
      .send({ email })
      .expect(200);

    expect(
      await auditRowsForRequest(noopResendRequestId)
    ).toHaveLength(0);

    const forgotRequestId = randomUUID();
    await request(app)
      .post("/api/v1/auth/forgot-password")
      .set("x-request-id", forgotRequestId)
      .send({ email })
      .expect(200);

    await expectAudit(
      forgotRequestId,
      AUDIT_ACTIONS.PASSWORD_RESET_REQUESTED
    );

    const unknownRequestId = randomUUID();
    await request(app)
      .post("/api/v1/auth/forgot-password")
      .set("x-request-id", unknownRequestId)
      .send({ email: `unknown-${randomUUID()}@example.test` })
      .expect(200);

    expect(
      await auditRowsForRequest(unknownRequestId)
    ).toHaveLength(0);
  });
});
