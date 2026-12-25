import { observatoryPath, regionalId } from "@/domain/observatory-path";
import { z } from "zod";
import type { Locale } from "@/i18n/messages";
import {
  cataloguePath,
  catalogueRegion,
  catalogueSelection,
  discoveryCategories,
  directPath,
} from "@/domain/discovery";
import { validateAndNormalizePublicUrl } from "@/domain/url";
import {
  parseWatchSelection,
  isOfferId,
  isQuestionId,
  isReadingIntent,
} from "@/domain/before-you-agree";

export function isWorkspaceTab(tab: unknown) {
  return (
    tab === "changes" ||
    tab === "profile" ||
    tab === "before-you-agree" ||
    tab === "guide" ||
    tab === "follow"
  );
}

// Rebuild the handful of supported in-app paths. Never forward a supplied URL verbatim.
export function authDestination(raw: unknown, locale: Locale): string | null {
  if (
    typeof raw !== "string" ||
    raw.length > 1024 ||
    /\p{Cc}/u.test(raw) ||
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.includes("\\")
  )
    return null;
  const url = new URL(raw, "https://silentdiff.example");
  if (url.pathname === observatoryPath(locale)) {
    const alerts = url.searchParams.getAll("alert");
    if (!alerts.length) return observatoryPath(locale);
    const id = regionalId(alerts[0]);
    return id && alerts.length === 1 ? observatoryPath(locale, id) : null;
  }
  if (url.pathname === `/${locale}/app`) {
    const tab = url.searchParams.get("tab");
    return isWorkspaceTab(tab) ? `/${locale}/app?tab=${tab}` : `/${locale}/app`;
  }
  if (url.pathname === "/api/auth/verify-email") {
    const token = url.searchParams.get("token");
    return token && /^[a-zA-Z0-9_-]{1,256}$/.test(token)
      ? `/api/auth/verify-email?token=${token}&locale=${locale}`
      : null;
  }
  const prefix = `/${locale}/app/changes/`;
  if (url.pathname.startsWith(prefix)) {
    const id = url.pathname.slice(prefix.length);
    return z.string().uuid().safeParse(id).success ? prefix + id : null;
  }
  if (
    url.pathname === `/${locale}/before-you-agree` ||
    url.pathname === `/${locale}/app/before-you-agree`
  ) {
    return url.pathname;
  }
  if (url.pathname === `/${locale}/before-you-agree/atelier-lumen`) {
    const query = new URLSearchParams();
    const offer = url.searchParams.get("offer");
    const intent = url.searchParams.get("intent");
    const question = url.searchParams.get("question");
    const watch = url.searchParams.get("watch");
    if (offer) {
      if (!isOfferId(offer)) return null;
      query.set("offer", offer);
    }
    if (intent) {
      if (!isReadingIntent(intent)) return null;
      query.set("intent", intent);
    }
    if (question) {
      if (!isQuestionId(question)) return null;
      query.set("question", question);
    }
    if (watch) {
      const ids = parseWatchSelection(watch);
      if (!ids.length) return null;
      query.set("watch", ids.join(","));
    }
    const suffix = query.size ? `?${query}` : "";
    return `${url.pathname}${suffix}`;
  }
  if (url.pathname === `/${locale}`) {
    if (url.searchParams.get("direct") === "1") return directPath(locale);
    const domain = url.searchParams.get("company");
    if (!domain) return null;
    try {
      const { hostname } = validateAndNormalizePublicUrl(`https://${domain}`);
      if (hostname !== domain.toLowerCase()) return null;
      return cataloguePath(
        locale,
        hostname,
        discoveryCategories(url.searchParams.get("categories"), 3),
        catalogueSelection(url.searchParams.get("selected")),
        catalogueRegion(url.searchParams.get("region")),
      );
    } catch {
      return null;
    }
  }
  return null;
}
