import { NextResponse } from "next/server";
import { loadConfig } from "@/config";
import { createCronRunMonitorsHandler } from "@/worker/run-monitors";
import { runConfiguredCycle } from "@/worker/scheduler";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const config = loadConfig();
  const handler = createCronRunMonitorsHandler({
    cronSecret: config.cronSecret ?? "",
    runCycle: (refreshActive) => runConfiguredCycle(config, refreshActive),
  });
  try {
    const result = await handler(request);
    return NextResponse.json(result.body, { status: result.status });
  } catch {
    return NextResponse.json(
      { ok: false, error: "MONITOR_CYCLE_FAILED" },
      { status: 503 },
    );
  }
}
