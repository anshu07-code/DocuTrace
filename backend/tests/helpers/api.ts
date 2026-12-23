import { randomUUID } from "node:crypto";

import type { Role, User } from "@prisma/client";
import { PrismaClient } from "@prisma/client";
import request from "supertest";

import { app } from "../../src/app";
import { prisma } from "../../src/db";
import { hashPassword } from "../../src/utils/password";
import { signAccessToken } from "../../src/utils/tokens";
import { testEnv } from "../setup/test-env";

// Test cleanup/TRUNCATE migrator/owner connection se hota hai. Runtime
// app role ko TRUNCATE privilege nahi diya jata.
const testAdminPrisma = new PrismaClient({
  datasources: {
    db: {
      url: testEnv.DATABASE_URL,
    },
  },
});

export const TEST_PASSWORD = "Password123!";

export type CreatedUser = {
  user: User;
  email: string;
  password: string;
};

/**
 * Data tables clean karta hai. RolePermission system seed hai, isliye
 * usko preserve karte hain. AuditLog trigger TRUNCATE par fire nahi hota.
 */
export async function resetDatabase(): Promise<void> {
  await testAdminPrisma.$executeRawUnsafe(
    'TRUNCATE TABLE "User", "Organization" RESTART IDENTITY CASCADE'
  );
}

export async function createVerifiedUser(options?: {
  email?: string;
  displayName?: string;
  password?: string;
  isPlatformAdmin?: boolean;
}): Promise<CreatedUser> {
  const email =
    options?.email ??
    `user-${randomUUID()}@example.test`;
  const password = options?.password ?? TEST_PASSWORD;
  const passwordHash = await hashPassword(password);

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      displayName: options?.displayName ?? "Test User",
      emailVerifiedAt: new Date(),
      isPlatformAdmin: options?.isPlatformAdmin ?? false,
    },
  });

  return { user, email, password };
}

export function bearer(userId: string): string {
  return `Bearer ${signAccessToken({
    sub: userId,
    orgId: null,
    role: null,
  })}`;
}

export function withRequestId(
  test: request.Test,
  requestId = randomUUID()
): request.Test {
  return test.set("x-request-id", requestId);
}

export async function auditRowsForRequest(requestId: string) {
  return prisma.auditLog.findMany({
    where: { requestId },
  });
}

export async function createOrganization(
  userId: string,
  name = "Acme Docs"
): Promise<{ id: string; name: string; slug: string }> {
  const response = await request(app)
    .post("/api/v1/organizations")
    .set("Authorization", bearer(userId))
    .send({ name });

  if (response.status !== 201) {
    throw new Error(
      `createOrganization failed: ${response.status} ${JSON.stringify(response.body)}`
    );
  }

  return response.body.organization as {
    id: string;
    name: string;
    slug: string;
  };
}

export async function createCollection(
  userId: string,
  orgId: string,
  name = "Policies"
): Promise<{ id: string; name: string }> {
  const response = await request(app)
    .post(`/api/v1/organizations/${orgId}/collections`)
    .set("Authorization", bearer(userId))
    .send({ name, visibility: "ORG" });

  if (response.status !== 201) {
    throw new Error(
      `createCollection failed: ${response.status} ${JSON.stringify(response.body)}`
    );
  }

  return response.body.collection as {
    id: string;
    name: string;
  };
}

export async function addMembership(
  orgId: string,
  userId: string,
  role: Role
): Promise<void> {
  await prisma.membership.create({
    data: {
      orgId,
      userId,
      role,
    },
  });
}
