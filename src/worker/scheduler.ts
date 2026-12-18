import type { AppConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { runPersistentMonitorCycle } from "@/worker/persistent-cycle";
import { cycleIncomplete } from "@/worker/run-monitors";

export async function runConfiguredCycle(
  config: AppConfig,
  refreshActive = false,
) {
  if (config.demoMode)
    throw new Error("Scheduled monitoring is disabled in demo mode.");
  return runPersistentMonitorCycle(getRuntimePostgresRepository(), config, {
    refreshActive,
  });
}

// Schedule from completion to avoid overlapping cycles on a slow site.
export function startScheduler(config: AppConfig, intervalMs: number) {
  const run = async () => {
    try {
      const result = await runConfiguredCycle(config);
      if (cycleIncomplete(result)) {
        console.error("Monitoring cycle incomplete.", {
          errors: result.errors.length,
          deliveryFailures: result.delivery.failed,
          incompleteCaptures: result.preservedBaselines,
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
