import type { MetadataRoute } from "next";
import { PUBLIC_PATHS, publicUrls } from "@/app/public-metadata";
import { beforeYouAgreeEnabled, loadPublicConfig } from "@/config";
import { SUPPORTED_LOCALES } from "@/i18n/messages";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const { appBaseUrl } = loadPublicConfig();
  const enabled = beforeYouAgreeEnabled();
  const entries: MetadataRoute.Sitemap = [];

  for (const suffix of PUBLIC_PATHS) {
    if (!enabled && suffix.startsWith("/before-you-agree")) continue;
    const languages = publicUrls(appBaseUrl, suffix);
    for (const locale of SUPPORTED_LOCALES) {
      entries.push({
        url: languages[locale],
        changeFrequency: "weekly",
        priority: suffix === "" ? 1.0 : 0.8,
        alternates: { languages },
      });
    }
  }

  return entries;
}
