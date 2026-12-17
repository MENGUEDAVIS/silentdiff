import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestPublicDocument } from "@/adapters/public-document";
import { discoverSiteDocuments } from "@/adapters/discovery-site";
import PolicyPage, { generateMetadata } from "@/app/[locale]/[policy]/page";
import sitemap from "@/app/sitemap";
import { PublicFooter } from "@/components/LegalLinks";
import { LEGAL_PAGES, HOSTED_SERVICE, LEGAL_TITLES } from "@/i18n/legal";
import { SUPPORTED_LOCALES } from "@/i18n/messages";

vi.mock("@/adapters/public-document", () => ({
  requestPublicDocument: vi.fn(),
}));

const domain = "policy.example.org";
const origin = `https://${domain}`;
const request = (locale: string, policy: string) => ({
  params: Promise.resolve({ locale, policy }),
});

async function render(locale: string, policy: string) {
  return renderToStaticMarkup(await PolicyPage(request(locale, policy)));
}

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubEnv("APP_BASE_URL", origin);
  // Reading the public policies must never require credentials or a database.
  vi.stubEnv("SILENTDIFF_DEMO_MODE", "false");
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("CONTEXT_DEV_API_KEY", "");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("Public terms and privacy information", () => {
  for (const locale of SUPPORTED_LOCALES) {
    const other = locale === "fr" ? "en" : "fr";
    it.each(LEGAL_PAGES)(
      "renders the complete %s page in " + locale + " without logging in",
      async (policy) => {
        const html = await render(locale, policy);
        const title = LEGAL_TITLES[locale][policy];
        const href = `/${locale}/${policy}`;
        expect(html).toContain(`<h1>${title}</h1>`);
        expect(html).toContain(HOSTED_SERVICE.operator);
        expect(html).toContain(`href="mailto:${HOSTED_SERVICE.contact}"`);
        expect(html).toContain(`href="/${other}/${policy}"`);
        expect(html).toContain('aria-current="page"');
        expect(html).not.toContain("<form");
        const ids = Array.from(
          html.matchAll(/<section id="([^"]+)"/g),
          (m) => m[1],
        );
        expect(ids.length).toBeGreaterThan(0);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) expect(html).toContain(`href="#${id}"`);
        const metadata = await generateMetadata(request(locale, policy));
        expect(metadata.alternates?.canonical).toBe(origin + href);
        expect(metadata.alternates?.languages?.[other]).toBe(
          `${origin}/${other}/${policy}`,
        );
        expect(
          sitemap().filter((entry) => entry.url === origin + href),
        ).toHaveLength(1);
      },
    );

    it(
      "discovers the terms and privacy policy from the rendered " +
        locale +
        " footer",
      async () => {
        const pages = new Map<string, string>();
        pages.set(
          "/",
          renderToStaticMarkup(React.createElement(PublicFooter, { locale })),
        );
        for (const name of LEGAL_PAGES)
          pages.set(`/${locale}/${name}`, await render(locale, name));
        vi.mocked(requestPublicDocument).mockImplementation(async (url) => {
          const target = new URL(url);
          expect(target.origin).toBe(origin);
          const body = pages.get(target.pathname);
          return body
            ? new Response(body, { headers: { "Content-Type": "text/html" } })
            : new Response(null, { status: 404 });
        });
        const { candidates } = await discoverSiteDocuments(domain, [
          "tos",
          "privacy",
        ]);
        expect(candidates).toMatchObject([
          { category: "tos", officialUrl: `${origin}/${locale}/terms` },
          { category: "privacy", officialUrl: `${origin}/${locale}/privacy` },
        ]);
      },
    );

    it(
      "resolves privacy, Google, cookie and deletion links in " + locale,
      async () => {
        const docs = new Map<string, string>();
        for (const page of LEGAL_PAGES)
          docs.set(`/${locale}/${page}`, await render(locale, page));
        const privacy = docs.get(`/${locale}/privacy`);
        expect(privacy).toContain('id="google"');
        expect(privacy).toContain('id="rights"');
        expect(privacy).toContain("https://myaccount.google.com/connections");
        for (const html of docs.values()) {
          for (const [, path, id] of html.matchAll(
            /href="(\/[^"#]+)#([^"]+)"/g,
          )) {
            expect(docs.get(path ?? "")).toContain(`id="${id}"`);
          }
        }
      },
    );
  }

  it.each([
    ["de", "privacy"],
    ["fr", "constructor"],
    ["en", "not-a-policy"],
  ])("refuses unsupported /%s/%s requests", async (locale, policy) => {
    await expect(PolicyPage(request(locale, policy))).rejects.toMatchObject({
      digest: expect.stringContaining("404"),
    });
    await expect(
      generateMetadata(request(locale, policy)),
    ).rejects.toMatchObject({ digest: expect.stringContaining("404") });
  });
});
