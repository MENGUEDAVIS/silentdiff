import { NextResponse } from "next/server";
import { buildPublicRedirectUrl } from "@/application/http";
import {
  parseWatchSelection,
  watchTarget,
} from "@/application/before-you-agree";
import { requestSession } from "@/application/request-session";
import {
  addUserSubscription,
  listUserSubscriptions,
} from "@/application/runtime-state";
import { loadConfig } from "@/config";
import {
  isOfferId,
  isReadingIntent,
  isQuestionId,
} from "@/domain/before-you-agree";
import type { Locale } from "@/i18n/messages";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const config = loadConfig();
  if (!config.flags.enableBeforeYouAgree) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  if (request.headers.get("origin") !== config.appBaseUrl) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const form = await request.formData().catch(() => null);
  const locale = form?.get("locale");
  const safeLocale: Locale | null =
    locale === "fr" || locale === "en" ? locale : null;
  const offer = form?.get("offer");
  if (!form || !safeLocale || typeof offer !== "string" || !isOfferId(offer)) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }
  const back = `/${safeLocale}/before-you-agree/atelier-lumen?offer=${offer}`;
  if (!config.demoMode) {
    return NextResponse.redirect(buildPublicRedirectUrl(back), 303);
  }
  const selected = parseWatchSelection(
    form
      .getAll("document")
      .filter((value): value is string => typeof value === "string")
      .join(","),
  );
  if (!selected.length) {
    return NextResponse.redirect(buildPublicRedirectUrl(back), 303);
  }
  const query = new URLSearchParams({ offer });
  const intent = form.get("intent");
  const question = form.get("question");
  if (typeof intent === "string" && isReadingIntent(intent))
    query.set("intent", intent);
  if (typeof question === "string" && isQuestionId(question))
    query.set("question", question);
  query.set("watch", selected.join(","));
  const targetPath =
    "/" + safeLocale + "/before-you-agree/atelier-lumen?" + query;
  const session = await requestSession(config, { request, checkAccount: true });
  if (!session) {
    const login = buildPublicRedirectUrl("/" + safeLocale + "/login");
    login.searchParams.set("next", targetPath);
    return NextResponse.redirect(login, 303);
  }
  if (session.role !== "user")
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const resume = () =>
    NextResponse.redirect(
      buildPublicRedirectUrl(targetPath + "#bya-watch"),
      303,
    );
  // The consent step can be open in another tab while the reader signs in.
  if (form.get("action") !== "confirm") return resume();
  const existing = new Set(
    listUserSubscriptions(session.userId)
      .filter((item) => item.status === "active" || item.status === "expiring")
      .map((item) => item.sourceUrl),
  );
  for (const id of selected) {
    const target = watchTarget(safeLocale, id);
    if (existing.has(target.url)) continue;
    const created = addUserSubscription({
      userId: session.userId,
      companyName: "Atelier Lumen",
      domain: "atelier-lumen.example",
      documentTitle: target.title,
      category: target.category,
      sourceUrl: target.url,
    });
    if (created) {
      existing.add(target.url);
    }
  }
  return resume();
}
