import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestSession } from "@/application/request-session";
import { requestPublicDocument } from "@/adapters/public-document";
import { POST as search } from "@/app/api/discovery/route";
import { POST as activate } from "@/app/api/app/monitors/route";
import {
  RepositoryError,
  type UpsertDiscoveredDocumentInput,
} from "@/db/repository";

vi.mock("@/application/request-session", () => ({ requestSession: vi.fn() }));
vi.mock("@/adapters/public-document", () => ({
  requestPublicDocument: vi.fn(),
}));
const repo = vi.hoisted(() => ({
  listDiscoveredDocuments: vi.fn(),
  listCatalogueEntries: vi.fn(),
  upsertDiscoveredDocuments: vi.fn(),
  assertVerifiedUser: vi.fn(),
  getDiscoveredDocumentsByIds: vi.fn(),
  getInstanceSettings: vi.fn(),
  withContextMonitorLocks: vi.fn(),
  beginSiteDiscovery: vi.fn(),
  reserveDiscoveryCredits: vi.fn(),
  settleDiscoveryCredits: vi.fn(),
}));
vi.mock("@/db/runtime", () => ({ getRuntimePostgresRepository: () => repo }));

const read = vi.mocked(requestPublicDocument);
function discover(
  categories = ["tos", "privacy"],
  domain = "https://service.example.org/",
) {
  return search(
    new Request("https://silentdiff.example/api/discovery", {
      method: "POST",
      body: JSON.stringify({ mode: "domain", domain, categories }),
    }),
  );
}

beforeEach(() => {
  vi.stubEnv("SILENTDIFF_DEMO_MODE", "false");
  vi.stubEnv("DATABASE_URL", "postgres://localhost/silentdiff_test");
  vi.stubEnv("CONTEXT_DEV_API_KEY", "test-only");
  vi.mocked(requestSession).mockResolvedValue({
    role: "user",
    userId: "test",
    email: "user@example.org",
    exp: 9999999999,
  });
  vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json(
      { results: [], urls: [] },
      { headers: { "x-credits-used": "1" } },
    ),
  );
  repo.listDiscoveredDocuments.mockResolvedValue([]);
  repo.getInstanceSettings.mockResolvedValue({ killSwitchActive: false });
  repo.listCatalogueEntries.mockResolvedValue([]);
  repo.reserveDiscoveryCredits.mockResolvedValue({ reservationId: "reserved" });
  repo.upsertDiscoveredDocuments.mockImplementation(
    (docs: UpsertDiscoveredDocumentInput[]) =>
      docs.map((doc, i) => ({
        ...doc,
        id: "doc-" + i,
        canonicalUrl: doc.sourceUrl,
      })),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

describe("Discovery from the publisher's website", () => {
  it("offers the actual linked policies for an unindexed subdomain without a paid search", async () => {
    read.mockImplementation(async (url) => {
      if (url === "https://service.example.org/")
        return new Response(
          '<html lang="fr"><footer><a href="/terms"><span>Conditions d&#039;utilisation</span></a><a href="/privacy">Politique de confidentialité</a></footer></html>',
        );
      return new Response(
        "<h1>" +
          (url.endsWith("terms")
            ? "Conditions d’utilisation"
            : "Politique de confidentialité") +
          "</h1><p>Les utilisateurs peuvent retirer leurs informations à tout moment depuis leur espace personnel.</p>",
      );
    });
    const response = await discover();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      domain: "service.example.org",
      source: "site",
      candidates: [
        {
          id: "doc-0",
          category: "tos",
          officialUrl: "https://service.example.org/terms",
          title: "Conditions d'utilisation",
          locale: "fr",
        },
        {
          id: "doc-1",
          category: "privacy",
          officialUrl: "https://service.example.org/privacy",
        },
      ],
    });
    expect(repo.beginSiteDiscovery).toHaveBeenCalledExactlyOnceWith("test");
    expect(repo.reserveDiscoveryCredits).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["de", "Allgemeine Geschäftsbedingungen", "Datenschutzerklärung"],
    ["es", "Términos y condiciones", "Política de privacidad"],
    ["pt", "Termos de uso", "Política de privacidade"],
    ["it", "Termini e condizioni", "Informativa sulla privacy"],
    ["id", "Ketentuan Penggunaan Layanan", "Kebijakan Privasi"],
    ["ar", "الشروط والأحكام", "سياسة الخصوصية"],
    ["ja", "利用規約", "プライバシーポリシー"],
  ])(
    "recognizes %s policy labels and verifies the language of the destination",
    async (locale, terms, privacy) => {
      const home = "https://service.example.org/";
      const privacyUrl = "https://privacy.service.example.org/";
      read.mockImplementation(async (url) => {
        if (url === home)
          return new Response(
            '<html lang="en"><a href="/document/1">' +
              terms +
              '</a><a href="' +
              privacyUrl +
              '">' +
              privacy +
              "</a></html>",
          );
        return new Response(
          '<html lang="' +
            locale +
            '"><h1>' +
            (url === privacyUrl ? privacy : terms) +
            "</h1><p>This document describes the rights and obligations of users accessing the digital service.</p></html>",
        );
      });
      expect(await (await discover()).json()).toMatchObject({
        candidates: [
          { category: "tos", title: terms, locale },
          {
            category: "privacy",
            title: privacy,
            locale,
            officialUrl: privacyUrl,
          },
        ],
      });
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("uses the final location, the base URL and the link label on a publisher's site", async () => {
    const start = "https://www.service.example.org/";
    const destination = start + "fr/legales/?page_id=42";
    read.mockImplementation(async (url) => {
      if (url === start) return Response.redirect(start + "fr/");
      if (url === start + "fr/")
        return new Response(
          '<base href="legales/"><a href="?page_id=42" aria-label="CGU">Lire la suite</a>' +
            '<a href="?page_id=42#notice">CGU</a>' +
            '<a href="?token=private">CGU</a><a href="https://fake.example.org/cgu">CGU</a>' +
            '<template><a href="/invalid">CGU</a></template>',
        );
      return new Response(
        "<h1>Conditions générales</h1><p>Vous pouvez supprimer les contenus depuis votre espace et mettre fin à votre contrat.</p>",
      );
    });
    const result = await discover(["tos"], start);
    expect(await result.json()).toMatchObject({
      candidates: [{ officialUrl: destination }],
    });
    expect(read.mock.calls.map(([url]) => url)).toEqual([
      start,
      start + "fr/",
      destination,
    ]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects unrelated redirects, cached homepages and broken links even when the provider offers them again", async () => {
    const home = "https://service.example.org/";
    repo.listDiscoveredDocuments.mockResolvedValue([
      { category: "tos", documentTitle: "Terms of use", canonicalUrl: home },
      {
        category: "tos",
        documentTitle: "Terms of use",
        canonicalUrl: home + "terms?token=private",
      },
    ]);
    read.mockImplementation(async (url) => {
      if (url === home)
        return new Response('<a href="/terms">Terms</a><a href="/cgu">CGU</a>');
      if (url === home + "terms") return Response.redirect(home + "partners");
      if (url === home + "partners")
        return new Response(
          "<h1>Our partners</h1><p>Discover the companies that have been supporting this independent publication for over ten years.</p><footer>Terms of service</footer>",
        );
      return new Response(null, { status: 404 });
    });
    const urls = [
      home,
      home + "terms",
      home + "cgu",
      home + "terms?utm_source=search",
    ];
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json(
        {
          results: urls.map((url) => ({ url, title: "Terms of use" })),
          urls,
        },
        { headers: { "x-credits-used": "1" } },
      ),
    );
    const result = await discover(["tos"]);
    expect(await result.json()).toMatchObject({ candidates: [] });
    expect(repo.upsertDiscoveredDocuments).not.toHaveBeenCalled();
    expect(repo.settleDiscoveryCredits).toHaveBeenCalledTimes(2);
  });

  it("does not follow an external redirect and only searches for the missing topic", async () => {
    const home = "https://service.example.org/";
    repo.listDiscoveredDocuments.mockResolvedValue([
      {
        category: "privacy",
        documentTitle: "Privacy",
        canonicalUrl: home + "privacy",
        id: "cached",
      },
    ]);
    read.mockResolvedValueOnce(Response.redirect("https://outside.example/"));
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json(
        {
          results: [{ title: "Terms of use", url: home + "terms" }],
        },
        { headers: { "x-credits-used": "1" } },
      ),
    );
    const result = await discover();
    expect(await result.json()).toMatchObject({
      candidates: [
        { id: "cached" },
        { category: "tos", officialUrl: home + "terms" },
      ],
    });
    expect(read).toHaveBeenCalledTimes(1);
    expect(repo.reserveDiscoveryCredits).toHaveBeenCalledExactlyOnceWith(
      1,
      "test",
      false,
    );
    expect(repo.settleDiscoveryCredits).toHaveBeenCalledExactlyOnceWith(
      "reserved",
      1,
    );
  });

  it("preserves validated site links if the paid fallback has no budget", async () => {
    read
      .mockResolvedValueOnce(new Response('<a href="/documents">CGU</a>'))
      .mockResolvedValueOnce(
        new Response(
          "<h1>Conditions d’utilisation</h1><p>L’abonnement est renouvelable à la demande de son titulaire depuis son compte en ligne.</p>",
        ),
      );
    repo.reserveDiscoveryCredits.mockRejectedValue(
      new RepositoryError("BUDGET_EXCEEDED", "No credits"),
    );
    const response = await discover();
    expect(await response.json()).toMatchObject({
      partial: true,
      candidates: [{ category: "tos" }],
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not launch outbound discovery until the user passes all checks", async () => {
    for (const [code, status] of [
      ["RATE_LIMITED", 429],
      ["KILL_SWITCH_ACTIVE", 423],
      ["EMAIL_VERIFICATION_REQUIRED", 403],
    ] as const) {
      repo.beginSiteDiscovery.mockRejectedValueOnce(
        new RepositoryError(code, "Blocked"),
      );
      expect((await discover()).status).toBe(status);
    }
    repo.listDiscoveredDocuments.mockResolvedValue([
      {
        category: "privacy",
        documentTitle: "Privacy",
        canonicalUrl: "https://service.example.org/privacy",
        id: "cached",
      },
    ]);
    repo.beginSiteDiscovery.mockRejectedValueOnce(
      new RepositoryError("RATE_LIMITED", "Blocked"),
    );
    expect(await (await discover()).json()).toMatchObject({
      partial: true,
      candidates: [{ id: "cached" }],
    });
    vi.mocked(requestSession).mockResolvedValue(null);
    expect((await discover()).status).toBe(401);
    expect(read).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(repo.reserveDiscoveryCredits).not.toHaveBeenCalled();
  });

  it("keeps one working link per destination and rejects a second link to a missing page", async () => {
    const home = "https://service.example.org/";
    read.mockImplementation(async (url) => {
      if (url === home)
        return new Response(
          '<a href="/terms">Terms</a><a href="/cgu">CGU</a><a href="/privacy">Privacy</a>',
        );
      if (url === home + "terms") return Response.redirect(home + "cgu");
      if (url === home + "privacy")
        return Response.redirect(home + "privacy-old");
      if (url === home + "cgu")
        return new Response(
          "<title>Publisher</title><h1>Terms</h1><p>These terms describe how to access the service and how to cancel a membership from the account page.</p>",
        );
      return new Response(null, { status: 404 });
    });
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json(
        {
          results: [{ url: home + "privacy-old" }],
          urls: [home + "privacy-old"],
        },
        { headers: { "x-credits-used": "1" } },
      ),
    );
    expect(await (await discover()).json()).toMatchObject({
      candidates: [{ category: "tos" }],
    });
  });

  it("reuses one combined document across both requested topics", async () => {
    const title = "Terms of service and privacy policy";
    read
      .mockResolvedValueOnce(new Response('<a href="/legal">' + title + "</a>"))
      .mockResolvedValueOnce(
        new Response(
          "<h1>" +
            title +
            "</h1><p>Our terms protect your personal information when you create an account on the website.</p>",
        ),
      );
    const first = await (await discover()).json();
    expect(first).toMatchObject({ candidates: [{ title, category: "tos" }] });
    repo.listDiscoveredDocuments.mockImplementation(({ categories }) =>
      categories.includes("tos")
        ? [
            {
              id: "doc-0",
              documentTitle: title,
              category: "tos",
              canonicalUrl: "https://service.example.org/legal",
            },
          ]
        : [],
    );
    expect(await (await discover()).json()).toMatchObject({
      candidates: [{ title, category: "tos" }],
    });
    expect(await (await discover(["privacy"])).json()).toMatchObject({
      candidates: [{ title, category: "tos" }],
    });
    expect(repo.beginSiteDiscovery).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("allows a joint label for one topic only if the document confirms that topic", async () => {
    const title = "Terms of service & Privacy policy";
    const home = '<a href="/legal">' + title + "</a>";
    const body =
      "<p>These conditions govern your right to register with our website and to use the services provided.</p>";
    read
      .mockResolvedValueOnce(new Response(home))
      .mockResolvedValueOnce(new Response("<h1>" + title + "</h1>" + body));
    expect(await (await discover(["privacy"])).json()).toMatchObject({
      candidates: [{ title, category: "privacy" }],
    });
    expect(fetch).not.toHaveBeenCalled();

    read
      .mockResolvedValueOnce(new Response(home))
      .mockResolvedValueOnce(new Response("<h1>Terms of service</h1>" + body));
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json(
        {
          results: [
            {
              title: "Privacy policy",
              url: "https://service.example.org/privacy",
            },
          ],
        },
        { headers: { "x-credits-used": "1" } },
      ),
    );
    expect(await (await discover()).json()).toMatchObject({
      candidates: [
        { title: "Terms of service", category: "tos" },
        { title: "Privacy policy", category: "privacy" },
      ],
    });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("rejects footer-only evidence in HTML, search snippets, saved results and stale selections", async () => {
    const domain = "service.example.org";
    const canonicalUrl = "https://" + domain + "/partners";
    const description = "Find our partners. Home | Terms of service | Support";
    const record = {
      id: "old",
      domain,
      documentTitle: "Our partners",
      category: "tos",
      canonicalUrl,
      description,
    };
    repo.listDiscoveredDocuments.mockResolvedValue([record]);
    read
      .mockResolvedValueOnce(new Response('<a href="/legal">Terms</a>'))
      .mockResolvedValueOnce(
        new Response(
          "<p>This is a list of our favourite partners who have supported our community for many years.</p><footer>Terms of service</footer>",
        ),
      );
    vi.mocked(fetch).mockResolvedValueOnce(
      Response.json(
        {
          results: [
            { url: canonicalUrl, title: record.documentTitle, description },
          ],
        },
        { headers: { "x-credits-used": "1" } },
      ),
    );
    expect(await (await discover(["tos"])).json()).toMatchObject({
      candidates: [],
    });
    for (const old of [
      record,
      {
        ...record,
        documentTitle: "Terms",
        canonicalUrl: "https://" + domain + "/",
      },
    ]) {
      repo.getDiscoveredDocumentsByIds.mockResolvedValueOnce([old]);
      const response = await activate(
        new Request("https://silentdiff.example/api/app/monitors", {
          method: "POST",
          body: JSON.stringify({ documentIds: [record.id] }),
        }),
      );
      expect(response.status).toBe(404);
    }
    expect(repo.withContextMonitorLocks).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("declines a policy that has moved off-site or changed topic before reserving a monitor", async () => {
    const domain = "service.example.org";
    const canonicalUrl = "https://" + domain + "/terms";
    repo.getDiscoveredDocumentsByIds.mockResolvedValue([
      {
        id: "selection",
        domain,
        documentTitle: "Terms",
        category: "tos",
        canonicalUrl,
      },
    ]);
    read
      .mockResolvedValueOnce(
        Response.redirect("https://outside.example/marketing"),
      )
      .mockResolvedValueOnce(
        new Response(
          "<h1>Our partners</h1><p>Our company has been supported by many partners who have helped us over the years.</p>",
        ),
      );
    for (const code of ["INVALID_SOURCE", "SOURCE_UNAVAILABLE"]) {
      const response = await activate(
        new Request("https://silentdiff.example/api/app/monitors", {
          method: "POST",
          body: JSON.stringify({ documentIds: ["selection"] }),
        }),
      );
      expect(response.status).toBe(207);
      expect(await response.json()).toMatchObject({
        activated: [],
        failed: [{ sourceUrl: canonicalUrl, code }],
      });
    }
    expect(read.mock.calls.map(([url]) => url)).toEqual([
      canonicalUrl,
      canonicalUrl,
    ]);
    expect(repo.withContextMonitorLocks).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
