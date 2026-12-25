import { getRuntimePostgresRepository } from "@/db/runtime";
import { weeklyTipsPreference } from "@/application/weekly-tips";
import { z } from "zod";
import { readCookieFromRequest } from "@/application/auth";
import { readingProfiles } from "@/application/reading-profile";
import { requestSession } from "@/application/request-session";
import { savedAnswers } from "@/application/saved-answers";
import { listSubscriptionsForUser } from "@/application/subscription-view";
import { getUserAuthStore } from "@/application/user-auth-store";
import { loadConfig } from "@/config";

export async function GET(request: Request) {
  const config = loadConfig();
  const headers = { "Cache-Control": "private, no-store" };
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (
    (origin && origin !== config.appBaseUrl) ||
    (site && site !== "same-origin" && site !== "none")
  )
    return new Response(null, { status: 403, headers });
  const session = await requestSession(config, { request, checkAccount: true });
  if (session?.role !== "user")
    return new Response(null, { status: 401, headers });
  const id = session.userId;
  const user = await getUserAuthStore().getUserProfile(id);
  if (!user || user.email !== session.email)
    return new Response(null, { status: 401, headers });
  const browser = z
    .uuid()
    .safeParse(readCookieFromRequest(request, "sd_bya")).data;
  const [preferences, watches, answers, weeklyTips, regionalAlerts, footprint] =
    await Promise.all([
      readingProfiles(config, browser).get(id),
      listSubscriptionsForUser(id, config),
      savedAnswers(config, id, browser).exportAll(),
      weeklyTipsPreference(config, id),
      config.demoMode
        ? []
        : getRuntimePostgresRepository().library.alerts.preferences(id),
      config.demoMode
        ? null
        : getRuntimePostgresRepository().footprints.get(id),
    ]);
  const {
    displayName,
    email,
    emailVerifiedAt,
    googleLinked,
    emailAlertsEnabled,
    alertLanguage,
  } = user;
  return Response.json(
    {
      profile: {
        displayName,
        email,
        emailVerifiedAt,
        googleLinked,
        emailAlertsEnabled,
        alertLanguage,
      },
      weeklyTips,
      regionalAlerts,
      footprint: footprint
        ? { products: footprint.products, savedAt: footprint.savedAt }
        : null,
      preferences,
      subscriptions: watches.map(
        ({
          companyName,
          documentTitle,
          sourceUrl,
          category,
          status,
          expiresAt,
          lastCheckedAt,
        }) => ({
          companyName,
          documentTitle,
          sourceUrl,
          category,
          status,
          expiresAt,
          lastCheckedAt,
        }),
      ),
      answers,
    },
    {
      headers: {
        ...headers,
        "Content-Disposition": 'attachment; filename="silentdiff-data.json"',
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
