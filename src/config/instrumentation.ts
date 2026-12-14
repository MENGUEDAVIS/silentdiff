import { loadConfig, literalFlag } from "@/config";

export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    literalFlag("SILENTDIFF_RUN_WORKER", process.env.SILENTDIFF_RUN_WORKER)
  ) {
    const config = loadConfig();
    if (config.demoMode) return;
    const { startScheduler } = await import("@/worker/scheduler");
    startScheduler(config, 300_000);
  }
}
