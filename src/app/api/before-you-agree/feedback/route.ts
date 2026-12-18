import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { reviewFeedback } from "@/application/before-you-agree";
import { buildPublicRedirectUrl } from "@/application/http";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { isOfferId } from "@/domain/before-you-agree";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const config = loadConfig();
  if (!config.flags.enableBeforeYouAgree)
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (request.headers.get("origin") !== config.appBaseUrl)
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const form = await request.formData().catch(() => null);
  const locale = form?.get("locale") === "fr" ? "fr" : "en";
  const offerRaw = form?.get("offer");
  const offer =
    typeof offerRaw === "string" && isOfferId(offerRaw)
      ? offerRaw
      : "lumen-plus";
  const back = `/${locale}/before-you-agree/atelier-lumen?offer=${offer}&feedback=`;
  const actor = createHash("sha256")
    .update(request.headers.get("user-agent") ?? "anonymous")
    .digest("hex")
    .slice(0, 20);
  const reviewed = reviewFeedback({
    message: form?.get("message"),
    slug: form?.get("slug"),
    questionId: form?.get("question"),
    locale: form?.get("locale"),
    actorKey: actor,
    now: Date.now(),
  });
  if (!reviewed.ok) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(`${back}rejected#bya-report`),
      303,
    );
  }
  if (!config.demoMode) {
    try {
      await getRuntimePostgresRepository().insertClauseFeedback({
        locale: reviewed.locale,
        companySlug: reviewed.slug,
        questionId: reviewed.questionId,
        message: reviewed.message,
      });
    } catch {
      console.error("Clause feedback could not be stored.");
      return NextResponse.redirect(
        buildPublicRedirectUrl(`${back}rejected#bya-report`),
        303,
      );
    }
  }
  return NextResponse.redirect(
    buildPublicRedirectUrl(`${back}stored#bya-report`),
    303,
  );
}
