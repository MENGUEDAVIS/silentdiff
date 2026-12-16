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
  if (url.pathname === `/${locale}/app`) {
    const tab = url.searchParams.get("tab");
    return tab === "changes" || tab === "profile"
      ? `/${locale}/app?tab=${tab}`
      : `/${locale}/app`;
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
