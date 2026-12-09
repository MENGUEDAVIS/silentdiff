import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import { listUserSubscriptions } from "@/application/runtime-state";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { toLiveSubscription } from "@/application/subscription-view";
import { assessCaptureQuality } from "@/domain/capture-quality";
import { UnsafeUrlError } from "@/domain/url";
import { fetchPublicDocumentSafely } from "@/worker/run-monitors";

const CheckSubSchema = z.object({
  id: z.string().min(1),
});

/**
 * Live on-demand check action tool for a user's watched page.
 * Strictly isolated to `role === "user"` and SSRF-protected via fetchPublicDocumentSafely.
 */
export async function POST(request: Request) {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const config = loadConfig();
  const session = verifySessionToken(
    rawToken,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );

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

  const sub = config.demoMode
    ? listUserSubscriptions(session.userId).find((s) => s.id === parsed.data.id)
    : (
        await getRuntimePostgresRepository().listUserSubscriptions(
          session.userId,
        )
      )
        .map(toLiveSubscription)
        .find((s) => s.id === parsed.data.id);
  if (!sub) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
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
