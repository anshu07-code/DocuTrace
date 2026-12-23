import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";

dotenv.config({ quiet: true });

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function quoteIdentifier(value) {
  return `"${value.replace(/"/g, '""')}"`;
}

function quoteLiteral(value) {
  return `'${value.replace(/'/g, "''")}'`;
}

function validateIdentifier(value, label) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    throw new Error(`Invalid ${label}: ${value}`);
  }
  return value;
}

const adminUrl = required("DATABASE_URL");
const adminParsed = new URL(adminUrl);
const appUrl = process.env.APP_DATABASE_URL?.trim() || adminUrl;
const appParsed = new URL(appUrl);

const adminUser = validateIdentifier(
  decodeURIComponent(adminParsed.username),
  "DATABASE_URL username"
);
const appUser = validateIdentifier(
  decodeURIComponent(appParsed.username),
  "APP_DATABASE_URL username"
);
const appPassword = decodeURIComponent(appParsed.password);
const databaseName = validateIdentifier(
  decodeURIComponent(adminParsed.pathname.replace(/^\//, "")),
  "database name"
);
const schema = validateIdentifier(
  appParsed.searchParams.get("schema") ||
    adminParsed.searchParams.get("schema") ||
    "app",
  "schema name"
);

const admin = new PrismaClient({
  datasources: {
    db: {
      url: adminUrl,
    },
  },
});

try {
  if (appUser === adminUser) {
    console.log(
      "APP_DATABASE_URL is not configured with a separate role; skipping role creation/grant checks."
    );
  } else {
    if (!appPassword) {
      throw new Error(
        "APP_DATABASE_URL must include a password for the runtime role"
      );
    }

    const existing = await admin.$queryRaw`
      SELECT 1 AS "exists"
      FROM pg_roles
      WHERE rolname = ${appUser}
    `;

    if (existing.length === 0) {
      await admin.$executeRawUnsafe(
        `CREATE ROLE ${quoteIdentifier(appUser)} LOGIN PASSWORD ${quoteLiteral(appPassword)} NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`
      );
    } else {
      await admin.$executeRawUnsafe(
        `ALTER ROLE ${quoteIdentifier(appUser)} WITH LOGIN PASSWORD ${quoteLiteral(appPassword)} NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`
      );
    }

    await admin.$executeRawUnsafe(
      `GRANT CONNECT ON DATABASE ${quoteIdentifier(databaseName)} TO ${quoteIdentifier(appUser)}`
    );
    await admin.$executeRawUnsafe(
      `CREATE SCHEMA IF NOT EXISTS ${quoteIdentifier(schema)} AUTHORIZATION ${quoteIdentifier(adminUser)}`
    );
    await admin.$executeRawUnsafe(
      `GRANT USAGE ON SCHEMA ${quoteIdentifier(schema)} TO ${quoteIdentifier(appUser)}`
    );
    await admin.$executeRawUnsafe(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${quoteIdentifier(schema)} TO ${quoteIdentifier(appUser)}`
    );
    await admin.$executeRawUnsafe(
      `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${quoteIdentifier(schema)} TO ${quoteIdentifier(appUser)}`
    );

    const auditLogTable = await admin.$queryRaw`
      SELECT to_regclass(
        ${`${quoteIdentifier(schema)}.${quoteIdentifier("AuditLog")}`}
      )::text AS table_name
    `;

    if (auditLogTable[0]?.table_name) {
      await admin.$executeRawUnsafe(
        `REVOKE UPDATE, DELETE ON TABLE ${quoteIdentifier(schema)}.${quoteIdentifier("AuditLog")} FROM ${quoteIdentifier(appUser)}`
      );
    }

    // Future Prisma migrations/tables in this schema automatically usable
    // by the runtime role, without making it owner.
    await admin.$executeRawUnsafe(
      `ALTER DEFAULT PRIVILEGES FOR ROLE ${quoteIdentifier(adminUser)} IN SCHEMA ${quoteIdentifier(schema)} GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${quoteIdentifier(appUser)}`
    );
    await admin.$executeRawUnsafe(
      `ALTER DEFAULT PRIVILEGES FOR ROLE ${quoteIdentifier(adminUser)} IN SCHEMA ${quoteIdentifier(schema)} GRANT USAGE, SELECT ON SEQUENCES TO ${quoteIdentifier(appUser)}`
    );

    const chunksTable = await admin.$queryRaw`
      SELECT to_regclass('public.chunks')::text AS table_name
    `;

    if (chunksTable[0]?.table_name) {
      await admin.$executeRawUnsafe(
        `GRANT USAGE ON SCHEMA public TO ${quoteIdentifier(appUser)}`
      );
      await admin.$executeRawUnsafe(
        `GRANT SELECT, UPDATE ON TABLE public.chunks TO ${quoteIdentifier(appUser)}`
      );
    }

    console.log(
      `Provisioned least-privilege runtime role "${appUser}" for schema "${schema}" (migrator role: "${adminUser}").`
    );
  }
} finally {
  await admin.$disconnect();
}
