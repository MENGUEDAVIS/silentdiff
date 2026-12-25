import { statSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateMetadata as beforeYouAgree } from "@/app/[locale]/before-you-agree/page";
import { generateMetadata as beforeYouAgreeSheet } from "@/app/[locale]/before-you-agree/[slug]/page";
import { generateMetadata as home } from "@/app/[locale]/page";
import { generateMetadata as companies } from "@/app/[locale]/companies/page";
import { generateMetadata as docs } from "@/app/[locale]/docs/page";
import { generateMetadata as footprint } from "@/app/[locale]/footprint/page";
import { generateMetadata as policy } from "@/app/[locale]/[policy]/page";
import { generateMetadata as cameroon } from "@/app/[locale]/cameroon/page";
import { generateMetadata as cameroun } from "@/app/[locale]/cameroun/page";
import sitemap from "@/app/sitemap";
import { LEGAL_PAGES } from "@/i18n/legal";
import { SUPPORTED_LOCALES } from "@/i18n/messages";

afterEach(() => vi.unstubAllEnvs());

describe("Public link previews", () => {
  it.each(SUPPORTED_LOCALES)(
    "shares the %s image and the canonical URL of each public page",
    async (locale) => {
      const origin = "https://preview.example.org:8443";
      vi.stubEnv("APP_BASE_URL", origin + "/");
      const params = Promise.resolve({ locale });
      const searchParams = Promise.resolve({ company: "private.example" });
      const pages = [
        await home({ params, searchParams }),
        await companies({
          params,
          searchParams: Promise.resolve({ region: "GB" }),
        }),
        await docs({ params }),
        await footprint({ params }),
        await (locale === "fr" ? cameroun : cameroon)({ params }),
        await beforeYouAgree({ params, searchParams: Promise.resolve({}) }),
        await beforeYouAgreeSheet({
          params: Promise.resolve({ locale, slug: "atelier-lumen" }),
          searchParams: Promise.resolve({}),
        }),
        ...(await Promise.all(
          LEGAL_PAGES.map((name) =>
            policy({ params: Promise.resolve({ locale, policy: name }) }),
          ),
        )),
      ];
      const urls = sitemap()
        .map((entry) => entry.url)
        .filter((url) => url.startsWith(`${origin}/${locale}`));
      expect(pages.map((page) => page.alternates?.canonical).sort()).toEqual(
        urls.sort(),
      );

      const file = `/og/silentdiff-${locale}.jpg`;
      expect(statSync("public" + file).size).toBeGreaterThan(0);
      const image = {
        url: origin + file,
        alt: expect.stringContaining(
          locale === "fr" ? "ligne par ligne" : "line by line",
        ),
      };
      for (const {
        title,
        description,
        alternates,
        openGraph,
        twitter,
      } of pages) {
        expect(openGraph).toMatchObject({
          title,
          description,
          url: alternates?.canonical,
          siteName: "SilentDiff",
          locale: locale === "fr" ? "fr_FR" : "en_US",
          images: [{ ...image, type: "image/jpeg", width: 1200, height: 630 }],
        });
        expect(twitter).toMatchObject({
          card: "summary_large_image",
          title,
          description,
          images: [image],
        });
      }
    },
  );
});
