import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as discover } from "@/app/api/discovery/route";
import { POST as activate } from "@/app/api/app/monitors/route";
import { requestSession } from "@/application/request-session";
import {
  demoCatalogueSources,
  listUserSubscriptions,
  toggleSharedSourceStatus,
} from "@/application/runtime-state";
import { authDestination } from "@/application/auth-destination";
import { cataloguePath, catalogueSelection } from "@/domain/discovery";
import { POPULAR_SOURCES, popularDomain } from "@/data/popular-sources";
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
});

function post(data: unknown) {
  return new Request("https://silentdiff.example/api", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

describe("Catalogue and simulated monitoring", () => {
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
