import type { AppConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { runPersistentMonitorCycle } from "@/worker/persistent-cycle";

export async function runConfiguredCycle(config: AppConfig) {
  if (config.demoMode)
    throw new Error("Scheduled monitoring is disabled in demo mode.");
  return runPersistentMonitorCycle(getRuntimePostgresRepository(), config);
}

// Schedule from completion to avoid overlapping cycles on a slow site.
export function startScheduler(config: AppConfig, intervalMs: number) {
  const run = async () => {
    try {
      const result = await runConfiguredCycle(config);
      if (result.errors.length || result.delivery.failed) {
        console.error("Monitoring cycle incomplete.", {
          errors: result.errors.length,
          deliveryFailures: result.delivery.failed,
        });
      }
    } catch {
      console.error(
        "Monitoring cycle failed. The next scheduled cycle will retry pending work.",
      );
    } finally {
      timer = setTimeout(run, intervalMs);
    }
  };
  let timer = setTimeout(run, 1000);
  return () => clearTimeout(timer);
}
