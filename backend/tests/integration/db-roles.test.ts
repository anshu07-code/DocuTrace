import { PrismaClient } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { prisma } from "../../src/db";
import {
  testEnv,
  testSchemaName,
} from "../setup/test-env";

const runtimeUrl = new URL(testEnv.APP_DATABASE_URL ?? "");
const adminUrl = new URL(testEnv.DATABASE_URL ?? "");
const runtimeRole = decodeURIComponent(
  runtimeUrl.username ?? ""
);
const adminRole = decodeURIComponent(
  adminUrl.username ?? ""
);
const sameRole = runtimeRole === adminRole;

describe.skipIf(sameRole)(
  "least-privilege runtime database role",
  () => {
    it("does not grant owner/superuser powers or schema ownership to the app role", async () => {
      const admin = new PrismaClient({
        datasources: {
          db: {
            url: testEnv.DATABASE_URL,
          },
        },
      });

      try {
        const roles = await admin.$queryRaw<
          Array<{
            rolsuper: boolean;
            rolcreatedb: boolean;
            rolcreaterole: boolean;
            rolbypassrls: boolean;
          }>
        >`
          SELECT "rolsuper", "rolcreatedb", "rolcreaterole", "rolbypassrls"
          FROM pg_roles
          WHERE rolname = ${runtimeRole}
        `;

        expect(roles[0]).toMatchObject({
          rolsuper: false,
          rolcreatedb: false,
          rolcreaterole: false,
          rolbypassrls: false,
        });

        const schemaOwners = await admin.$queryRaw<
          Array<{ owner: string }>
        >`
          SELECT pg_get_userbyid(nspowner) AS "owner"
          FROM pg_namespace
          WHERE nspname = ${testSchemaName}
        `;

        expect(schemaOwners[0]?.owner).toBe(adminRole);

        // Runtime role cannot create objects in the app schema or truncate
        // append-only/permanent tables.
        await expect(
          prisma.$executeRawUnsafe(
            `CREATE TABLE "${testSchemaName}"."runtime_escalation" ("id" integer)`
          )
        ).rejects.toThrow();

        await expect(
          prisma.$executeRawUnsafe(
            'TRUNCATE TABLE "AuditLog"'
          )
        ).rejects.toThrow();
      } finally {
        await admin.$disconnect();
      }
    });
  }
);
