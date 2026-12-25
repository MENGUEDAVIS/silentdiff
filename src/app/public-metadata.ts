import { observatoryPath } from "@/domain/observatory-path";
import type { Metadata } from "next";
import { loadPublicConfig } from "@/config";
import { LEGAL_PAGES } from "@/i18n/legal";
import { MESSAGES, type Locale } from "@/i18n/messages";

export const PUBLIC_PATHS = [
  "",
  "/companies",
  "/footprint",
  "/cameroon",
  "/docs",
  "/before-you-agree",
  "/before-you-agree/atelier-lumen",
  ...LEGAL_PAGES.map((page) => `/${page}` as const),
] as const;

type PublicPath = (typeof PUBLIC_PATHS)[number];

export function publicUrls(origin: string, path: PublicPath) {
  if (path === "/cameroon")
    return {
      fr: origin + observatoryPath("fr"),
      en: origin + observatoryPath("en"),
    };
  return { en: `${origin}/en${path}`, fr: `${origin}/fr${path}` };
}

export function publicMetadata({
  locale,
  path,
  title,
  description,
}: {
  locale: Locale;
  path: PublicPath;
  title: string;
  description: string;
}): Metadata {
  const { appBaseUrl } = loadPublicConfig();
  const urls = publicUrls(appBaseUrl, path);
  const canonical = urls[locale];
  const image = {
    url: `${appBaseUrl}/og/silentdiff-${locale}.jpg`,
    alt: MESSAGES[locale].seo.imageAlt,
  };
  return {
    title,
    description,
    alternates: {
      canonical,
      languages: { ...urls, "x-default": urls.en },
    },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: "SilentDiff",
      locale: locale === "fr" ? "fr_FR" : "en_US",
      type: path === "" || path === "/companies" ? "website" : "article",
      images: [{ ...image, type: "image/jpeg", width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}
