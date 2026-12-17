import { ConfigError } from "@/config";

export function testDatabaseUrl(
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  if (env.NODE_ENV !== "test" || !env.SILENTDIFF_TEST_DATABASE_URL) return;
  const url = new URL(env.SILENTDIFF_TEST_DATABASE_URL);
  if (
    url.protocol !== "postgres:" ||
    url.hostname !== "127.0.0.1" ||
    url.pathname !== "/silentdiff_test" ||
    url.search ||
    url.hash
  ) {
    throw new ConfigError(
      "PostgreSQL integration tests require the local silentdiff_test database.",
    );
  }
  return url.href;
}
