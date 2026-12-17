import { NextResponse } from "next/server";
import { z } from "zod";
import { requestSession } from "@/application/request-session";
import { loadConfig } from "@/config";
import { assessCaptureQuality } from "@/domain/capture-quality";
import { UnsafeUrlError } from "@/domain/url";
import { fetchPublicDocumentSafely } from "@/worker/run-monitors";

import { getRuntimePostgresRepository } from "@/db/runtime";
import { listSubscriptionsForUser } from "@/application/subscription-view";
import { checkSource } from "@/application/check-source";
import { deliverPendingChanges } from "@/application/deliver-changes";
const CheckSubSchema = z.object({
  id: z.string().min(1),
});

/**
 * Live on-demand check action tool for a user's watched page.
 * Strictly isolated to `role === "user"` and SSRF-protected via fetchPublicDocumentSafely.
 */
export async function POST(request: Request) {
  const config = loadConfig();
  const session = await requestSession(config, { request, checkAccount: true });
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (session.role !== "user") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = CheckSubSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }

  try {
    const sub = (await listSubscriptionsForUser(session.userId, config)).find(
      (item) => item.id === parsed.data.id,
    );
    if (!sub) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (config.demoMode) {
      if (
        sub.monitoringStatus === "paused" ||
        (sub.status !== "active" && sub.status !== "expiring")
      )
        return NextResponse.json(
          { error: "MONITOR_INACTIVE" },
          { status: 409 },
        );
      return NextResponse.json({
        ok: true,
        simulated: true,
        subscriptionId: sub.id,
        status: "no_change",
      });
    }
    const repository = getRuntimePostgresRepository();
    const result = await checkSource(repository, config, sub.sharedSourceId, {
      trigger: "manual",
      userId: session.userId,
    });
    if (!result)
      return NextResponse.json({ error: "MONITOR_INACTIVE" }, { status: 409 });
    if (result.status === "preserved_baseline") {
      return NextResponse.json(
        {
          ok: false,
          error: "INCOMPLETE_CAPTURE",
          quality: result.quality,
          httpStatus: result.httpStatus,
        },
        { status: 502 },
      );
    }
    if (result.status === "change_detected")
      await deliverPendingChanges(repository, config, {
        sourceId: sub.sharedSourceId,
      });
    return NextResponse.json({ ok: true, subscriptionId: sub.id, ...result });
  } catch {
    return NextResponse.json({ error: "CHECK_FAILED" }, { status: 503 });
  }

  let fetched;
  try {
    fetched = await fetchPublicDocumentSafely(sub.sourceUrl);
  } catch (err) {
    if (err instanceof UnsafeUrlError) {
      return NextResponse.json({ error: err.code }, { status: 422 });
    }
    throw err;
  }
  const assessment = assessCaptureQuality({
    httpStatus: fetched.httpStatus,
    rawHtml: fetched.rawHtml,
    extractedText: fetched.extractedText,
    provenance: "live_raw_html",
  });

  return NextResponse.json({
    ok: assessment.quality === "complete_capture",
    subscriptionId: sub.id,
    httpStatus: fetched.httpStatus,
    quality: assessment.quality,
    extractedChars: fetched.extractedText.length,
    checkedAtIso: new Date().toISOString(),
    diagnostics: assessment.diagnostics,
  });
}
