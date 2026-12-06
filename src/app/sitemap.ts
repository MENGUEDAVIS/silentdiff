import type { MetadataRoute } from "next";
import { loadPublicConfig } from "@/config";

const PUBLIC_PATHS = ["", "/companies", "/docs"] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const { appBaseUrl } = loadPublicConfig();
  const entries: MetadataRoute.Sitemap = [];

  for (const suffix of PUBLIC_PATHS) {
    for (const locale of ["en", "fr"] as const) {
      entries.push({
        url: `${appBaseUrl}/${locale}${suffix}`,
        lastModified: new Date("2026-12-06T00:00:00Z"),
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
