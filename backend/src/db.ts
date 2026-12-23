import { AsyncLocalStorage } from "node:async_hooks";

import { Prisma, PrismaClient } from "@prisma/client";

import { config } from "./config";

type TransactionHooks = {
  tx: Prisma.TransactionClient;
  afterCommit: Array<() => Promise<void> | void>;
  onRollback: Array<() => Promise<void> | void>;
};

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

/**
 * Runtime Prisma root client.
 *
 * Migrations/seed may use the owner/migrator URL, but the HTTP server and
 * worker always connect with the least-privilege runtime role
 * (`APP_DATABASE_URL`) when it is configured.
 */
const rootPrisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: {
      db: {
        url: config.databaseUrl,
      },
    },
    log: config.isProduction ? ["error"] : ["warn", "error"],
  });

if (!config.isProduction) {
  globalForPrisma.prisma = rootPrisma;
}

/**
 * Request/operation scoped transaction context.
 *
 * Repositories import the exported `prisma` proxy and keep their existing
 * code. When a request/operation runs inside `withTransaction`, every query
 * made through that proxy automatically joins the same DB transaction.
 */
const transactionStorage =
  new AsyncLocalStorage<TransactionHooks>();

function runAfterCommitHooks(
  hooks: TransactionHooks
): Promise<void> {
  return (async () => {
    for (const hook of hooks.afterCommit) {
      await hook();
    }
  })();
}

async function runRollbackHooks(
  hooks: TransactionHooks
): Promise<void> {
  for (const hook of hooks.onRollback) {
    try {
      await hook();
    } catch (error) {
      console.error(
        "transaction rollback cleanup failed",
        error
      );
    }
  }
}

async function runRootTransaction<T>(
  operation: (
    tx: Prisma.TransactionClient
  ) => Promise<T>
): Promise<T> {
  const existing = transactionStorage.getStore();

  if (existing) {
    // Nested call: join the outer transaction. This keeps repository-level
    // transactions composable with request-level mutation+audit transactions.
    return operation(existing.tx);
  }

  let hooks: TransactionHooks | undefined;
  let result: T;

  try {
    result = await rootPrisma.$transaction(
      async (tx) => {
        hooks = {
          tx,
          afterCommit: [],
          onRollback: [],
        };

        return transactionStorage.run(
          hooks,
          () => operation(tx)
        );
      },
      {
        maxWait: 5_000,
        timeout: 30_000,
      }
    );
  } catch (error) {
    if (hooks) {
      await runRollbackHooks(hooks);
    }
    throw error;
  }

  // Hooks run only after the DB transaction has committed. External side
  // effects (email, BullMQ enqueue) are scheduled here so a rollback never
  // emits them.
  if (hooks) {
    await runAfterCommitHooks(hooks);
  }

  return result;
}

const transactionOverride = (
  ...args: unknown[]
): Promise<unknown> => {
  const existing = transactionStorage.getStore();

  if (existing) {
    const first = args[0];

    if (typeof first === "function") {
      return Promise.resolve(
        (first as (tx: Prisma.TransactionClient) => unknown)(
          existing.tx
        )
      );
    }

    if (Array.isArray(first)) {
      return (async () => {
        const results: unknown[] = [];
        for (const operation of first) {
          results.push(await operation);
        }
        return results;
      })();
    }

    return Promise.reject(
      new Error(
        "Unsupported nested Prisma transaction form"
      )
    );
  }

  return (rootPrisma.$transaction as (...a: unknown[]) => Promise<unknown>)(
    ...args
  );
};

export const prisma = new Proxy(rootPrisma, {
  get(target, property, _receiver) {
    if (property === "$transaction") {
      return transactionOverride;
    }

    const client =
      transactionStorage.getStore()?.tx ?? target;
    const value = Reflect.get(
      client,
      property,
      client
    );

    if (typeof value === "function") {
      return value.bind(client);
    }

    return value;
  },
}) as PrismaClient;

/**
 * Run a unit of work inside a single Prisma transaction. If already inside
 * a transaction, joins it instead of starting a nested one.
 */
export async function withTransaction<T>(
  operation: (
    tx: Prisma.TransactionClient
  ) => Promise<T>
): Promise<T> {
  return runRootTransaction(operation);
}

/**
 * Register a side effect (email, queue enqueue) that must run only after the
 * surrounding transaction commits. Outside a transaction it runs immediately.
 */
export async function afterCommit(
  task: () => Promise<void> | void
): Promise<void> {
  const existing = transactionStorage.getStore();

  if (existing) {
    existing.afterCommit.push(task);
    return;
  }

  await task();
}

/**
 * Register cleanup for external resources created before a transaction
 * commits (for example a Supabase Storage object). Runs only on rollback.
 */
export function onRollback(
  task: () => Promise<void> | void
): void {
  const existing = transactionStorage.getStore();

  if (existing) {
    existing.onRollback.push(task);
  }
}
