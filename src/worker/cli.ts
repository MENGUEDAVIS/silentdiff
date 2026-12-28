import { loadConfig } from "@/config";
import { createDbPool } from "@/db/pool";
import { PostgresRepository } from "@/db/repository";
import { runPersistentMonitorCycle } from "@/worker/persistent-cycle";
import { cycleIncomplete, parseWorkerCliArgs } from "@/worker/run-monitors";
import { startScheduler } from "@/worker/scheduler";

async function runCli() {
  const config = loadConfig();
  if (config.demoMode)
    throw new Error("Scheduled monitoring requires PostgreSQL.");
  const args = parseWorkerCliArgs(process.argv.slice(2));
  if (args.mode === "interval") {
    startScheduler(config, args.intervalMs);
    return;
  }
  const db = createDbPool(config.databaseUrl);
  try {
    const report = await runPersistentMonitorCycle(
      new PostgresRepository(db, config.enforcedLimits),
      config,
    );
    process.stdout.write(
      `${JSON.stringify({ ...report, errors: report.errors.length })}\n`,
    );
    if (cycleIncomplete(report)) process.exitCode = 1;
  } finally {
    await db.end();
  }
}
void runCli().catch(() => {
  console.error(
    "Monitor worker could not run. Check the database and runtime configuration.",
  );
  process.exitCode = 1;
});
