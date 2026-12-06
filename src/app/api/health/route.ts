import { NextResponse } from "next/server";

/**
 * Public liveness healthcheck endpoint for container orchestrators and reverse proxies.
 * Never exposes secrets, configuration values, or internal diagnostics.
 */
export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      timestamp: new Date().toISOString(),
      service: "silentdiff",
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
