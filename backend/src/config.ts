import dotenv from "dotenv";
dotenv.config();

function required(name:string):string{
    const value = process.env[name];

    if(!value || value.trim() === ""){
        throw new Error(`Missing required environment variable: ${name}`);
    }
    return value;
}

function secret(name:string, minLength = 32):string{
    const value = required(name);
    if(value.length<minLength){
        throw new Error(`Environment variable ${name} must be at least ${minLength} characters long`);
    }
    return value;
}

function url(name:string):string{
    const value = required(name);
    
    try{
        new URL(value);
    } catch {
        throw new Error(`Environment variable ${name} is not a valid URL`);
    }
    return value;
}

function numberEnv(name:string, fallback:number):number{
    const value = process.env[name];
    if(!value){
        return fallback;
    }

    const parsed = Number(value);
    if(!Number.isFinite(parsed) || parsed < 0){
        throw new Error(`Environment variable ${name} is not a valid number`);
    }
    return parsed;
}

function booleanEnv(name:string, fallback:boolean):boolean{
    const value = process.env[name];
    if(!value){
        return fallback;
    }

    if (value === "true") {
    return true;
    }

    if (value === "false") {
    return false;
    }

    throw new Error(`${name} must be either "true" or "false"`);
}

function positiveIntegerEnv(
  name: string,
  fallback: number
): number {
  const parsed = Math.floor(numberEnv(name, fallback));

  if (parsed < 1) {
    throw new Error(
      `Environment variable ${name} must be at least 1`
    );
  }

  return parsed;
}

export type LlmModelPrice = {
  inputPer1M: number;
  outputPer1M: number;
};

function nonNegativeNumber(
  value: unknown,
  label: string
): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    throw new Error(
      `${label} must be a non-negative number`
    );
  }

  return value;
}

/**
 * Price table env JSON se aata hai, taaki model pricing
 * code change kiye bina update ho sake.
 *
 * Example:
 * {"gemini-3.5-flash-lite":{"inputPer1M":0.1,"outputPer1M":0.4}}
 */
function llmPriceTableEnv(
  name: string
): Record<string, LlmModelPrice> {
  const raw = process.env[name]?.trim();

  if (!raw) {
    return {};
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`${name} must be valid JSON`);
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    Array.isArray(parsed)
  ) {
    throw new Error(
      `${name} must be a JSON object keyed by model name`
    );
  }

  const table: Record<string, LlmModelPrice> = {};

  for (const [model, value] of Object.entries(parsed)) {
    if (
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value)
    ) {
      throw new Error(
        `${name}.${model} must be an object with inputPer1M and outputPer1M`
      );
    }

    const price = value as Record<string, unknown>;

    table[model] = {
      inputPer1M: nonNegativeNumber(
        price.inputPer1M,
        `${name}.${model}.inputPer1M`
      ),
      outputPer1M: nonNegativeNumber(
        price.outputPer1M,
        `${name}.${model}.outputPer1M`
      ),
    };
  }

  return table;
}

const nodeEnv = process.env.NODE_ENV ?? "development";

if (
  nodeEnv !== "development" &&
  nodeEnv !== "test" &&
  nodeEnv !== "production"
) {
  throw new Error(
    'NODE_ENV must be "development", "test", or "production"'
  );
}

const emailProvider = process.env.EMAIL_PROVIDER ?? "console";

if (emailProvider !== "console" && emailProvider !== "resend") {
  throw new Error('EMAIL_PROVIDER must be "console" or "resend"');
}

if (emailProvider === "resend" && !process.env.RESEND_API_KEY) {
  throw new Error(
    "RESEND_API_KEY is required when EMAIL_PROVIDER=resend"
  );
}

const port = numberEnv("PORT",4000);
if (port > 65535) {
  throw new Error("PORT must be between 1 and 65535");
}

function commaListEnv(name: string): string[] {
  return (process.env[name] ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

const migrationDatabaseUrl = required("DATABASE_URL");
const configuredAppDatabaseUrl =
  process.env.APP_DATABASE_URL?.trim() ?? "";

if (
  nodeEnv === "production" &&
  configuredAppDatabaseUrl.length === 0
) {
  throw new Error(
    "APP_DATABASE_URL is required in production and must use the least-privilege application database role"
  );
}

const runtimeDatabaseUrl =
  configuredAppDatabaseUrl.length > 0
    ? configuredAppDatabaseUrl
    : migrationDatabaseUrl;

if (nodeEnv === "production") {
  let appDatabaseUser: string;
  let migrationDatabaseUser: string;

  try {
    appDatabaseUser = new URL(runtimeDatabaseUrl).username;
    migrationDatabaseUser = new URL(
      migrationDatabaseUrl
    ).username;
  } catch {
    throw new Error(
      "DATABASE_URL and APP_DATABASE_URL must be valid PostgreSQL URLs"
    );
  }

  if (
    appDatabaseUser.length === 0 ||
    appDatabaseUser === migrationDatabaseUser
  ) {
    throw new Error(
      "APP_DATABASE_URL must use a separate least-privilege role from DATABASE_URL in production"
    );
  }
}

const metricsToken =
  process.env.METRICS_TOKEN?.trim() ?? "";

if (metricsToken.length > 0 && metricsToken.length < 16) {
  throw new Error(
    "METRICS_TOKEN must be at least 16 characters long when set"
  );
}

const ingestionWorkerConcurrency = Math.max(
  1,
  Math.floor(
    numberEnv("INGESTION_WORKER_CONCURRENCY", 2)
  )
);

export const config = Object.freeze({
  // App
  nodeEnv,
  isProduction: nodeEnv === "production",
  isTest: nodeEnv === "test",
  port,

  appBaseUrl: url("APP_BASE_URL"),
  corsOrigin: url("CORS_ORIGIN"),

  // Database
  // DATABASE_URL is the migrator/owner connection used by Prisma CLI.
  // APP_DATABASE_URL is the least-privilege runtime connection.
  databaseUrl: runtimeDatabaseUrl,
  migrationDatabaseUrl,
  redisUrl: required("REDIS_URL"),

  // Ops / metrics protection
  metricsToken,
  metricsAllowedIps: commaListEnv(
    "METRICS_ALLOWED_IPS"
  ),

  // Ops / readiness
  readinessTimeoutMs: positiveIntegerEnv(
    "READINESS_TIMEOUT_MS",
    1_500
  ),
  redisCommandTimeoutMs: positiveIntegerEnv(
    "REDIS_COMMAND_TIMEOUT_MS",
    1_000
  ),

  // Rate limits (chat/login/upload defaults match FEATURES.md)
  rateLimitEnabled: booleanEnv(
    "RATE_LIMIT_ENABLED",
    nodeEnv !== "test"
  ),
  rateLimits: {
    login: {
      limit: positiveIntegerEnv(
        "AUTH_LOGIN_RATE_LIMIT",
        5
      ),
      windowMs:
        positiveIntegerEnv(
          "AUTH_LOGIN_RATE_WINDOW_SECONDS",
          60
        ) * 1000,
    },
    authRecovery: {
      limit: positiveIntegerEnv(
        "AUTH_RECOVERY_RATE_LIMIT",
        10
      ),
      windowMs:
        positiveIntegerEnv(
          "AUTH_RECOVERY_RATE_WINDOW_SECONDS",
          900
        ) * 1000,
    },
    chat: {
      limit: positiveIntegerEnv(
        "CHAT_RATE_LIMIT",
        10
      ),
      windowMs:
        positiveIntegerEnv(
          "CHAT_RATE_WINDOW_SECONDS",
          60
        ) * 1000,
    },
    upload: {
      limit: positiveIntegerEnv(
        "UPLOAD_RATE_LIMIT",
        20
      ),
      windowMs:
        positiveIntegerEnv(
          "UPLOAD_RATE_WINDOW_SECONDS",
          3600
        ) * 1000,
    },
  },

  // Auth
  jwtSecret: secret("JWT_SECRET"),
  tokenPepper: secret("TOKEN_PEPPER"),

  accessTokenTtlSeconds: numberEnv(
    "ACCESS_TOKEN_TTL_SECONDS",
    900
  ),
  refreshTokenTtlDays: numberEnv("REFRESH_TOKEN_TTL_DAYS", 30),

  requireEmailVerification: booleanEnv(
    "REQUIRE_EMAIL_VERIFICATION",
    true
  ),

  emailVerificationTtlHours: numberEnv(
    "EMAIL_VERIFICATION_TTL_HOURS",
    24
  ),

  passwordResetTtlMinutes: numberEnv(
    "PASSWORD_RESET_TTL_MINUTES",
    30
  ),

  invitationTtlDays: numberEnv("INVITATION_TTL_DAYS", 7),

  // Email
  emailProvider,
  emailFrom: required("EMAIL_FROM"),
  resendApiKey: process.env.RESEND_API_KEY ?? "",

  // AI service
  aiServiceUrl: url("AI_SERVICE_URL"),
  aiServiceToken: process.env.AI_SERVICE_TOKEN ?? "",
  aiSearchTimeoutMs: numberEnv(
    "AI_SEARCH_TIMEOUT_MS",
    15_000
  ),
  aiChatTimeoutMs: numberEnv(
    "AI_CHAT_TIMEOUT_MS",
    60_000
  ),

  // Chat / conversations
  chatHistoryMessages: Math.max(
    0,
    Math.floor(numberEnv("CHAT_HISTORY_MESSAGES", 12))
  ),

  // Analytics / LLM cost estimation
  llmPriceTable: llmPriceTableEnv(
    "LLM_PRICE_TABLE_JSON"
  ),
  llmDefaultPrice: {
    inputPer1M: numberEnv(
      "LLM_DEFAULT_INPUT_PRICE_PER_1M",
      0
    ),
    outputPer1M: numberEnv(
      "LLM_DEFAULT_OUTPUT_PRICE_PER_1M",
      0
    ),
  },

  // Cookies
  refreshCookieName: "docutrace_refresh",
  refreshCookiePath: "/api/v1/auth",
  refreshCookieSecure: nodeEnv === "production",

  // Supabase Storage
  supabaseUrl: url("SUPABASE_URL"),
  supabaseServiceRoleKey: required("SUPABASE_SERVICE_ROLE_KEY"),
  supabaseStorageBucket:
    process.env.SUPABASE_STORAGE_BUCKET ?? "documents",
  maxUploadBytes: numberEnv(
    "MAX_UPLOAD_BYTES",
    25 * 1024 * 1024
  ),
  signedDownloadUrlTtlSeconds: numberEnv(
    "SIGNED_DOWNLOAD_URL_TTL_SECONDS",
    300
  ),

    // Document ingestion worker
  startDocumentWorker: booleanEnv(
    "START_DOCUMENT_WORKER",
    true
  ),
  ingestionWorkerConcurrency,
  aiIngestTimeoutMs: numberEnv(
    "AI_INGEST_TIMEOUT_MS",
    120_000
  ),
});

