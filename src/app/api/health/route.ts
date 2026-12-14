import { releaseRevision } from "@/config";
import { NextResponse } from "next/server";

/**
 * Public liveness healthcheck endpoint for container orchestrators and reverse proxies.
 * Never exposes secrets or internal diagnostics.
 */
export async function GET() {
  const revision = releaseRevision();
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
        ...(revision ? { "X-SilentDiff-Revision": revision } : {}),
      },
    },
  );
}
