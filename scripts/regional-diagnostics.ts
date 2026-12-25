import { readFileSync } from "node:fs";
import { loadConfig } from "../src/config";
import { createDbPool } from "../src/db/pool";
import { cameroon } from "../src/data/cameroon";

async function inspectRegional() {
  const db = createDbPool(loadConfig().databaseUrl);
  try {
    const result = await db.withTransaction(async (tx) => {
      await tx.query("SET TRANSACTION READ ONLY");
      await tx.query("SET LOCAL statement_timeout = '5s'");
      return tx.query<{ ordinal: number }>(
        readFileSync("scripts/regional-diagnostics.sql", "utf8"),
        [cameroon.map(({ url }) => url)],
      );
    });
    console.table(
      cameroon.map(({ id }, index) => {
        const row = result.rows.find((r) => r.ordinal === index + 1);
        return { id, enabled: !!row, ...row };
      }),
    );
  } finally {
    await db.end();
  }
}
inspectRegional().catch(() => {
  throw new Error(
    "Regional diagnostics unavailable. Check configuration, network and migration 0028.",
  );
});
