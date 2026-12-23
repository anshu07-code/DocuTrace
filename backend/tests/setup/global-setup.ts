import { execFileSync } from "node:child_process";
import path from "node:path";

import { PrismaClient } from "@prisma/client";

import { testEnv, testSchemaName } from "./test-env";

function quoteIdentifier(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function quoteLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function runNodeScript(
  backendRoot: string,
  scriptPath: string,
  args: string[]
): void {
  const env = {
    ...process.env,
    ...testEnv,
    DATABASE_URL: testEnv.DATABASE_URL,
    APP_DATABASE_URL: testEnv.APP_DATABASE_URL,
  };

  try {
    execFileSync(process.execPath, [scriptPath, ...args], {
      cwd: backendRoot,
      env,
      stdio: "pipe",
      encoding: "utf8",
    });
  } catch (error) {
    const output =
      typeof error === "object" && error !== null
        ? [
            "stdout" in error
              ? String((error as { stdout?: unknown }).stdout ?? "")
              : "",
            "stderr" in error
              ? String((error as { stderr?: unknown }).stderr ?? "")
              : "",
          ]
            .filter(Boolean)
            .join("\n")
        : String(error);

    throw new Error(
      `Test setup command failed: ${scriptPath} ${args.join(" ")}\n${output}`,
      { cause: error }
    );
  }
}

function buildAdminUrl(): string {
  const adminUrl = new URL(testEnv.DATABASE_URL ?? "");
  adminUrl.searchParams.set("schema", "public");
  return adminUrl.toString();
}

async function ensureRuntimeRole(): Promise<void> {
  const adminConnectionUrl = new URL(
    testEnv.DATABASE_URL ?? ""
  );
  const runtimeConnectionUrl = new URL(
    testEnv.APP_DATABASE_URL ?? ""
  );

  const adminUser = decodeURIComponent(
    adminConnectionUrl.username
  );
  const runtimeUser = decodeURIComponent(
    runtimeConnectionUrl.username
  );
  const runtimePassword = decodeURIComponent(
    runtimeConnectionUrl.password
  );

  if (!runtimeUser) {
    throw new Error(
      "APP_DATABASE_URL/TEST_APP_DATABASE_URL must include a database username"
    );
  }

  if (runtimeUser === adminUser) {
    // Backward-compatible dev fallback when only one role is configured.
    return;
  }

  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(runtimeUser)) {
    throw new Error(
      `Invalid runtime database role name: ${runtimeUser}`
    );
  }

  const admin = new PrismaClient({
    datasources: {
      db: {
        url: buildAdminUrl(),
      },
    },
  });

  try {
    const existing = await admin.$queryRaw<
      Array<{ exists: number }>
    >`
      SELECT 1 AS "exists"
      FROM pg_roles
      WHERE rolname = ${runtimeUser}
    `;

    if (existing.length === 0) {
      await admin.$executeRawUnsafe(
        `CREATE ROLE ${quoteIdentifier(runtimeUser)} LOGIN PASSWORD ${quoteLiteral(runtimePassword)} NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`
      );
    } else {
      await admin.$executeRawUnsafe(
        `ALTER ROLE ${quoteIdentifier(runtimeUser)} WITH LOGIN PASSWORD ${quoteLiteral(runtimePassword)} NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`
      );
    }
  } finally {
    await admin.$disconnect();
  }
}

async function grantRuntimeSchemaPrivileges(): Promise<void> {
  const runtimeConnectionUrl = new URL(
    testEnv.APP_DATABASE_URL ?? ""
  );
  const adminConnectionUrl = new URL(
    testEnv.DATABASE_URL ?? ""
  );

  const runtimeUser = decodeURIComponent(
    runtimeConnectionUrl.username
  );
  const adminUser = decodeURIComponent(
    adminConnectionUrl.username
  );

  if (!runtimeUser || runtimeUser === adminUser) {
    return;
  }

  const databaseName = decodeURIComponent(
    adminConnectionUrl.pathname.replace(/^\//, "")
  );

  const admin = new PrismaClient({
    datasources: {
      db: {
        url: buildAdminUrl(),
      },
    },
  });

  try {
    await admin.$executeRawUnsafe(
      `GRANT CONNECT ON DATABASE ${quoteIdentifier(databaseName)} TO ${quoteIdentifier(runtimeUser)}`
    );
    await admin.$executeRawUnsafe(
      `GRANT USAGE ON SCHEMA ${quoteIdentifier(testSchemaName)} TO ${quoteIdentifier(runtimeUser)}`
    );
    await admin.$executeRawUnsafe(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${quoteIdentifier(testSchemaName)} TO ${quoteIdentifier(runtimeUser)}`
    );
    await admin.$executeRawUnsafe(
      `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${quoteIdentifier(testSchemaName)} TO ${quoteIdentifier(runtimeUser)}`
    );

    // Audit rows must stay insert/select only for the runtime role too.
    const auditLogTable = await admin.$queryRaw<
      Array<{ table_name: string | null }>
    >`
      SELECT to_regclass(
        ${`${quoteIdentifier(testSchemaName)}.${quoteIdentifier("AuditLog")}`}
      )::text AS table_name
    `;

    if (auditLogTable[0]?.table_name) {
      await admin.$executeRawUnsafe(
        `REVOKE UPDATE, DELETE ON TABLE ${quoteIdentifier(testSchemaName)}.${quoteIdentifier("AuditLog")} FROM ${quoteIdentifier(runtimeUser)}`
      );
    }

    const chunksTable = await admin.$queryRaw<
      Array<{ table_name: string | null }>
    >`
      SELECT to_regclass('public.chunks')::text AS table_name
    `;

    if (chunksTable[0]?.table_name) {
      await admin.$executeRawUnsafe(
        `GRANT USAGE ON SCHEMA public TO ${quoteIdentifier(runtimeUser)}`
      );
      await admin.$executeRawUnsafe(
        `GRANT SELECT, UPDATE ON TABLE public.chunks TO ${quoteIdentifier(runtimeUser)}`
      );
    }
  } finally {
    await admin.$disconnect();
  }
}

export default async function globalSetup(): Promise<void> {
  const backendRoot = process.cwd();

  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(testSchemaName)) {
    throw new Error(
      `Invalid TEST_DATABASE_SCHEMA: ${testSchemaName}`
    );
  }

  await ensureRuntimeRole();

  const admin = new PrismaClient({
    datasources: {
      db: {
        url: buildAdminUrl(),
      },
    },
  });

  try {
    await admin.$executeRawUnsafe(
      `DROP SCHEMA IF EXISTS ${quoteIdentifier(testSchemaName)} CASCADE`
    );
    await admin.$executeRawUnsafe(
      `CREATE SCHEMA ${quoteIdentifier(testSchemaName)}`
    );
  } finally {
    await admin.$disconnect();
  }

  // Migrations + seed run with the migrator/owner DATABASE_URL.
  runNodeScript(
    backendRoot,
    path.resolve(
      backendRoot,
      "node_modules/prisma/build/index.js"
    ),
    ["migrate", "deploy"]
  );

  runNodeScript(
    backendRoot,
    path.resolve(
      backendRoot,
      "node_modules/tsx/dist/cli.mjs"
    ),
    ["prisma/seed.ts"]
  );

  await grantRuntimeSchemaPrivileges();
}
