import { loadConfig } from "@/config";
import { createDbPool } from "@/db/pool";
import { PostgresRepository } from "@/db/repository";

declare global {
  var __silentdiffPostgresRepositoryV1: PostgresRepository | undefined;
}

export function getRuntimePostgresRepository(): PostgresRepository {
  const config = loadConfig();
  if (config.demoMode) {
    throw new Error(
      "The PostgreSQL repository is unavailable while SILENTDIFF_DEMO_MODE is enabled.",
    );
  }

  if (!globalThis.__silentdiffPostgresRepositoryV1) {
    globalThis.__silentdiffPostgresRepositoryV1 = new PostgresRepository(
      createDbPool(config.databaseUrl),
      config.enforcedLimits,
    );
  }
  return globalThis.__silentdiffPostgresRepositoryV1;
}
