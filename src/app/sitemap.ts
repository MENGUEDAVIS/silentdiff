import type { MetadataRoute } from "next";
import { loadPublicConfig } from "@/config";

const PUBLIC_PATHS = ["", "/companies", "/docs"] as const;

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const { appBaseUrl } = loadPublicConfig();
  const entries: MetadataRoute.Sitemap = [];

  for (const suffix of PUBLIC_PATHS) {
    for (const locale of ["en", "fr"] as const) {
      entries.push({
        url: `${appBaseUrl}/${locale}${suffix}`,
        changeFrequency: "weekly",
        priority: suffix === "" ? 1.0 : 0.8,
        alternates: {
          languages: {
            en: `${appBaseUrl}/en${suffix}`,
            fr: `${appBaseUrl}/fr${suffix}`,
          },
        },
      });
    }
  }

  return entries;
}
