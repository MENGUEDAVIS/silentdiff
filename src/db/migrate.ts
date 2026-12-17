import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { loadConfig } from "@/config";
import { importPopularSources } from "@/application/popular-catalogue";
import { POPULAR_SOURCES } from "@/data/popular-sources";
import { createDbPool } from "@/db/pool";
import { PostgresRepository } from "@/db/repository";

export async function runMigrations(databaseUrl: string): Promise<string[]> {
  const pool = new Pool({ connectionString: databaseUrl });
  const applied: string[] = [];

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const migrationsDir = path.resolve(process.cwd(), "src/db/migrations");
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock($1)", [847219630]);
        const existing = await client.query<{ version: string }>(
          "SELECT version FROM schema_migrations WHERE version = $1",
          [file],
        );
        if (existing.rows.length > 0) {
          await client.query("COMMIT");
          continue;
        }

        const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (version) VALUES ($1)",
          [file],
        );
        await client.query("COMMIT");
        applied.push(file);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    }
  } finally {
    await pool.end();
  }

  return applied;
}

if (require.main === module) {
  const cfg = loadConfig();
  runMigrations(cfg.databaseUrl)
    .then(async (list) => {
      console.log(
        list.length
          ? `Applied migrations: ${list.join(", ")}`
          : "All migrations already applied.",
      );
      if (cfg.demoMode || !cfg.flags.importPopularSources) return;
      const pool = createDbPool(cfg.databaseUrl);
      try {
        const repository = new PostgresRepository(pool);
        const inserted = await importPopularSources(repository);
        if (inserted === null) throw new Error("Invalid catalogue selection.");
        const listed = await repository.listCatalogueEntries(
          POPULAR_SOURCES.map((page) => page.sourceUrl),
        );
        console.log(
          `Popular catalogue: ${inserted} added, ${listed.filter((page) => !page.pausedByAdmin).length} published, ${POPULAR_SOURCES.length} available.`,
        );
      } finally {
        await pool.end();
      }
    })
    .catch((err: unknown) => {
      console.error("Migration failed:", err);
      process.exit(1);
    });
}
