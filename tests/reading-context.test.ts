import { normalizeDocumentText } from "@/domain/diff";
import { it, expect, vi } from "vitest";
import { readingContext } from "@/application/reading-context";
import {
  collectSuppliedReading,
  memoryReadingStore,
} from "@/application/supplied-reading";
import {
  knownPublisher,
  resolveReadingQuery,
} from "@/application/before-you-agree";
import { UnsafeUrlError } from "@/domain/url";
import { questionTopic } from "@/domain/reading-questions";
import { analyzeSuppliedPages } from "@/domain/supplied-reading";
vi.mock("node:dns/promises", () => ({
  lookup: async (host: string) => [
    {
      address: host === "private.example.org" ? "10.0.0.7" : "93.184.216.34",
      family: 4,
    },
  ],
}));
const now = new Date("2026-12-18T12:15:00Z");
const url = "https://example.org/";
const clause =
  "We process customer data on behalf of our customers. The customer decides which names and phone numbers to upload.";
function setup(fetchImpl: typeof fetch) {
  const reserveReadingCredits = vi.fn(async () => ({
    reservationId: crypto.randomUUID(),
  }));
  const settleWebCredits = vi.fn(async () => {});
  const ledger = { reserveReadingCredits, settleWebCredits };
  const context = readingContext({
    apiKey: "mock",
    question: "data-collected",
    ledger,
    now: () => now,
    fetchImpl,
  });
  return { context, ledger };
}
function json(body: unknown) {
  return Response.json(body, { headers: { "x-credits-used": "1" } });
}
const base = {
  now,
  rawUrl: url,
  ipHash: "test",
  holderId: "test",
  store: memoryReadingStore(),
  reserve: () => true,
  read: async (target: string) => ({
    httpStatus: 200,
    rawHtml: "<main>Please enable JavaScript</main>",
    extractedText: "",
    finalUrl: target,
    provenance: "live_raw_html" as const,
  }),
};
it("maps a site after empty search, reads actual clauses and reserves every request without leaking free text", async () => {
  const calls: string[] = [];
  const { context, ledger } = setup(async (target, init) => {
    const path = new URL(String(target)).pathname;
    calls.push(path);
    expect(ledger.reserveReadingCredits).toHaveBeenCalledTimes(calls.length);
    expect(String(init?.body)).not.toContain("private question");
    if (path.endsWith("search")) return json({ results: [] });
    if (path.endsWith("urls"))
      return json({
        urls: ["https://elsewhere.org/privacy", "https://example.org/privacy"],
      });
    return json({
      markdown: {
        success: true,
        data: String(init?.body).includes("/privacy") ? clause : "",
      },
    });
  });
  const result = await collectSuppliedReading({
    ...base,
    context,
    prompt: "private question",
  });
  expect(calls).toEqual([
    "/v1/web/scrape",
    "/v1/web/search",
    "/v1/web/urls",
    "/v1/web/scrape",
  ]);
  expect(ledger.settleWebCredits).toHaveBeenCalledTimes(4);
  expect(result.ok && result.reading.pages[1]).toMatchObject({
    extraction: "context_dev_scrape",
    canonicalUrl: url + "privacy",
    normalizedText: clause,
  });
});
it("uses the exact selected document without discovery and falls back to a complete direct copy on provider failure", async () => {
  const request = vi.fn(async () => new Response(null, { status: 503 }));
  const { context, ledger } = setup(request);
  const result = await collectSuppliedReading({
    ...base,
    context,
    extraUrls: [],
    read: async (target) => ({
      ...(await base.read(target)),
      rawHtml: "<main>" + clause + "</main>",
    }),
  });
  expect(request).toHaveBeenCalledOnce();
  expect(ledger.settleWebCredits).toHaveBeenCalledWith(expect.any(String), 0);
  expect(result.ok && result.reading.pages[0]?.normalizedText).toBe(clause);
});
it("rejects mismatched provider URLs and a private DNS result before reading", async () => {
  const request = vi.fn(async () =>
    json({
      url: "https://elsewhere.org/",
      markdown: { success: true, data: clause },
    }),
  );
  const { context } = setup(request);
  expect(await context.extract(url)).toBeNull();
  expect(await context.extract("https://private.example.org/")).toBeNull();
  expect(request).toHaveBeenCalledOnce();
});
it("never pays for denied reads, private redirects, signed links or a login screen", async () => {
  const request = vi.fn(async () => json({}));
  const { context, ledger } = setup(request);
  await collectSuppliedReading({ ...base, context, reserve: () => false });
  await collectSuppliedReading({
    ...base,
    context,
    read: async () => {
      throw new UnsafeUrlError("URL_PRIVATE_IP_FORBIDDEN", "private");
    },
  });
  await collectSuppliedReading({
    ...base,
    context,
    rawUrl: url + "?token=secret",
  });
  await collectSuppliedReading({
    ...base,
    context,
    read: async (target) => ({ ...(await base.read(target)), httpStatus: 403 }),
  });
  expect(request).not.toHaveBeenCalled();
  expect(ledger.reserveReadingCredits).not.toHaveBeenCalled();
});
it("keeps the merchant's question focused on Salesforce's customer relationship", () => {
  expect(resolveReadingQuery("Salesforce")).toMatchObject({
    kind: "choices",
    choices: [{ slug: "salesforce" }],
  });
  expect(
    knownPublisher("salesforce")?.documents.some(
      (doc) =>
        doc.url === "https://www.salesforce.com/fr/company/legal/privacy/",
    ),
  ).toBe(true);
  const prompt = "Que fait Salesforce des coordonnées de mes clients ?";
  const topic = questionTopic(prompt);
  const text =
    "Cette politique ne s’applique pas aux données à caractère personnel traitées pour le compte de nos clients.";
  const answer = analyzeSuppliedPages(
    [
      {
        canonicalUrl: url,
        versionId: "1",
        normalizedText:
          "Nous collectons des informations sur les visites. ".repeat(15) +
          text,
        sha256: "hash",
        title: "protection",
        observedAt: now.toISOString(),
      },
    ],
    prompt,
  ).find((f) => f.questionId === topic);
  expect(answer?.evidence[0]?.excerpt).toBe(text);
});

it("does not send a stripped login form to discovery or extraction", async () => {
  const request = vi.fn(async () => json({}));
  const { context } = setup(request);
  const result = await collectSuppliedReading({
    ...base,
    context,
    read: async (target) => ({
      ...(await base.read(target)),
      rawHtml:
        "<html><body><form><h1>Log in</h1><input type=password></form></body></html>",
      extractedText: "Log in",
    }),
  });
  expect(result.ok && result.reading.pages[0]?.quality).toBe(
    "access_restricted",
  );
  expect(request).not.toHaveBeenCalled();
});
it("does not treat a processor exclusion as permission to use the merchant's contacts", () => {
  const text =
    "Our Privacy Statement does not apply to the extent we process Personal Data in the role of a processor on behalf of our customers.";
  const finding = (normalizedText: string) =>
    analyzeSuppliedPages(
      [
        {
          canonicalUrl: url,
          versionId: "1",
          normalizedText,
          sha256: "hash",
          title: "privacy",
          observedAt: now.toISOString(),
        },
      ],
      "What happens to my customer data?",
    ).find((f) => f.questionId === "data-collected");
  expect(finding(text)?.summary).toEqual({ kind: "processor_exclusion" });
  expect(
    finding(text.replace("does not apply", "applies"))?.summary,
  ).toBeNull();
  expect(finding(text + " Except where specified.")?.summary).toBeNull();
});
it("keeps a shorter rendered clause over irrelevant navigation", async () => {
  const { context } = setup(async () =>
    json({ markdown: { success: true, data: clause } }),
  );
  const result = await collectSuppliedReading({
    ...base,
    context,
    extraUrls: [],
    read: async (target) => ({
      ...(await base.read(target)),
      rawHtml:
        "<main>" +
        "Our support team is always available. ".repeat(20) +
        "</main>",
    }),
  });
  expect(result.ok && result.reading.pages[0]?.normalizedText).toBe(clause);
});

it.each([
  ["Quel est le prix mensuel de mon abonnement ?", "price"],
  ["How much will this cost?", "price"],
  ["Le forfait est-il renouvelé ?", "renewal"],
])("routes %s to the right category", (text, expected) =>
  expect(questionTopic(text)).toBe(expected),
);

it("keeps a same-site supplemental notice with the main privacy policy", async () => {
  const { context } = setup(async () =>
    json({
      results: [
        { url: url + "privacy", title: "Privacy Policy" },
        {
          url: url + "supplemental-privacy-notice",
          title: "Supplemental Privacy Notice",
        },
        {
          url: "https://example.net/privacy",
          title: "Supplemental Privacy Notice",
        },
      ],
    }),
  );
  expect(await context.discover(url)).toEqual([
    url + "privacy",
    url + "supplemental-privacy-notice",
  ]);
});

it("searches eligible saved pages by topic without sending a question or opening unchecked links", async () => {
  const search = vi.fn(async () => [
    url + "privacy",
    url + "legal/customer-alice/terms",
    "https://elsewhere.org/terms",
  ]);
  const lookup = vi.fn(async () => ({
    observedAt: now,
    title: "Privacy",
    language: "en",
    ...normalizeDocumentText(clause),
  }));
  const read = vi.fn(async (target: string) => ({
    ...(await base.read(target)),
    rawHtml: "<main>" + clause + "</main>",
    extractedText: clause,
  }));
  const input = {
    ...base,
    search,
    lookup,
    read,
    question: "data-collected" as const,
    prompt: "My private question about customer data",
  };
  const result = await collectSuppliedReading(input);
  expect(search).toHaveBeenCalledOnce();
  expect(JSON.stringify(search.mock.calls)).not.toContain("private question");
  expect(lookup).toHaveBeenCalledWith(url + "privacy", now);
  expect(read).toHaveBeenCalledTimes(1);
  expect(result.ok && result.reading.pages[1]?.reused).toBe(true);
  await collectSuppliedReading({ ...input, extraUrls: [] });
  expect(search).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledTimes(2);
});
