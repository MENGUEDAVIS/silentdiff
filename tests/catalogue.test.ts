import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveCompanyIcon } from "@/adapters/brand-context-dev";
import { POST as discover } from "@/app/api/discovery/route";
import { POST as activate } from "@/app/api/app/monitors/route";
import { POST as subscribe } from "@/app/api/app/subscriptions/route";
import { requestSession } from "@/application/request-session";
import {
  demoCatalogueSources,
  listUserSubscriptions,
  toggleSharedSourceStatus,
} from "@/application/runtime-state";
import { authDestination } from "@/application/auth-destination";
import { pendingLink, savePendingLink } from "@/components/pending-link";
import {
  cataloguePath,
  catalogueSelection,
  discoveryCategories,
  directPath,
  documentLink,
} from "@/domain/discovery";
import {
  catalogueIcon,
  POPULAR_SOURCES,
  popularDomain,
} from "@/data/popular-sources";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import { importPopularSources } from "@/application/popular-catalogue";
import { belongsToDomain, validateAndNormalizePublicUrl } from "@/domain/url";

vi.mock("@/application/request-session", () => ({ requestSession: vi.fn() }));
const repository = vi.hoisted(() => ({
  listCatalogueEntries: vi.fn(),
  listDiscoveredDocuments: vi.fn(),
  reserveDiscoveryCredits: vi.fn(),
  assertVerifiedUser: vi.fn(),
  upsertDiscoveredDocuments: vi.fn(),
}));
vi.mock("@/db/runtime", () => ({
  getRuntimePostgresRepository: () => repository,
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function post(data: unknown) {
  return new Request("https://silentdiff.example/api", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

describe("Catalogue and simulated monitoring", () => {
  it("serves a distinct bundled icon per publisher and reuses it across pages and aliases", () => {
    const paths = new Map<string, string>();
    for (const company of PUBLIC_CATALOGUE_COMPANIES) {
      paths.set(company.domain, company.logoUrl);
      for (const doc of company.documents)
        expect(resolveCompanyIcon(doc.officialUrl).logoUrl).toBe(
          company.logoUrl,
        );
    }
    for (const page of POPULAR_SOURCES) {
      const icon = resolveCompanyIcon(page.domain);
      expect(resolveCompanyIcon(page.sourceUrl)).toEqual(icon);
      paths.set(page.domain, icon.logoUrl);
    }
    for (const [brand, ...regions] of [
      ["orange.ma", "orange.cm", "orange.ci", "orange.sn"],
      ["mtn.cm", "mtn.com.gh"],
      ["mercadolivre.com.br", "mercadolibre.com.mx", "mercadolibre.com.ar"],
    ] as const) {
      expect(paths.has(brand)).toBe(true);
      for (const domain of regions) {
        expect(paths.get(domain)).toBe(paths.get(brand));
        paths.delete(domain);
      }
    }
    expect(new Set(paths.values()).size).toBe(paths.size);
    for (const path of paths.values()) {
      expect(path).toMatch(/^\/logos\/[a-z0-9.-]+\.(png|svg)$/);
      const asset = readFileSync(`public${path}`);
      if (path.endsWith(".png"))
        expect(asset.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    }
    expect(resolveCompanyIcon("https://www.twitch.tv/")).toEqual(
      resolveCompanyIcon("twitch.com"),
    );
    expect(resolveCompanyIcon("chatgpt.com")).toEqual({
      logoUrl: "/logos/openai.svg",
      invertInDark: true,
    });
    expect(
      resolveCompanyIcon("https://policies.google.com/privacy?hl=fr"),
    ).toEqual(resolveCompanyIcon("google.com"));
  });

  it("falls back safely for invalid legacy URLs and unrecognized hosts while keeping explicit icons", () => {
    for (const url of [
      "https://",
      "https://google.com.example/",
      "https://unknown.google.com/",
    ]) {
      expect(resolveCompanyIcon(url)).toEqual({
        logoUrl: "/logo.png",
        invertInDark: false,
      });
    }
    const custom = { logoUrl: "/logos/custom.png", invertInDark: true };
    expect(resolveCompanyIcon("google.com", custom)).toEqual(custom);
  });

  it("uses the page host for a manual subscription even when its label names another publisher", async () => {
    vi.stubEnv("SILENTDIFF_DEMO_MODE", "true");
    vi.mocked(requestSession).mockResolvedValue({
      userId: "logo-test",
      role: "user",
      email: "user@example.org",
      exp: 9999999999,
    });
    const network = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Unexpected network call"));
    const response = await subscribe(
      post({
        companyName: "Google",
        domain: "google.com",
        documentTitle: "Terms",
        sourceUrl: "https://other.example/terms",
      }),
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      subscription: { logoUrl: "/logo.png" },
    });
    expect(network).not.toHaveBeenCalled();
  });

  it("keeps the import distinct from built-in pages and on each publisher's public domain", () => {
    const urls = new Set(
      PUBLIC_CATALOGUE_COMPANIES.flatMap((c) =>
        c.documents.map((d) => d.officialUrl),
      ),
    );
    for (const page of POPULAR_SOURCES) {
      const { canonicalUrl, hostname } = validateAndNormalizePublicUrl(
        page.sourceUrl,
      );
      expect(canonicalUrl).toBe(page.sourceUrl);
      expect(belongsToDomain(hostname, page.domain)).toBe(true);
      expect(popularDomain(page.companyName)).toBe(page.domain);
      expect(urls.has(canonicalUrl)).toBe(false);
      urls.add(canonicalUrl);
    }
  });

  it("keeps local policies separate for regional sites sharing a brand", async () => {
    vi.stubEnv("SILENTDIFF_DEMO_MODE", "true");
    vi.mocked(requestSession).mockResolvedValue(null);
    const urls = POPULAR_SOURCES.filter(
      (s) => s.domain === "orange.cm" || s.domain === "orange.ci",
    ).map((s) => s.sourceUrl);
    expect(await importPopularSources(null, urls)).toEqual(urls.length);
    for (const [name, region] of [
      ["Orange CI", "CI"],
      ["Orange Cameroun", "CM"],
    ] as const) {
      const answer = await discover(
        post({ mode: "domain", domain: name, categories: ["tos"] }),
      );
      expect(await answer.json()).toMatchObject({
        domain: `orange.${region.toLowerCase()}`,
        candidates: [
          {
            category: "tos",
            locale: "fr",
            region,
            officialUrl: expect.stringContaining(
              `orange.${region.toLowerCase()}/`,
            ),
          },
        ],
      });
    }
  });

  it("finds only published pages by service name or alias, without a provider call", async () => {
    vi.stubEnv("SILENTDIFF_DEMO_MODE", "true");
    vi.mocked(requestSession).mockResolvedValue(null);
    const network = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Unexpected network call"));
    const search = (domain: string) =>
      discover(post({ mode: "domain", domain, categories: ["privacy"] }));
    const page = POPULAR_SOURCES.find(
      (s) => s.domain === "facebook.com" && s.category === "privacy",
    );
    if (!page) throw new Error("Missing Meta policy");
    for (const domain of ["instagram.com", "messenger.com"]) {
      expect(catalogueIcon(domain, page.sourceUrl)).toEqual(
        catalogueIcon(page.domain),
      );
      expect(catalogueIcon(domain, `https://${domain}/terms`)).toBeUndefined();
    }
    expect((await search("Instagram")).status).toBe(401);
    expect(
      await importPopularSources(null, [
        page.sourceUrl,
        "https://elsewhere.example/",
      ]),
    ).toBeNull();
    expect((await search("instagram.com")).status).toBe(401);
    expect(await importPopularSources(null, [page.sourceUrl])).toBe(1);
    const data: unknown = await (await search("Instagram")).json();
    expect(data).toMatchObject({
      domain: "instagram.com",
      candidates: [{ officialUrl: page.sourceUrl, alreadyMonitored: false }],
    });
    expect(await (await search("Messenger")).json()).toMatchObject({
      domain: "messenger.com",
      candidates: [{ officialUrl: page.sourceUrl }],
    });
    const terms = POPULAR_SOURCES.find(
      (s) => s.domain === "facebook.com" && s.category === "tos",
    );
    if (!terms) throw new Error("Missing terms");
    expect(await importPopularSources(null, [terms.sourceUrl])).toBe(1);
    expect(
      (
        await discover(
          post({
            mode: "domain",
            domain: "https://www.instagram.com/",
            categories: ["tos"],
          }),
        )
      ).status,
    ).toBe(401);
    const saved = demoCatalogueSources().find(
      (s) => s.sourceUrl === page.sourceUrl,
    );
    if (!saved) throw new Error("Missing stored source.");
    toggleSharedSourceStatus(saved.id, true);
    expect(await importPopularSources(null, [page.sourceUrl])).toBe(0);
    expect((await search("facebook.com")).status).toBe(401);
    expect(network).not.toHaveBeenCalled();
  });

  it("respects canonical URLs and administrative pauses even if the same page exists in the discovery cache", async () => {
    vi.stubEnv("SILENTDIFF_DEMO_MODE", "false");
    vi.stubEnv("CONTEXT_DEV_API_KEY", "test-only");
    vi.stubEnv("DATABASE_URL", "postgres://localhost/silentdiff_test");
    vi.mocked(requestSession).mockResolvedValue({
      role: "user",
      email: "user@example.org",
      userId: "test",
      exp: 9999999999,
    });
    const network = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Unexpected network call"));
    const page = POPULAR_SOURCES.find(
      (p) => p.domain === "google.com" && p.category === "privacy",
    );
    if (!page) throw new Error("Missing page.");
    const search = () =>
      discover(
        post({ mode: "domain", domain: "Gmail", categories: ["privacy"] }),
      );
    const entry = { id: "listed", sourceUrl: page.sourceUrl };
    repository.upsertDiscoveredDocuments.mockResolvedValue([]);
    repository.listCatalogueEntries.mockResolvedValue([
      { ...entry, pausedByAdmin: false },
    ]);
    repository.listDiscoveredDocuments.mockResolvedValue([]);
    expect(await (await search()).json()).toMatchObject({
      candidates: [{ id: "listed", officialUrl: page.sourceUrl }],
    });
    repository.listCatalogueEntries.mockResolvedValue([
      { ...entry, pausedByAdmin: true },
    ]);
    expect(await (await search()).json()).toMatchObject({ candidates: [] });
    repository.listDiscoveredDocuments.mockResolvedValue([
      { ...page, id: "cached", canonicalUrl: page.sourceUrl, curated: false },
    ]);
    expect(await (await search()).json()).toMatchObject({ candidates: [] });
    expect(repository.reserveDiscoveryCredits).not.toHaveBeenCalled();
    expect(network).not.toHaveBeenCalled();
  });

  it("keeps a public region filter through login without forwarding arbitrary parameters", () => {
    for (const region of ["CM", "US", "Global", "Other regions"]) {
      const path = cataloguePath("fr", "example.org", ["tos"], [], region);
      expect(
        new URL(path, "https://example.com").searchParams.get("region"),
      ).toBe(region);
      expect(authDestination(path, "fr")).toBe(path);
    }
    expect(
      authDestination(
        "/fr?company=example.org&categories=tos&region=//elsewhere&next=/admin",
        "fr",
      ),
    ).toBe(cataloguePath("fr", "example.org", ["tos"]));
    expect(popularDomain("b.tech")).toBeUndefined();
    expect(popularDomain("BTech Egypt")).toBe("btech.com");
  });

  it("keeps specific document IDs through login without accepting arbitrary redirect parameters", () => {
    const path = cataloguePath(
      "fr",
      "google.com",
      ["tos", "tos"],
      ["google-drive", "second-id"],
    );
    expect(authDestination(path, "fr")).toEqual(path);
    expect(
      catalogueSelection(
        new URL(path, "https://example.org").searchParams.get("selected"),
      ),
    ).toEqual(["google-drive", "second-id"]);
    for (const invalid of [
      "a,b,c,d",
      "a,https://example.com",
      "../",
      "id?next=admin",
      "a".repeat(129),
    ]) {
      expect(catalogueSelection(invalid)).toEqual([]);
    }
  });
  it("resolves known companies without an account or a provider call and keeps all three pages on login", async () => {
    vi.stubEnv("SILENTDIFF_DEMO_MODE", "true");
    vi.mocked(requestSession).mockResolvedValue(null);
    const network = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Unexpected network call"));
    const categories = ["tos", "privacy", "pricing"] as const;
    const response = await discover(
      post({
        mode: "domain",
        domain: "Stripe",
        categories: categories.slice(0, 2),
      }),
    );
    expect(await response.json()).toMatchObject({
      domain: "stripe.com",
      candidates: [{ id: "stripe-tos" }, { id: "stripe-privacy" }],
    });
    const path = cataloguePath("fr", "stripe.com", categories);
    expect(authDestination(path, "fr")).toEqual(path);
    expect(
      (
        await discover(
          post({
            mode: "domain",
            domain: "unknown.example",
            categories: ["api"],
          }),
        )
      ).status,
    ).toBe(401);
    expect(network).not.toHaveBeenCalled();
  });
  it("defaults to policies and keeps a terms-only search through sign-in", () => {
    expect(discoveryCategories(undefined)).toEqual(["tos", "privacy"]);
    const path = cataloguePath("fr", "www.example.org", ["tos"]);
    expect(authDestination(path, "fr")).toBe(path);
    expect(
      discoveryCategories(
        new URL(path, "https://example.org").searchParams.get("categories"),
      ),
    ).toEqual(["tos"]);
  });

  it("restores a supplied document and its labels in this tab and reads older links", () => {
    const url = "https://example.org/document?region=cm";
    const custom = {
      companyName: "Example",
      documentTitle: "CGU",
      category: "tos" as const,
    };
    let value: string | null = url;
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: () => value,
        setItem: (_key: string, next: string) => {
          value = next;
        },
        removeItem: () => {
          value = null;
        },
      },
    });
    expect(pendingLink()).toEqual({ url });
    expect(savePendingLink(url, custom)).toBe(true);
    expect(pendingLink()).toEqual({ url, custom });
    savePendingLink(null);
    expect(pendingLink()).toBeNull();
    value = JSON.stringify({ url, custom: { ...custom, category: "mistake" } });
    expect(pendingLink()).toBeUndefined();
  });

  it("previews an exact CGU link outside the catalogue without a paid request or public listing", async () => {
    vi.mocked(requestSession).mockResolvedValue(null);
    const network = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Unexpected network call"));
    expect(documentLink("example.org")).toBeNull();
    expect(documentLink("https://example.org/")).toBeNull();
    expect(documentLink("https://example.org/#contact")).toBeNull();
    expect(documentLink("example.org/?utm_source=link&fbclid=abc")).toBeNull();
    expect(documentLink("example.org", true)).toBe("https://example.org");
    expect(documentLink("example.org?document=terms")).toBe(
      "https://example.org?document=terms",
    );
    const url = documentLink(" example.org/fr/cgu?region=cm#section ");
    const preview = (url: string | null) =>
      discover(post({ mode: "direct", url, preview: true }));
    expect(await (await preview(url)).json()).toMatchObject({
      domain: "example.org",
      candidates: [
        {
          officialUrl: "https://example.org/fr/cgu?region=cm",
          category: "tos",
          verifiedBy: "user_supplied",
        },
      ],
    });
    for (const link of [
      "example.org/fr/conditions-générales-d’utilisation",
      "example.org?document=terms",
    ]) {
      expect(await (await preview(documentLink(link))).json()).toMatchObject({
        candidates: [{ category: "tos" }],
      });
    }
    expect(
      await (await preview(documentLink("https://example.org/#/cgu"))).json(),
    ).toEqual({ error: "URL_FRAGMENT_ROUTE" });
    for (const unsafe of [
      "https://example.org/cgu?region=" + "é".repeat(360),
      "https://localhost/cgu",
      "https://127.0.0.1/cgu",
      "https://x:y@example.org/terms",
      "http://example.org/cgu",
    ]) {
      expect((await preview(unsafe)).status).toBe(400);
    }
    expect(
      authDestination("/fr?direct=1&url=https://example.org/fr/cgu", "fr"),
    ).toBe(directPath("fr"));
    expect(network).not.toHaveBeenCalled();
    expect(repository.reserveDiscoveryCredits).not.toHaveBeenCalled();
    expect(repository.upsertDiscoveredDocuments).not.toHaveBeenCalled();
  });

  it("stores only selected catalogue entries in demo and labels supplied links without fetching them", async () => {
    vi.stubEnv("SILENTDIFF_DEMO_MODE", "true");
    vi.mocked(requestSession).mockResolvedValue({
      userId: "usr_local_1",
      role: "user",
      email: "user@example.org",
      exp: 9999999999,
    });
    const network = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Unexpected network call"));
    const direct = await discover(
      post({ mode: "direct", url: "https://example.org/pricing" }),
    );
    expect(await direct.json()).toMatchObject({
      simulated: true,
      candidates: [
        {
          officialUrl: "https://example.org/pricing",
          verifiedBy: "user_supplied",
        },
      ],
    });
    expect(
      (
        await discover(
          post({ mode: "direct", url: "https://localhost/pricing" }),
        )
      ).status,
    ).toBe(400);
    expect(
      (await activate(post({ documentIds: ["stripe-pricing", "unknown"] })))
        .status,
    ).toBe(404);
    expect(listUserSubscriptions("usr_local_1")).toHaveLength(0);
    const activated = await activate(post({ documentIds: ["stripe-tos"] }));
    expect(activated.status).toBe(201);
    expect(await activated.json()).toMatchObject({
      simulated: true,
      failed: [],
      activated: [{ sourceUrl: "https://stripe.com/legal/ssa" }],
    });
    expect(listUserSubscriptions("usr_local_1")).toHaveLength(1);
    expect(network).not.toHaveBeenCalled();
  });
});
