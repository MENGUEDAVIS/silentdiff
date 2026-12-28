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
  lookup: async (host: string) => {
    if (host === "unresolved.example.org")
      throw Object.assign(new Error(host), { code: "ENOTFOUND" });
    return [
      {
        address: host === "private.example.org" ? "10.0.0.7" : "93.184.216.34",
        family: 4,
      },
    ];
  },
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

const refundRequest = {
  ...base,
  question: "refund" as const,
  prompt: "Can I request a refund? private reference 4567",
};
const refundPolicy =
  "You can request a refund within 14 days of your purchase by contacting our support team.";
const helpUrl = "https://help.example.org/hc/en/articles/12345";
it("reads only verified articles, stops once a clause is found and never cites search snippets", async () => {
  const { context, ledger } = setup(async (path, init) => {
    const body = String(init?.body);
    expect(body).not.toContain("4567");
    if (String(path).endsWith("search")) {
      expect(body).toContain("site:example.org (refund policy eligibility)");
      return json({
        results: [
          url + "en/us/refunds",
          url + "en/gb/refunds",
          url + "refunds?user=x",
          "https://help.example.org/community/posts/1",
          "https://other.org/refunds",
          helpUrl,
          url + "refunds",
        ].map((url) => ({
          url,
          title: "Refund policy",
          snippet: "No refunds.",
        })),
      });
    }
    return json({
      markdown: {
        success: true,
        data: body.includes(helpUrl) ? refundPolicy : clause,
      },
    });
  });
  const targets: string[] = [];
  const result = await collectSuppliedReading({
    ...refundRequest,
    context,
    read: async (target, allow) => {
      targets.push(target);
      if (target !== url) {
        expect(allow?.(target)).toBe(true);
        expect(allow?.(url + "login")).toBe(false);
      }
      return base.read(target);
    },
  });
  expect(targets).toEqual([url, helpUrl]);
  expect(result.ok && result.reading.pages[1]?.normalizedText).toBe(
    refundPolicy,
  );
  expect(ledger.reserveReadingCredits).toHaveBeenCalledTimes(3);
  expect(ledger.settleWebCredits).toHaveBeenCalledTimes(3);
});
it("uses a verified library clause before paying for another search", async () => {
  const discover = vi.fn(async () => []);
  const result = await collectSuppliedReading({
    ...refundRequest,
    context: { question: "refund", extract: async () => clause, discover },
    search: async () => [url + "refunds"],
    lookup: async () => ({
      ...normalizeDocumentText(refundPolicy),
      title: "Refunds",
      language: "en",
      observedAt: now,
    }),
  });
  expect(result.ok && result.reading.pages[1]).toMatchObject({
    reused: true,
    normalizedText: refundPolicy,
  });
  expect(discover).not.toHaveBeenCalled();
});
it("limits research to five additional pages and refuses changed destinations", async () => {
  const extract = vi.fn(async () => clause);
  const discover = vi.fn(async () => [
    helpUrl,
    url + "refunds",
    ...Array.from({ length: 6 }, (_, i) => url + "help/refund-" + i),
  ]);
  const read = vi.fn(async (target: string) => ({
    ...(await base.read(target)),
    finalUrl: target === helpUrl ? url + "login" : target,
  }));
  await collectSuppliedReading({
    ...refundRequest,
    context: { question: "refund", extract, discover },
    read,
  });
  expect(read).toHaveBeenCalledTimes(6);
  expect(discover).toHaveBeenCalledOnce();
  expect(extract.mock.calls).toEqual([
    [url],
    [url + "refunds"],
    ...[0, 1, 2].map((i) => [url + "help/refund-" + i]),
  ]);
});
it("respects checked pages and saved readings even when a topic is missing", async () => {
  const discover = vi.fn(async () => [helpUrl]);
  const extract = vi.fn(async () => clause);
  const context = { question: "refund" as const, extract, discover };
  const result = await collectSuppliedReading({
    ...refundRequest,
    context,
    extraUrls: [],
  });
  if (!result.ok) throw Error("Reading unavailable");
  await collectSuppliedReading({
    ...refundRequest,
    context,
    previous: result.reading,
    ownerKey: base.holderId,
  });
  expect(discover).not.toHaveBeenCalled();
  expect(extract).toHaveBeenCalledOnce();
});
it.each([401, 402, 403, 429])(
  "stops research after provider status %i",
  async (status) => {
    const request = vi.fn(async () => new Response(null, { status }));
    const { context } = setup(request);
    await collectSuppliedReading({ ...refundRequest, context });
    expect(request).toHaveBeenCalledOnce();
  },
);

it.each([
  [
    "When will my refund appear on the card?",
    "refundPayment",
    "You can request a refund within 14 days of purchase.",
    "Your refund will appear on your card within 5 business days after approval.",
  ],
  [
    "How long do I have to request a refund?",
    "refundRequest",
    "Your refund will appear on your card within 5 business days after approval.",
    "You can request a refund within 14 days of purchase.",
  ],
  [
    "Can I close my account myself?",
    "customerClosure",
    "The service may close your account after a breach of the contract.",
    "You can close your account from Settings whenever you choose.",
  ],
  [
    "Does the app send my phone number to the driver?",
    "recipients",
    "We share your email address with the driver and send your phone number to the bank.",
    "We never share your phone number with the driver.",
  ],
  [
    "Quand ma carte SIM sera-t-elle désactivée pour inactivité ?",
    "inactiveSim",
    "Après 30 jours d’inactivité de la carte SIM, les appels sortants sont suspendus.",
    "Votre carte SIM est désactivée après 180 jours consécutifs d’inactivité.",
  ],
] as const)(
  "looks beyond a topical match and stops at the requested evidence for %s",
  async (prompt, focus, first, second) => {
    const question = questionTopic(prompt);
    const discover = vi.fn(async () => [helpUrl, url + "terms"]);
    const extract = vi.fn(
      async (target: string) =>
        "These conditions apply to all customers of the service. " +
        (target === url ? first : second),
    );
    const result = await collectSuppliedReading({
      ...base,
      prompt,
      question,
      context: { question, extract, discover },
    });
    expect(discover).toHaveBeenCalledExactlyOnceWith(url, focus);
    expect(extract.mock.calls).toEqual([[url], [helpUrl]]);
    if (!result.ok) throw Error("Expected a reading");
    expect(result.reading.pages[1]?.normalizedText).toContain(second);
    if (focus === "refundPayment")
      expect(
        result.reading.findings.find((f) => f.questionId === "refund")?.summary,
      ).toBeNull();
  },
);
it("keeps a slot for research when the homepage suggests two generic policies", async () => {
  const discover = vi.fn(async () => [helpUrl]);
  const extract = vi.fn(async (target: string) =>
    target === helpUrl ? refundPolicy : clause,
  );
  await collectSuppliedReading({
    ...refundRequest,
    suggestedUrls: [url + "terms", url + "privacy"],
    context: { question: "refund", discover, extract },
  });
  expect(extract.mock.calls).toEqual([[url], [url + "terms"], [helpUrl]]);
});
it("uses a publisher refund link when topic discovery returns nothing", async () => {
  const discover = vi.fn(async () => []);
  const extract = vi.fn(async (target: string) =>
    target === url ? clause : refundPolicy,
  );
  await collectSuppliedReading({
    ...refundRequest,
    context: { question: "refund", discover, extract },
    read: async (target) => ({
      ...(await base.read(target)),
      rawHtml:
        "<main>" +
        clause +
        '</main><footer><a href="/refunds">Refunds</a></footer>',
    }),
  });
  expect(extract.mock.calls).toEqual([[url], [url + "refunds"]]);
});

it("does not accept a filing deadline in the library as evidence of payout", async () => {
  const discover = vi.fn(async () => [helpUrl]);
  const payment =
    "After approval, your refund will appear on your card within 10 business days.";
  const result = await collectSuppliedReading({
    ...refundRequest,
    prompt: "When will the refund appear on my card?",
    search: async () => [url + "refunds"],
    lookup: async () => ({
      ...normalizeDocumentText(refundPolicy),
      title: "Refunds",
      language: "en",
      observedAt: now,
    }),
    context: {
      question: "refund",
      discover,
      extract: async (target) => (target === url ? clause : payment),
    },
  });
  expect(discover).toHaveBeenCalledExactlyOnceWith(url, "refundPayment");
  expect(result.ok && result.reading.pages[1]?.normalizedText).toBe(payment);
});

it("allows account instructions and rejects book listings named privacy", async () => {
  const { context } = setup(async () =>
    json({
      results: [
        { title: "Privacy", url: url + "book/show/123-privacy" },
        { title: "Privacy shelf", url: url + "shelf/show/privacy" },
        {
          title: "How to delete your account",
          url: url + "usingtheapp/account/how-to-delete-your-account/",
        },
      ],
    }),
  );
  expect(await context.discover(url, "customerClosure")).toEqual([
    url + "usingtheapp/account/how-to-delete-your-account/",
  ]);
  expect(await context.discover(url, "recipients")).toEqual([]);
});

it("finds an archived business appeal without a Context key or a private search term", async () => {
  const appeal =
    "If your business account is suspended, you can appeal the decision from the account dashboard.";
  const search = vi.fn(async () => [url + "terms"]);
  const read = vi.fn(async (target: string) => ({
    ...(await base.read(target)),
    rawHtml: "",
    extractedText: clause,
  }));
  const result = await collectSuppliedReading({
    ...base,
    read,
    question: "custom",
    prompt: "Can I appeal the suspension of my business account? Ref ABCD",
    search,
    lookup: async () => ({
      ...normalizeDocumentText(appeal),
      title: "Terms",
      language: "en",
      observedAt: now,
    }),
  });
  expect(JSON.stringify(search.mock.calls)).not.toContain("ABCD");
  expect(result.ok && result.reading.pages[1]).toMatchObject({
    reused: true,
    normalizedText: appeal,
  });
  expect(read).toHaveBeenCalledOnce();
});
it("prefers an exact article from the shared library and keeps a follow-up offline", async () => {
  const article = "https://faq.whatsapp.com/723378546580115";
  const excerpt =
    "If your WhatsApp Business account was banned by mistake, you can request a review in the app. If no review is available the decision is final.";
  const prompt =
    "Si WhatsApp suspend mon compte professionnel, quels sont mes recours ?";
  const read = vi.fn(async (target: string) => ({
    ...(await base.read(target)),
    rawHtml: "",
    extractedText: clause,
  }));
  const lookup = vi.fn(async (u: string) =>
    u === article
      ? {
          ...normalizeDocumentText(excerpt),
          title: "Business",
          language: "en",
          observedAt: now,
        }
      : null,
  );
  const search = vi.fn(async () => []);
  const input = {
    ...base,
    question: questionTopic(prompt),
    ownerKey: "owner",
    rawUrl: "https://www.whatsapp.com/",
    read,
    lookup,
    search,
    prompt,
  };
  const result = await collectSuppliedReading(input);
  if (!result.ok) throw Error(result.error);
  expect(result.reading.pages[1]).toMatchObject({
    canonicalUrl: article,
    reused: true,
    normalizedText: excerpt,
  });
  expect(read).toHaveBeenCalledTimes(1);
  const follow = await collectSuppliedReading({
    ...input,
    previous: result.reading,
    prompt: "Et pour mon compte professionnel au Canada ?",
  });
  expect(follow.ok).toBe(true);
  expect(lookup).toHaveBeenCalledTimes(1);
  expect(search).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledTimes(1);
});

it("maps the domain and its published help host before search, then reads the best article", async () => {
  const article =
    "https://help.example.org/hc/fr/articles/123456-Compte-suspendu-et-recours";
  const requests: string[] = [];
  const { context, ledger } = setup(async (raw) => {
    const request = new URL(String(raw));
    const domain = request.searchParams.get("domain") ?? "";
    requests.push(domain);
    if (domain === "example.org")
      return json({
        urls: [
          "https://help.example.org/",
          "https://help.example.org.attacker.org/appeal",
          url + "terms",
        ],
      });
    return json({
      urls: [
        "https://help.example.org/community/appeal",
        article + "?token=123",
        article,
        article,
      ],
    });
  });
  expect(await context.discover(url, "appeal")).toEqual([
    article,
    url + "terms",
  ]);
  expect(requests).toEqual(["example.org", "help.example.org"]);
  expect(ledger.reserveReadingCredits).toHaveBeenCalledTimes(2);
  expect(ledger.settleWebCredits).toHaveBeenCalledTimes(2);
});
it("does not expand a complete map or search when an article is specific", async () => {
  const article = "https://support.example.org/appeal-suspension";
  const request = vi.fn(async () => json({ urls: [article] }));
  const { context } = setup(request);
  expect(await context.discover(url, "appeal")).toEqual([article]);
  expect(request).toHaveBeenCalledOnce();
});
it.each([401, 402, 403, 429])("stops after map status %i", async (status) => {
  const request = vi.fn(async () => new Response(null, { status }));
  const { context } = setup(request);
  expect(await context.discover(url, "appeal")).toEqual([]);
  expect(await context.extract(url)).toBeNull();
  expect(request).toHaveBeenCalledOnce();
});
it("settles a truncated domain map once without paying for a fallback search", async () => {
  const request = vi.fn(
    async () =>
      new Response('{"urls":[', { headers: { "x-credits-used": "1" } }),
  );
  const { context, ledger } = setup(request);
  expect(await context.discover(url, "appeal")).toEqual([]);
  expect(request).toHaveBeenCalledOnce();
  expect(ledger.reserveReadingCredits).toHaveBeenCalledOnce();
  expect(ledger.settleWebCredits).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    1,
  );
});
it("searches only after mapping fails to find a relevant document", async () => {
  const actions: string[] = [];
  const { context } = setup(async (path) => {
    const action = new URL(String(path)).pathname;
    actions.push(action);
    return action.endsWith("urls")
      ? json({ urls: [url + "terms"] })
      : json({ results: [{ url: url + "help/appeal-suspension" }] });
  });
  expect(await context.discover(url, "appeal")).toEqual([
    url + "help/appeal-suspension",
    url + "terms",
  ]);
  expect(actions).toEqual(["/v1/web/urls", "/v1/web/search"]);
});
it("follows a public directory to its contract within the page limit", async () => {
  const targets: string[] = [];
  const result = await collectSuppliedReading({
    ...base,
    store: memoryReadingStore(),
    question: "custom",
    prompt: "Can I appeal an account suspension?",
    context: {
      question: "custom",
      discover: async () => [],
      extract: async () => null,
    },
    read: async (target) => {
      targets.push(target);
      const next = target === url ? "legal?ref=footer" : "legal/terms-of-use";
      return {
        ...(await base.read(target)),
        rawHtml:
          "<html><main><p>" +
          clause +
          '</p><a href="/' +
          next +
          '">Terms</a><a href="/privacy?token=secret">Privacy</a></main></html>',
      };
    },
  });
  expect(result.ok).toBe(true);
  expect(targets).toEqual([url, url + "legal", url + "legal/terms-of-use"]);
});
it("keeps looking past contests and other markets", async () => {
  const { context } = setup(async (path) =>
    String(path).endsWith("search")
      ? json({ results: [{ url: url + "help/appeal-suspension" }] })
      : json({
          urls: [
            url + "help/contest-rules",
            url + "help/appealing-photos",
            url + "help/ke/appeal-suspension",
          ],
        }),
  );
  expect(await context.discover(url, "appeal")).toEqual([
    url + "help/appeal-suspension",
  ]);
});
it("deduplicates translated articles without admitting unrelated regional policies", async () => {
  const base = "https://help.example.org/hc/";
  const article = base + "fr/articles/2198-compte-suspendu-recours";
  const second = base + "en-us/articles/3017-account-suspension-appeal";
  const { context } = setup(async () =>
    json({
      urls: [
        base + "en-us/articles/2198-suspended-account-appeal",
        second,
        article,
        base + "en-us/legal/appeal-account-suspension",
        base + "en-us/articles/321-account-appeal?token=x",
      ],
    }),
  );
  expect(await context.discover(url, "appeal")).toEqual([article, second]);
});

it("resolves a public destination for research only and keeps strict reads pinned", async () => {
  const target = "https://example.org/privacy-policy/";
  const request = vi.fn(async () =>
    json({ url, finalUrl: target, markdown: { success: true, data: clause } }),
  );
  const { context } = setup(request);
  expect(await context.extract(url)).toBeNull();
  expect(await context.extract(url, async (next) => next === target)).toBe(
    clause,
  );
});

it.each([
  [
    "How can I download my personal data?",
    "export download personal data",
    "request a copy of personal information data access rights",
    "terms of service",
  ],
  [
    "Comment conserver mon numéro chez un nouvel opérateur ?",
    "portabilité numéro changer opérateur",
    "terms of service",
  ],
] as const)(
  "scopes Context searches without sending free text for %s",
  async (question, ...expected) => {
    const { researchPages } = await import("@/application/research-agent");
    const calls: string[] = [];
    const { context, ledger } = setup(async (target, init) => {
      if (new URL(String(target)).pathname.endsWith("/urls"))
        return json({ urls: [] });
      calls.push(JSON.parse(String(init?.body)).query);
      return json({ results: [] });
    });
    const steps = [
      { action: "search", topic: "portability" },
      { action: "finish" },
      { action: "search", topic: "terms" },
    ];
    const pages = await researchPages({
      context,
      seeds: [url],
      prompt: question + " Private marker 38942",
      now,
      library: {
        searchPublicPolicies: vi.fn(async () => []),
        latestPublicPolicy: vi.fn(async () => null),
      },
      plan: async () => JSON.stringify(steps.shift() ?? { action: "finish" }),
    });
    expect(pages).toEqual([]);
    expect(calls).toEqual(
      expected.map((phrase) => "site:example.org (" + phrase + ")"),
    );
    expect(ledger.reserveReadingCredits).toHaveBeenCalledTimes(
      expected.length + 1,
    );
  },
);

it("follows a public Markdown reference chosen by the planner and cites the final clause of a long document", async () => {
  const { researchPages } = await import("@/application/research-agent");
  const { readDocuments } = await import("@/application/document-agent");
  const { evidenceMatches } = await import("@/domain/before-you-agree");
  const guide = url + "help/appeals";
  const destination = url + "help/review-policy";
  const rule = "You may appeal your account suspension within seven days.";
  const long =
    ("The service is available to registered users. ".repeat(10) + "\n").repeat(
      1150,
    ) + rule;
  const first =
    clause +
    "\n[Appeal policy](review-policy) [Private](/settings) [Other](https://other.org/help/appeals) [Wrong](/us/en/legal/terms) ![Image](/help/banner) [Token](/help/appeal?token=abc)";
  const calls: string[] = [];
  const { context, ledger } = setup(async (_target, init) => {
    const { url: requested } = JSON.parse(String(init?.body));
    calls.push(requested);
    return json({
      url: requested,
      markdown: { success: true, data: requested === guide ? first : long },
    });
  });
  const prompt = "Can I appeal my account suspension in Canada?";
  const plan = vi.fn(async (_system: string, body: string) => {
    const { candidates } = JSON.parse(body);
    return JSON.stringify(
      candidates.length
        ? { action: "read", id: candidates[0].id }
        : { action: "finish" },
    );
  });
  const pages = await researchPages({
    seeds: [guide],
    prompt,
    plan,
    now,
    context,
    library: {
      latestPublicPolicy: async () => null,
      searchPublicPolicies: async () => [],
    },
  });
  expect(calls).toEqual([guide, destination]);
  expect(ledger.settleWebCredits).toHaveBeenCalledTimes(2);
  const candidates = JSON.parse(plan.mock.calls[0]?.[1] ?? "{}").candidates;
  expect(candidates).toEqual([
    expect.objectContaining({
      id: 0,
      host: new URL(destination).hostname,
      kind: "policy",
    }),
  ]);
  expect(candidates[0]).not.toHaveProperty("path");
  expect(candidates[0]).not.toHaveProperty("url");
  const doc = pages[1];
  if (!doc) throw Error("Missing linked policy");
  expect(doc.normalizedText.length).toBeGreaterThan(480000);
  let selected: number | undefined;
  let scans = 0;
  const result = await readDocuments(
    pages,
    "custom",
    prompt,
    "en",
    "CA",
    async () => true,
    async (_system, body, keys) => {
      if (keys)
        return JSON.stringify({
          ...Object.fromEntries(keys.map((k) => [k, true])),
          missing: "none",
          evidenceTopic: "none",
        });
      if (selected)
        return JSON.stringify({ answer: rule, sources: [selected] });
      scans++;
      const { paragraphs } = JSON.parse(body);
      selected = paragraphs.find((p: { text: string }) => p.text === rule)?.id;
      return JSON.stringify({ sources: selected ? [selected] : [] });
    },
  );
  expect(scans).toBeGreaterThan(1);
  expect(scans).toBeLessThanOrEqual(10);
  const proof = result.answer?.evidence;
  expect(proof?.excerpt).toBe(rule);
  expect(proof && evidenceMatches(doc, proof)).toBe(true);
});
it.each(["partial", "truncated"])(
  "withholds links and text on %s Context responses",
  async (flag) => {
    const { context } = setup(async () =>
      json({
        [flag]: true,
        markdown: { success: true, data: clause + " [guide](/help/rules)" },
      }),
    );
    const capture = vi.fn();
    expect(await context.extract(url, undefined, capture)).toBeNull();
    expect(capture).not.toHaveBeenCalled();
  },
);

it("distinguishes DNS and provider failures without logging source details", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const { context, ledger } = setup(
      async () => new Response(null, { status: 503 }),
    );
    expect(
      await context.extract("https://unresolved.example.org/legal"),
    ).toBeNull();
    expect(ledger.reserveReadingCredits).not.toHaveBeenCalled();
    expect(await context.extract(url)).toBeNull();
    expect(warn.mock.calls).toEqual([
      ["Reading interrupted", { operation: "extract", reason: "dns" }],
      [
        "Reading interrupted",
        { operation: "extract", reason: "context_http_503" },
      ],
    ]);
  } finally {
    warn.mockRestore();
  }
});
