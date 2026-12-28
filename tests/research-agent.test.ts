import { isCatalogueTranslation } from "@/domain/reading-library";
import { questionTopic } from "@/domain/reading-questions";
import { it, expect, vi } from "vitest";
import { researchPages } from "@/application/research-agent";
import {
  exactService,
  matchServiceDomain,
  serviceName,
} from "@/application/before-you-agree";
import { normalizeDocumentText } from "@/domain/diff";
import { shareablePolicy } from "@/domain/reading-library";

const root = "https://example.org/";
const now = new Date("2026-12-20T00:00:00Z");
const terms = root + "terms";
const text =
  "Our subscription costs 120 EUR per year. Contact example@example.org or visit https://example.org/docs?foo=bar for more about our subscriptions.";
function setup(...steps: unknown[]) {
  const context = {
    question: "price" as const,
    discover: vi.fn(),
    extract: vi.fn(async () => text),
    links: vi.fn(async () => [
      { url: "https://foreign.example/terms", title: "Terms" },
      { url: terms + "?token=secret", title: "Private" },
      { url: terms, title: "Example terms example@example.org" },
      { url: root + "pricing", title: "Prices" },
      { url: root + "privacy", title: "Privacy" },
    ]),
  };
  const library = {
    latestPublicPolicy: vi.fn<() => Promise<unknown>>(async () => null),
    searchPublicPolicies: vi.fn(async () => []),
  };
  const plan = vi.fn<(system: string, user: string) => Promise<string>>(
    async () => JSON.stringify(steps.shift() ?? { action: "finish" }),
  );
  return {
    context,
    library,
    now,
    plan,
    seeds: [root],
    prompt: "What will my subscription cost?",
  };
}
it("restricts the model to offered public pages and keeps private text out of tool calls", async () => {
  const job = setup(
    { action: "search", topic: "pricing" },
    { action: "map" },
    { action: "read", id: 0 },
  );
  job.prompt +=
    " reader@example.test https://example.org/profile?private-marker=1";
  const pages = await researchPages(job);
  expect(job.context.links.mock.calls).toEqual([
    [root, "pricing"],
    [root, undefined],
  ]);
  expect(job.context.extract.mock.calls).toEqual([
    [terms, expect.any(Function), expect.any(Function)],
  ]);
  expect(pages[0]?.extraction).toBe("context_dev_scrape");
  expect(JSON.stringify(job.plan.mock.calls)).not.toMatch(
    /foreign|secret|foo=bar|example@|reader@|private-marker|"path":/u,
  );
  expect(job.plan.mock.calls.at(-1)?.[1]).toContain("120 EUR");
});
it("does not guess a document on a repeated search, forged result ID or injected URL", async () => {
  for (const step of [
    { action: "search", topic: "pricing" },
    { action: "read", id: 42 },
    { action: "read", id: 1, url: terms },
  ]) {
    const job = setup({ action: "search", topic: "pricing" }, step);
    expect(await researchPages(job)).toEqual([]);
    expect(job.context.links).toHaveBeenCalledTimes(1);
    expect(job.context.extract).not.toHaveBeenCalled();
  }
});
it("caps reads at six and never requests a seventh page", async () => {
  const job = setup(
    { action: "map" },
    ...[0, 1, 2, 3, 4, 5, 6].map((id) => ({ action: "read", id })),
  );
  job.context.links.mockResolvedValue(
    Array.from({ length: 7 }, (_, i) => ({
      url: root + "help/terms-" + i,
      title: "Terms",
    })),
  );
  expect(await researchPages(job)).toHaveLength(6);
  expect(job.plan).toHaveBeenCalledTimes(7);
});
it("uses a verified archived copy of a deep link before any web request", async () => {
  const job = setup();
  job.seeds = [terms];
  job.library.latestPublicPolicy.mockResolvedValue({
    title: "Terms",
    observedAt: now,
    language: null,
    ...normalizeDocumentText(text),
  });
  const pages = await researchPages(job);
  expect(pages[0]?.reused).toBe(true);
  expect(job.context.extract).not.toHaveBeenCalled();
  expect(job.context.links).not.toHaveBeenCalled();
});
it("requires an unambiguous brand homepage outside the catalogue", () => {
  expect(exactService("WhatsApp")).toBe("https://whatsapp.com/");
  const row = { url: "https://www.atlas.com/", title: "Atlas | Home" };
  expect(matchServiceDomain("Atlas", [row])).toBe("https://atlas.com/");
  expect(
    matchServiceDomain("Atlas", [row, { ...row, url: "https://atlas.org/" }]),
  ).toBeUndefined();
  expect(
    matchServiceDomain("Atlas", [
      { url: row.url + "reviews", title: "Not affiliated with Atlas" },
    ]),
  ).toBeUndefined();
  expect(serviceName("me@example.com")).toBe(false);
  expect(serviceName("https://localhost")).toBe(false);
});
it("shares public help articles without sharing account paths or query strings", () => {
  const url =
    "https://help.example.org/hc/en-us/articles/123456-Account-suspension";
  expect(questionTopic("Ai-je le droit de revendre une photo ?")).toBe(
    "content-rights",
  );
  expect(shareablePolicy(root + "license")).toBe(true);
  expect(shareablePolicy(url)).toBe(true);
  expect(shareablePolicy(url + "?id=123")).toBe(false);
  expect(shareablePolicy(url.replace("articles", "accounts"))).toBe(false);
});

it("asks about a device only when both alternatives occur in the source and the question leaves it open", async () => {
  const android = "Android users can restore a previous backup.";
  const ios = "On iPhone you cannot restore a deactivated account.";
  const action = {
    action: "clarify",
    field: "device",
    evidence: [android, ios],
  };
  for (const [prompt, text, expected] of [
    ["Can I restore my data?", android + " " + ios, 1],
    ["Can I restore on Android?", android + " " + ios, 0],
    [
      "Can I restore my data?",
      android + " Another unrelated sentence from this article.",
      0,
    ],
  ] as const) {
    const job = setup(action);
    job.context.extract.mockResolvedValue(text);
    const onClarify = vi.fn();
    await researchPages({ ...job, seeds: [terms], prompt, onClarify });
    expect(onClarify).toHaveBeenCalledTimes(expected);
    expect(job.context.links).not.toHaveBeenCalled();
  }
});

it("shares a public catalogue translation only for the exact matching source", () => {
  const base =
    "https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement";
  const en = base.replace(".com/", ".com/en/");
  expect(shareablePolicy(en)).toBe(true);
  expect(isCatalogueTranslation(en, base)).toBe(true);
  expect(isCatalogueTranslation(en, base + "?session=private")).toBe(false);
  expect(isCatalogueTranslation(en, "https://example.org/")).toBe(false);
  expect(shareablePolicy(en + "?preview=private")).toBe(false);
  expect(shareablePolicy(en.replace("docs.", "other."))).toBe(false);
});

it("finds complaints late in a dated policy PDF without exposing the visitor's words to search", async () => {
  const job = setup(
    { action: "search", topic: "dispute" },
    { action: "read", id: 0 },
  );
  const url = root + "docs/Conditions%20Generales%202026.pdf";
  job.context.links.mockResolvedValue([
    { url: root + "archive/terms.pdf", title: "Archive" },
    { url: root + "private/file.pdf", title: "File" },
    { url: url + "?token=secret", title: "Signed" },
    { url, title: "Conditions" },
  ]);
  job.context.extract.mockResolvedValue(
    "Account rules and prices. ".repeat(330) +
      "\nRéclamations en agence après un débit inconnu.\nContact support at help@example.org.",
  );
  const pages = await researchPages({
    ...job,
    prompt: "Mon argent a disparu, qui contacter ?",
    context: { ...job.context, question: "custom" },
  });
  expect(job.context.links.mock.calls).toEqual([[root, "dispute"]]);
  expect(job.context.extract.mock.calls).toEqual([
    [url, expect.any(Function), expect.any(Function)],
  ]);
  expect(pages[0]?.extraction).toBe("context_dev_scrape");
  const last = job.plan.mock.calls.at(-1)?.[1];
  expect(last).toContain("Réclamations en agence");
  expect(last).not.toContain("help@example.org");
});
it("offers only the requested local market and retains its scope on captured evidence", async () => {
  const job = setup(
    { action: "search", topic: "reversal" },
    { action: "read", id: 0 },
  );
  job.context.links.mockResolvedValue(
    ["gh", "cm"].map((code) => ({
      url: root + "en/" + code + "/legal",
      title: "Terms",
    })),
  );
  const pages = await researchPages({
    ...job,
    prompt: "Mon argent a disparu au Cameroun",
    context: { ...job.context, question: "custom" },
  });
  expect(job.context.links.mock.calls).toEqual([[root, "dispute"]]);
  expect(pages[0]?.canonicalUrl).toBe(root + "en/cm/legal");
  expect(pages[0]?.region).toBe("CM");
});
it("recognises named Cameroon payment services without claiming every country", () => {
  for (const name of ["Orange Money Cameroun", "MTN MoMo Cameroun"]) {
    const url = exactService(name);
    expect(url).toBeDefined();
    expect(shareablePolicy(url ?? "https://example.org")).toBe(true);
    expect(shareablePolicy(url + "?token=private")).toBe(false);
  }
});

it("resumes once on missing evidence with the same candidate list and remaining budget", async () => {
  const job = setup(
    { action: "search", topic: "pricing" },
    { action: "read", id: 0 },
    { action: "finish" },
    { action: "read", id: 1 },
  );
  const resume = vi.fn();
  const initial = await researchPages({ ...job, onResume: resume });
  const next = resume.mock.calls[0]?.[0];
  expect(initial).toHaveLength(1);
  expect(await next()).toMatchObject([{ canonicalUrl: root + "pricing" }]);
  expect(await next()).toEqual([]);
  expect(initial).toHaveLength(1);
  expect(job.context.links).toHaveBeenCalledTimes(1);
});
it("looks for program eligibility after the privacy document did not answer the question", async () => {
  const job = setup(
    { action: "finish" },
    { action: "finish" },
    { action: "read", id: 0 },
  );
  const resume = vi.fn();
  await researchPages({
    ...job,
    seeds: [root + "privacy"],
    prompt: "Puis-je bénéficier de la monétisation au Cameroun ?",
    onResume: resume,
  });
  await resume.mock.calls[0]?.[0]();
  expect(job.context.links).toHaveBeenCalledWith(
    root + "privacy",
    "monetization",
  );
});
it("reports a malformed planner decision as an interruption", async () => {
  const onUnavailable = vi.fn();
  await researchPages({ ...setup({ action: "unknown" }), onUnavailable });
  expect(onUnavailable).toHaveBeenCalledTimes(1);
});
it.each(["monétisation", "pays-éligibles"])(
  "accepts French program path %s",
  async (path) => {
    const { researchLink } = await import("@/domain/reading-research");
    const target = new URL("/fr/" + path, root);
    expect(researchLink(new URL(root), target.href, true, { area: "CM" })).toBe(
      target.href,
    );
  },
);

it("starts with wallet terms unless a card was requested", async () => {
  const { mobileMoneySources: s } = await import("@/data/mobile-money");
  expect(
    exactService("Orange Money Cameroun", "Contester un débit non autorisé"),
  ).toBe(s.termsFr);
  expect(exactService("Orange Money Cameroon", "Card top up", "en")).toBe(
    s.card,
  );
  expect(exactService("MTN MoMo Cameroon")).toBe(s.momo);
});

it("skips a Canadian market variant when looking for Cameroon eligibility", async () => {
  const job = setup(
    { action: "search", topic: "monetization" },
    { action: "read", id: 0 },
  );
  const global = root + "intl/fr/creator-program/eligibility";
  job.context.links.mockResolvedValue([
    { url: root + "intl/fr_ca/creator-program/eligibility", title: "Canada" },
    { url: global, title: "Programme" },
  ]);
  const result = await researchPages({
    ...job,
    prompt: "Suis-je éligible à la monétisation au Cameroun ?",
  });
  expect(result.map((p) => p.canonicalUrl)).toEqual([global]);
});

it("makes a targeted search before accepting an empty plan", async () => {
  const job = setup({ action: "finish" }, { action: "read", id: 1 });
  expect((await researchPages(job))[0]?.canonicalUrl).toBe(root + "pricing");
  expect(job.context.links.mock.calls).toEqual([[root, "pricing"]]);
});

it("maps the domain after a reviewer rejects the first source and the topic search is exhausted", async () => {
  const job = setup(
    { action: "search", topic: "pricing" },
    { action: "read", id: 0 },
    { action: "finish" },
    { action: "finish" },
    { action: "read", id: 1 },
  );
  job.context.links.mockResolvedValueOnce([{ url: terms, title: "Terms" }]);
  const resume = vi.fn();
  await researchPages({ ...job, onResume: resume });
  const gaps = [{ area: "CM", gap: "review_rejected" }];
  const extra = await resume.mock.calls[0]?.[0](gaps);
  expect(extra[0]?.canonicalUrl).toBe(root + "pricing");
  expect(job.context.links.mock.calls).toEqual([
    [root, "pricing"],
    [root, undefined],
  ]);
  expect(
    JSON.parse(job.plan.mock.calls.at(-1)?.[1] ?? "{}").reviewGaps,
  ).toEqual(gaps);
});
it("keeps translations of help articles available across countries", async () => {
  const { researchLink } = await import("@/domain/reading-research");
  const article =
    "https://help.example.org/hc/en-us/articles/123456-Account-suspension";
  expect(researchLink(new URL(root), article, true, { area: "CM" })).toBe(
    article,
  );
});
it.each(["Ma carte SIM a été remplacée", "Who used my SIM card?"])(
  "distinguishes SIMs and payment cards: %s",
  async (prompt) => {
    const { mobileMoneySources: s } = await import("@/data/mobile-money");
    expect(exactService("Orange Money Cameroun", prompt)).toBe(s.termsFr);
  },
);

it("ranks the entire map and never reads an ID outside the displayed list", async () => {
  const target = root + "guides/ending-a-contract-and-downloading-data";
  for (const id of [1499, 1498]) {
    const job = setup({ action: "map" }, { action: "read", id });
    job.context.links.mockResolvedValue([
      ...Array.from({ length: 1499 }, (_, i) => ({
        url: root + "help/delivery-" + i,
        title: "",
      })),
      { url: target, title: "Download your data before closing an account" },
    ]);
    const pages = await researchPages({
      ...job,
      prompt: "How can I download my data when I close my account?",
      context: { ...job.context, question: "custom" },
    });
    const offered = JSON.parse(job.plan.mock.calls[1]?.[1] ?? "{}").candidates;
    expect(offered).toHaveLength(40);
    expect(offered[0]).toMatchObject({ id: 1499, kind: "public" });
    expect(pages.map((p) => p.canonicalUrl)).toEqual(
      id === 1499 ? [target] : [],
    );
  }
});

it("asks for country before applying regional support information to an unknown visitor", async () => {
  const job = setup(
    { action: "search", topic: "dispute" },
    { action: "read", id: 0 },
  );
  const url =
    "https://support-bj.example.org/fr/articles/423-contester-un-debit";
  job.context.links.mockResolvedValue([{ url, title: "Réclamations" }]);
  const onClarify = vi.fn();
  const pages = await researchPages({
    ...job,
    prompt: "Comment contester un débit non autorisé ?",
    onClarify,
  });
  expect(pages[0]?.region).toBe("BJ");
  expect(onClarify).toHaveBeenCalledWith({
    field: "country",
    researchRoot: root,
    searchBudget: { used: 1 },
    sources: [url],
  });
  expect(
    JSON.parse(job.plan.mock.calls[1]?.[1] ?? "{}").candidates[0],
  ).toMatchObject({ region: "BJ" });
});

it("does not let an attractive title override the scope and retains a known URL's id when a search adds its title", async () => {
  const { researchOptions } = await import("@/application/research-options");
  const pool = researchOptions(
    new URL(root),
    "Can I receive a refund?",
    "CM",
    "refund",
  );
  const neutral = root + "help/questions";
  const guide = root + "help/guide";
  pool.offer(neutral, "");
  pool.offer(guide, "");
  pool.offer(root + "shop/shoes", "Blue shoes");
  pool.offer("https://support-sn.example.org/refunds", "Refund policy");
  pool.offer("https://other.example/refunds", "Refund policy");
  pool.offer(guide, "Refund policy", "refund");
  expect(pool.shortlist(new Set()).map((c) => [c.id, c.url])).toEqual([
    [1, guide],
    [0, neutral],
  ]);
  expect(pool.shortlist(new Set([guide])).map((c) => c.id)).toEqual([0]);
});

it("offers the next batch when the planner rejects the first 40 without reading", async () => {
  const job = setup(
    { action: "search", topic: "pricing" },
    { action: "map" },
    { action: "finish" },
    { action: "read", id: 40 },
  );
  job.context.links.mockResolvedValue(
    Array.from({ length: 41 }, (_, i) => ({
      url: root + "help/pricing-" + i,
      title: "",
    })),
  );
  const pages = await researchPages(job);
  expect(pages.map((p) => p.canonicalUrl)).toEqual([root + "help/pricing-40"]);
  expect(
    JSON.parse(job.plan.mock.calls[3]?.[1] ?? "{}").candidates,
  ).toHaveLength(1);
  expect(job.context.links).toHaveBeenCalledTimes(2);
});

it("does not spend a reading on a tag index or an unrelated SIM product", async () => {
  const { researchOptions } = await import("@/application/research-options");
  const pool = researchOptions(
    new URL(root),
    "When will my SIM be deactivated?",
    undefined,
    "inactiveSim",
  );
  for (const path of ["tag/sim-inactivity/", "e-sim/", "guides/sim-inactivity"])
    pool.offer(root + path, "");
  expect(pool.shortlist(new Set()).map((c) => c.url)).toEqual([
    root + "guides/sim-inactivity",
  ]);
});

it("continues past an unavailable capture and a rejected batch", async () => {
  const job = setup(
    { action: "search", topic: "pricing" },
    { action: "map" },
    { action: "read", id: 0 },
    { action: "finish" },
    { action: "read", id: 41 },
  );
  job.context.links.mockResolvedValue(
    Array.from({ length: 42 }, (_, i) => ({
      url: root + "help/pricing-" + i,
      title: "",
    })),
  );
  job.context.extract.mockResolvedValueOnce("");
  const pages = await researchPages(job);
  expect(pages.map((p) => p.canonicalUrl)).toEqual([
    root + "help/pricing-0",
    root + "help/pricing-41",
  ]);
});

it("uses the confirmed origin for a new market, keeping only the remaining read allowance", async () => {
  const { collectSuppliedReading } =
    await import("@/application/supplied-reading");
  const job = setup(
    { action: "search", topic: "pricing" },
    { action: "read", id: 0 },
    { action: "read", id: 1 },
    { action: "read", id: 2 },
  );
  const urls = [
    "us/en/legal/privacy",
    "us/en/legal/terms",
    "ca/en/legal/privacy",
    "ca/en/legal/terms",
  ].map((p) => root + p);
  job.context.links.mockResolvedValue(urls.map((url) => ({ url, title: "" })));
  const onClarify = vi.fn();
  const pages = await researchPages({ ...job, onClarify });
  expect(pages).toHaveLength(2);
  const previous = {
    pages,
    precision: onClarify.mock.calls[0]?.[0],
    id: "receipt",
    ownerUserId: "owner",
    createdAt: now.toISOString(),
    findings: [],
  };
  for (const market of ["Canada", "United States"]) {
    const prompt = job.prompt + " · " + market;
    const second = setup(
      { action: "search", topic: "pricing" },
      { action: "read", id: 0 },
      { action: "read", id: 1 },
    );
    second.context.links = job.context.links;
    const research = vi.fn(
      (seeds: readonly string[], remainingReads?: number) =>
        researchPages({
          ...second,
          seeds,
          prompt,
          remainingReads,
          searchBudget: previous.precision.searchBudget,
        }),
    );
    const result = await collectSuppliedReading({
      previous,
      rawUrl: root,
      prompt,
      holderId: "owner",
      ownerKey: "owner",
      ipHash: "ip",
      read: vi.fn(),
      now,
      research,
      reserve: () => true,
      store: { save: vi.fn(), load: vi.fn() },
    });
    expect(
      result.ok && result.reading.pages.map((p) => p.canonicalUrl),
    ).toEqual(market === "Canada" ? urls.slice(2) : urls.slice(0, 2));
    if (market === "Canada") {
      expect(research).toHaveBeenCalledWith([root], 4);
      expect(
        JSON.parse(second.plan.mock.calls[0]?.[1] ?? "{}").remainingSearches,
      ).toBe(14);
    } else expect(research).not.toHaveBeenCalled();
  }
});

it.each([
  [
    "How do I request a copy of all my stored personal information?",
    "export",
    "dataCopy",
  ],
  [
    "Je demande la portabilité de mes données personnelles.",
    "export",
    "dataCopy",
  ],
  [
    "Quelle est la durée de validité de ma carte SIM au Cameroun ?",
    "inactiveSimFr",
    "inactiveSim",
  ],
  [
    "Does my prepaid SIM expire if I never use it?",
    "inactiveSim",
    "inactiveSimFr",
  ],
  [
    "I was charged twice for a payment. How can I dispute it?",
    "dispute",
    "complaints",
  ],
  ["What is the deadline to request a refund?", "refundRequest", "refund"],
] as const)(
  "suggests a distinct second query after a reviewer finds a missing clause for %s",
  async (prompt, first, second) => {
    const job = setup(
      { action: "finish" },
      { action: "read", id: 0 },
      { action: "finish" },
      { action: "finish" },
      { action: "read", id: 1 },
    );
    const onResume = vi.fn();
    const guide = root + "help/specific-guidance";
    job.context.links
      .mockResolvedValueOnce([{ url: terms, title: "Terms" }])
      .mockResolvedValueOnce([{ url: guide, title: "Guidance" }]);
    const pages = await researchPages({
      ...job,
      prompt,
      context: { ...job.context, question: questionTopic(prompt) },
      onResume,
    });
    expect(pages.map((p) => p.canonicalUrl)).toEqual([terms]);
    expect(job.context.links.mock.calls).toEqual([[root, first]]);
    const extra = await onResume.mock.calls[0]?.[0]([
      { gap: "missing_clause" },
    ]);
    expect(extra).toMatchObject([{ canonicalUrl: guide }]);
    expect(job.context.links.mock.calls).toEqual([
      [root, first],
      [root, second],
    ]);
    expect(JSON.parse(job.plan.mock.calls[3]?.[1] ?? "{}")).toMatchObject({
      suggestedSearch: { topic: second },
      remainingSearches: 14,
    });
    expect(JSON.parse(job.plan.mock.calls[4]?.[1] ?? "{}")).not.toHaveProperty(
      "suggestedSearch",
    );
  },
);

it("keeps the choice to read a relevant document before using a second query", async () => {
  const job = setup(
    { action: "search", topic: "inactiveSim" },
    { action: "read", id: 0 },
    { action: "finish" },
  );
  job.context.links.mockResolvedValue([
    { url: root + "help/sim-inactivity", title: "SIM inactivity" },
  ]);
  const pages = await researchPages({
    ...job,
    prompt: "Ma carte SIM peut-elle être désactivée au Cameroun ?",
    context: { ...job.context, question: "custom" },
  });
  expect(pages).toHaveLength(1);
  expect(job.context.links.mock.calls).toEqual([[root, "inactiveSim"]]);
});

it("keeps the requested market on the second query and abstains when only a foreign guide is available", async () => {
  const job = setup(
    { action: "search", topic: "inactiveSim" },
    { action: "finish" },
    { action: "finish" },
    { action: "finish" },
  );
  job.context.links
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([
      {
        url: "https://support-gh.example.org/help/sim-inactivity",
        title: "SIM inactivity period",
      },
    ])
    .mockResolvedValue([]);
  const pages = await researchPages({
    ...job,
    prompt: "How long before an inactive SIM expires in Canada?",
    context: { ...job.context, question: "custom" },
  });
  expect(pages).toEqual([]);
  expect(job.context.links.mock.calls).toEqual([
    [root, "inactiveSim"],
    [root, "inactiveSimFr"],
    [root, undefined],
  ]);
  expect(job.context.extract).not.toHaveBeenCalled();
});

it("replaces a repeated search with the requested evidence topic within the original allowance", async () => {
  const job = setup(
    { action: "search", topic: "refund" },
    { action: "read", id: 0 },
    { action: "finish" },
    { action: "search", topic: "refund" },
    { action: "read", id: 1 },
  );
  const resume = vi.fn();
  const guide = root + "help/claim-refund";
  job.context.links
    .mockResolvedValueOnce([{ url: terms, title: "Terms" }])
    .mockResolvedValueOnce([{ url: guide, title: "Claim procedure" }]);
  await researchPages({
    ...job,
    context: { ...job.context, question: "refund" },
    prompt: "How do I claim a refund?",
    onResume: resume,
  });
  const extra = await resume.mock.calls[0]?.[0]([
    { target: { missing: "procedure", topic: "refundProcedure" } },
  ]);
  expect(extra).toMatchObject([{ canonicalUrl: guide }]);
  expect(job.context.links.mock.calls).toEqual([
    [root, "refund"],
    [root, "refundProcedure"],
  ]);
});
it("cannot spend a discovery credit when no step remains to read the document", async () => {
  const job = setup(
    { action: "map" },
    { action: "finish" },
    { action: "finish" },
    { action: "search", topic: "pricing" },
  );
  job.context.links.mockResolvedValue(
    Array.from({ length: 125 }, (_, i) => ({
      url: root + "help/pricing-" + i,
      title: "Pricing",
    })),
  );
  await researchPages({
    ...job,
    remainingReads: 1,
    searchBudget: { used: 14 },
    context: { ...job.context, question: "custom" },
    prompt: "What are the rules?",
  });
  expect(job.plan).toHaveBeenCalledTimes(4);
  expect(job.context.links).toHaveBeenCalledTimes(1);
  expect(
    JSON.parse(job.plan.mock.calls[3]?.[1] ?? "{}").remainingSearches,
  ).toBe(0);
});

const searchSteps = [
  "pricing",
  "privacy",
  "terms",
  "chats",
  "export",
  "fees",
  "monetization",
  "appeal",
  "closure",
  "refund",
  "cancel",
  "recipients",
  "retention",
  "advertising",
  "refundPayment",
  "refundProcedure",
].map((topic) => ({ action: "search", topic }));
it("allows fifteen searches without evidence and refuses the sixteenth", async () => {
  const job = setup(...searchSteps);
  job.context.links.mockResolvedValue([]);
  await researchPages(job);
  expect(job.context.links).toHaveBeenCalledTimes(15);
  expect(
    JSON.parse(job.plan.mock.calls[15]?.[1] ?? "{}").remainingSearches,
  ).toBe(0);
});
it("reserves the last search for a review and still reads its result after the former six-step cutoff", async () => {
  const job = setup(
    ...searchSteps.slice(0, 14),
    { action: "read", id: 0 },
    { action: "finish" },
    { action: "finish" },
    { action: "read", id: 1 },
  );
  const resume = vi.fn();
  const guide = root + "help/refund-payment";
  job.context.links.mockImplementation(async (_url?: string, topic?: string) =>
    topic === "pricing"
      ? [{ url: terms, title: "Terms" }]
      : topic === "refundPayment"
        ? [{ url: guide, title: "Refund payment" }]
        : [],
  );
  await researchPages({ ...job, onResume: resume });
  expect(job.context.links).toHaveBeenCalledTimes(14);
  expect(
    JSON.parse(job.plan.mock.calls[15]?.[1] ?? "{}").remainingSearches,
  ).toBe(0);
  const extra = await resume.mock.calls[0]?.[0]([
    { target: { missing: "processing_time", topic: "refundPayment" } },
  ]);
  expect(extra).toMatchObject([{ canonicalUrl: guide }]);
  expect(job.context.links).toHaveBeenCalledTimes(15);
  expect(
    JSON.parse(job.plan.mock.calls[16]?.[1] ?? "{}").remainingSearches,
  ).toBe(1);
});
it("seeks applicable local refund terms rather than postage fees when the reviewer lacks territorial proof", async () => {
  const job = setup(
    { action: "search", topic: "refund" },
    { action: "read", id: 0 },
    { action: "finish" },
    { action: "search", topic: "returns" },
    { action: "read", id: 1 },
  );
  const resume = vi.fn();
  const guide = root + "ca/en/legal/refund-policy";
  job.context.links
    .mockResolvedValueOnce([{ url: terms, title: "Terms" }])
    .mockResolvedValueOnce([
      { url: root + "us/en/legal/refund-policy", title: "US policy" },
      { url: guide, title: "Canada" },
    ]);
  await researchPages({
    ...job,
    context: { ...job.context, question: "refund" },
    prompt: "How can I get a refund in Canada?",
    onResume: resume,
  });
  const more = await resume.mock.calls[0]?.[0]([
    {
      area: "CA",
      gap: "wrong_territory",
      target: { missing: "territory", topic: "returns" },
    },
  ]);
  expect(job.context.links.mock.calls).toEqual([
    [root, "refund"],
    [root, "regionalRefund"],
  ]);
  expect(more).toMatchObject([{ canonicalUrl: guide }]);
});

it("carries the same search counter when the planner explicitly asks for a market", async () => {
  const evidence = [
    "United States customers may request a review by mail.",
    "Customers in Mexico must request a review online.",
  ];
  const job = setup(
    { action: "search", topic: "terms" },
    { action: "read", id: 0 },
    { action: "clarify", field: "country", evidence },
  );
  job.context.extract.mockResolvedValue(evidence.join(" "));
  job.context.links.mockResolvedValue([
    { url: root + "us/en/legal/terms", title: "Terms" },
  ]);
  const onClarify = vi.fn();
  await researchPages({ ...job, onClarify });
  expect(onClarify).toHaveBeenCalledWith(
    expect.objectContaining({
      researchRoot: root,
      field: "country",
      searchBudget: { used: 1 },
    }),
  );
});
