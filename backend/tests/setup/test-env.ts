import { existsSync } from "node:fs";
import path from "node:path";

import dotenv from "dotenv";

// Local developer .env se base Postgres/Redis URL lete hain,
// lekin tests hamesha alag schema (app_test) aur dummy secrets use karte hain.
const envPath = path.resolve(process.cwd(), ".env");

if (existsSync(envPath)) {
  dotenv.config({
    path: envPath,
    quiet: true,
  });
}

function deriveSchemaUrl(rawUrl: string, schema: string): string {
  const parsed = new URL(rawUrl);
  parsed.searchParams.set("schema", schema);
  return parsed.toString();
}

const baseDatabaseUrl =
  process.env.DATABASE_URL ??
  "postgresql://docutrace:docutrace@localhost:5433/docutrace?schema=app";

// DATABASE_URL is the migrator/owner URL used by Prisma CLI. Runtime
// app/worker requests use the least-privilege APP_DATABASE_URL.
const baseAppDatabaseUrl =
  process.env.APP_DATABASE_URL ?? baseDatabaseUrl;

export const testSchemaName =
  process.env.TEST_DATABASE_SCHEMA ?? "app_test";

export const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  deriveSchemaUrl(baseDatabaseUrl, testSchemaName);

export const testAppDatabaseUrl =
  process.env.TEST_APP_DATABASE_URL ??
  (process.env.APP_DATABASE_URL
    ? deriveSchemaUrl(baseAppDatabaseUrl, testSchemaName)
    : testDatabaseUrl);

export const testEnv: Record<string, string> = {
  NODE_ENV: "test",
  DOTENV_CONFIG_QUIET: "true",
  PORT: "0",
  APP_BASE_URL: "http://localhost:3000",
  CORS_ORIGIN: "http://localhost:3000",

  // Migrator/owner connection (Prisma CLI + test cleanup helper).
  DATABASE_URL: testDatabaseUrl,
  // Runtime HTTP app + worker connection (least-privilege role).
  APP_DATABASE_URL: testAppDatabaseUrl,
  REDIS_URL:
    process.env.TEST_REDIS_URL ??
    process.env.REDIS_URL ??
    "redis://localhost:6379",

  JWT_SECRET: "test-jwt-secret-0123456789abcdef0123456789abcdef",
  TOKEN_PEPPER:
    "test-token-pepper-0123456789abcdef0123456789abcdef",
  ACCESS_TOKEN_TTL_SECONDS: "900",
  REFRESH_TOKEN_TTL_DAYS: "30",

  REQUIRE_EMAIL_VERIFICATION: "true",
  EMAIL_VERIFICATION_TTL_HOURS: "24",
  PASSWORD_RESET_TTL_MINUTES: "30",
  INVITATION_TTL_DAYS: "7",

  EMAIL_PROVIDER: "console",
  EMAIL_FROM: "DocuTrace <no-reply@example.test>",
  RESEND_API_KEY: "",

  AI_SERVICE_URL: "http://ai.test",
  AI_SERVICE_TOKEN: "test-ai-service-token",
  AI_SEARCH_TIMEOUT_MS: "5000",
  AI_CHAT_TIMEOUT_MS: "5000",
  CHAT_HISTORY_MESSAGES: "12",

  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-supabase-service-role-key",
  SUPABASE_STORAGE_BUCKET: "documents",
  MAX_UPLOAD_BYTES: "26214400",
  SIGNED_DOWNLOAD_URL_TTL_SECONDS: "300",

  START_DOCUMENT_WORKER: "false",
  INGESTION_WORKER_CONCURRENCY: "1",
  AI_INGEST_TIMEOUT_MS: "5000",

  LLM_PRICE_TABLE_JSON: "{}",
  LLM_DEFAULT_INPUT_PRICE_PER_1M: "0",
  LLM_DEFAULT_OUTPUT_PRICE_PER_1M: "0",

  RATE_LIMIT_ENABLED: "false",
  READINESS_TIMEOUT_MS: "1000",
  REDIS_COMMAND_TIMEOUT_MS: "500",
  METRICS_TOKEN: "",
  METRICS_ALLOWED_IPS: "",
};
