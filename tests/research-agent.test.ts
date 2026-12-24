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
  const pages = await researchPages(job);
  expect(job.context.links.mock.calls).toEqual([
    [root, "pricing"],
    [root, undefined],
  ]);
  expect(job.context.extract.mock.calls).toEqual([
    [terms, expect.any(Function)],
  ]);
  expect(pages[0]?.extraction).toBe("context_dev_scrape");
  expect(JSON.stringify(job.plan.mock.calls)).not.toMatch(
    /foreign|secret|foo=bar|example@/u,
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
it("caps reads at three and never requests a fourth page", async () => {
  const job = setup(
    { action: "map" },
    ...[0, 1, 2, 3].map((id) => ({ action: "read", id })),
  );
  expect(await researchPages(job)).toHaveLength(3);
  expect(job.plan).toHaveBeenCalledTimes(4);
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
  expect(job.context.extract.mock.calls).toEqual([[url, expect.any(Function)]]);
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
