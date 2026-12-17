import type { MetadataRoute } from "next";
import { loadPublicConfig } from "@/config";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const config = loadPublicConfig();
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/en",
          "/fr",
          "/en/companies",
          "/fr/companies",
          "/en/docs",
          "/fr/docs",
        ],
        disallow: [
          "/en/app",
          "/fr/app",
          "/app",
          "/api/",
          "/en/login",
          "/fr/login",
        ],
      },
    ],
    sitemap: `${config.appBaseUrl}/sitemap.xml`,
  };
}
