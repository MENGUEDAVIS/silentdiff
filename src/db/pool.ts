import { performance } from "node:perf_hooks";
import {
  Pool,
  type PoolClient,
  type PoolConfig,
  type QueryResultRow,
} from "pg";
import { z } from "zod";

const DatabaseUrlSchema = z
  .string()
  .trim()
  .min(1, "databaseUrl must be a non-empty string");

export interface DbQueryResult<Row extends QueryResultRow = QueryResultRow> {
  readonly rows: readonly Row[];
  readonly rowCount: number | null;
}

export interface DbQueryClient {
  query<Row extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: readonly unknown[],
  ): Promise<DbQueryResult<Row>>;
}

export interface DbTransactionClient extends DbQueryClient {
  release(discard?: boolean): void;
}

export interface DbPool extends DbQueryClient {
  connect(): Promise<DbTransactionClient>;
  end(): Promise<void>;
  withTransaction<T>(fn: (client: DbQueryClient) => Promise<T>): Promise<T>;
}

export async function runTransaction<T>(
  client: DbQueryClient,
  fn: (tx: DbQueryClient) => Promise<T>,
): Promise<T> {
  await client.query("BEGIN");
  try {
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        "Transaction and rollback both failed.",
      );
    }
    throw error;
  }
}

export interface DbPoolOptions {
  readonly max?: number;
  readonly idleTimeoutMillis?: number;
  readonly connectionTimeoutMillis?: number;
}

export interface DatabaseHealthResult {
  readonly ok: boolean;
  readonly latencyMs: number;
  readonly error?: string;
}

/**
 * Wraps a node-postgres Pool with typed, read-only parameter arrays
 * and a safe transaction helper.
 */
export function createDbPool(
  databaseUrl: string,
  options: DbPoolOptions = {},
): DbPool {
  const parsedUrl = DatabaseUrlSchema.parse(databaseUrl);

  const poolConfig: PoolConfig = {
    connectionString: parsedUrl,
    max: options.max ?? 10,
    idleTimeoutMillis: options.idleTimeoutMillis ?? 30_000,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 5_000,
  };

  const pool = new Pool(poolConfig);

  const wrapClient = (client: PoolClient): DbTransactionClient => ({
    async query<Row extends QueryResultRow = QueryResultRow>(
      text: string,
      values?: readonly unknown[],
    ): Promise<DbQueryResult<Row>> {
      const result = values
        ? await client.query<Row>(text, [...values])
        : await client.query<Row>(text);
      return {
        rows: result.rows,
        rowCount: result.rowCount,
      };
    },
    release(discard): void {
      client.release(discard);
    },
  });

  return {
    async query<Row extends QueryResultRow = QueryResultRow>(
      text: string,
      values?: readonly unknown[],
    ): Promise<DbQueryResult<Row>> {
      const result = values
        ? await pool.query<Row>(text, [...values])
        : await pool.query<Row>(text);
      return {
        rows: result.rows,
        rowCount: result.rowCount,
      };
    },

    async connect(): Promise<DbTransactionClient> {
      const client = await pool.connect();
      return wrapClient(client);
    },

    async end(): Promise<void> {
      await pool.end();
    },

    async withTransaction<T>(
      fn: (client: DbQueryClient) => Promise<T>,
    ): Promise<T> {
      const client = await pool.connect();
      const wrapped = wrapClient(client);
      try {
        return await runTransaction(wrapped, fn);
      } finally {
        wrapped.release();
      }
    },
  };
}

/**
 * Performs a lightweight PostgreSQL connectivity probe (`SELECT 1`) and
 * measures round-trip latency without leaking connections.
 */
export async function checkDatabaseHealth(
  databaseUrl: string,
): Promise<DatabaseHealthResult> {
  const startedAt = performance.now();
  const parsed = DatabaseUrlSchema.safeParse(databaseUrl);
  if (!parsed.success) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - startedAt),
      error: "Invalid or empty database URL.",
    };
  }

  const pool = createDbPool(parsed.data, {
    max: 1,
    connectionTimeoutMillis: 3_000,
    idleTimeoutMillis: 1_000,
  });

  try {
    await pool.query<{ ok: number }>("SELECT 1 AS ok");
    return {
      ok: true,
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
    };
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Unknown database error";
    return {
      ok: false,
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
      error: message,
    };
  } finally {
    await pool.end().catch(() => undefined);
  }
}
