import { loadConfig } from "@/config";
import { it, expect, vi, afterEach } from "vitest";
import { POST } from "@/app/api/app/before-you-agree/inspect/route";
import { DOCUMENT_MODEL } from "@/config/reading-model";
import {
  memoryReadingStore,
  browserReadingOwner,
  type StoredReadingPage,
} from "@/application/supplied-reading";
import { converseBedrock } from "@/adapters/ai-explainer";

const repository = vi.hoisted(() => ({
  getInstanceSettings: async () => ({ killSwitchActive: false }),
  reserveReadingSubjects: vi.fn(async () => true),
  reserveReadingModelCall: vi.fn(async () => true),
  archiveReadingPages: vi.fn(
    async ({ pages }: { pages: StoredReadingPage[] }) => pages,
  ),
  recordReadingUsage: vi.fn(),
  recordAiUsage: vi.fn(),
  searchPublicPolicies: async () => [],
  latestPublicPolicy: async () => null,
  reserveReadingCredits: async () => ({ reservationId: "test" }),
  settleWebCredits: vi.fn(),
  library: { comparison: async () => undefined },
}));
vi.mock("@/db/runtime", () => ({
  getRuntimePostgresRepository: () => repository,
}));
vi.mock("node:dns/promises", () => ({
  lookup: async () => [{ address: "93.184.216.34", family: 4 }],
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("continues from an insufficient first page to another official source and saves only the reviewed answer", async () => {
  const origin = "https://silentdiff.example";
  for (const [k, v] of Object.entries({
    APP_BASE_URL: origin,
    SILENTDIFF_DEMO_MODE: "false",
    DATABASE_URL: "postgres://localhost/test",
    CONTEXT_DEV_API_KEY: "mock",
    AI_PROVIDER: "bedrock",
    AWS_BEARER_TOKEN_BEDROCK: "mock",
    ENABLE_BEFORE_YOU_AGREE: "true",
    BYA_BEDROCK_DAILY_CAP: "20",
    BYA_DOCUMENT_MODEL: DOCUMENT_MODEL,
  }))
    vi.stubEnv(k, v);
  const first = "https://example.org/terms",
    second = "https://example.org/privacy";
  const summary =
    "We provide online storage and collaboration features to registered users. Our conditions apply to each account.";
  const detail =
    "We share delivery addresses with courier companies solely to deliver your orders. We do not sell your delivery address.";
  const final = "We share delivery addresses with couriers to deliver orders.";
  const replies = [
    { action: "finish" },
    { answer: "We provide online storage.", sources: [1] },
    {
      relevant: false,
      supported: true,
      authoritative: true,
      correctService: true,
      correctTerritory: true,
      sufficient: false,
      missing: "recipient",
      evidenceTopic: "privacy",
    },
    { action: "finish" },
    { action: "read", id: 0 },
    { answer: final, sources: [2] },
    {
      relevant: true,
      supported: true,
      authoritative: true,
      correctService: true,
      correctTerritory: true,
      sufficient: true,
      missing: "none",
      evidenceTopic: "none",
    },
  ];
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname.startsWith("bedrock-runtime."))
      return Response.json({
        stopReason: "end_turn",
        output: {
          message: {
            content: [
              { reasoningContent: {} },
              { text: JSON.stringify(replies.shift()) },
            ],
          },
        },
      });
    const respond = (data: unknown) =>
      Response.json(data, { headers: { "x-credits-used": "1" } });
    if (url.pathname.endsWith("/search"))
      return respond({ results: [{ url: second, title: "Privacy policy" }] });
    if (url.pathname.endsWith("/scrape")) {
      const target = JSON.parse(String(init?.body)).url;
      return respond({
        url: target,
        markdown: { success: true, data: target === first ? summary : detail },
      });
    }
    throw new Error("Unexpected tool");
  });
  vi.stubGlobal("fetch", fetcher);
  const prompt = "Who receives my personal data for delivery?";
  const submit = (consent: boolean) =>
    POST(
      new Request(origin + "/api/app/before-you-agree/inspect", {
        method: "POST",
        headers: { origin, accept: "application/json" },
        body: new URLSearchParams({
          locale: "en",
          ...(consent ? { consent: "yes" } : {}),
          question: "custom",
          prompt,
          link: first,
        }),
      }),
    );
  await submit(false);
  expect(fetcher).not.toHaveBeenCalled();
  expect(repository.reserveReadingSubjects).not.toHaveBeenCalled();
  expect(repository.archiveReadingPages).not.toHaveBeenCalled();
  const response = await submit(true);
  const model: string[] = [],
    context: string[] = [];
  for (const [input, init] of fetcher.mock.calls) {
    const url = new URL(String(input));
    if (url.hostname.startsWith("bedrock-runtime."))
      model.push(String(init?.body));
    else context.push(decodeURIComponent(url.href) + " " + String(init?.body));
  }
  expect(context.length).toBeGreaterThan(0);
  expect(context.join(" ")).toContain("privacy policy personal data");
  expect(
    model
      .map((raw) => JSON.parse(JSON.parse(raw).messages[0].content[0].text))
      .some(
        (x) =>
          x.reviewGaps?.[0]?.target?.missing === "recipient" &&
          x.suggestedSearch?.topic === "privacy",
      ),
  ).toBe(true);
  expect(model.some((body) => body.includes("missing_clause"))).toBe(true);
  expect(context.join(" ")).not.toContain(prompt);
  expect(
    model.some(
      (body) =>
        body.includes(prompt) &&
        body.includes(summary) &&
        body.includes(detail),
    ),
  ).toBe(true);
  const next = new URL((await response.json()).next, origin);
  const owner = browserReadingOwner(
    loadConfig(),
    response.cookies.get("sd_bya")?.value ?? "",
  );
  const stored = await memoryReadingStore().load(
    owner,
    next.searchParams.get("reading") ?? "",
  );
  expect(stored?.pages.map((p) => p.canonicalUrl)).toEqual([first, second]);
  expect(stored?.decisions?.[0]?.answer).toMatchObject({
    text: final,
    evidence: { canonicalUrl: second, excerpt: detail },
  });
  expect(repository.reserveReadingSubjects).toHaveBeenCalledTimes(1);
  expect(repository.reserveReadingModelCall).toHaveBeenCalledTimes(7);
  expect(repository.recordReadingUsage).toHaveBeenCalledWith(
    expect.objectContaining({
      bedrockAttempts: 7,
      bedrockSuccesses: 1,
      fetches: 2,
    }),
    true,
  );
});
it.each([
  { stopReason: "max_tokens", content: [{ text: "truncated" }] },
  { stopReason: "end_turn", content: [{ reasoningContent: {} }] },
])("rejects incomplete model messages", async ({ stopReason, content }) => {
  await expect(
    converseBedrock({
      model: DOCUMENT_MODEL,
      bearer: "mock",
      system: "",
      userPrompt: "",
      signal: AbortSignal.timeout(1000),
      fetchFn: async () =>
        Response.json({ stopReason, output: { message: { content } } }),
    }),
  ).rejects.toThrow();
});

it("keeps the reading allowance intact until the visitor confirms a domain", async () => {
  const origin = "https://silentdiff.example";
  for (const [k, v] of Object.entries({
    APP_BASE_URL: origin,
    SILENTDIFF_DEMO_MODE: "false",
    DATABASE_URL: "postgres://localhost/test",
    CONTEXT_DEV_API_KEY: "mock",
    AI_PROVIDER: "bedrock",
    AWS_BEARER_TOKEN_BEDROCK: "mock",
    ENABLE_BEFORE_YOU_AGREE: "true",
    BYA_BEDROCK_DAILY_CAP: "20",
    BYA_DOCUMENT_MODEL: DOCUMENT_MODEL,
  }))
    vi.stubEnv(k, v);
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input));
    if (url.hostname.startsWith("bedrock-runtime."))
      return Response.json({
        output: {
          message: {
            content: [{ text: JSON.stringify({ id: 1, verified: true }) }],
          },
        },
      });
    if (url.pathname.endsWith("/search"))
      return Response.json(
        {
          results: [
            { url: "https://mercury.com/", title: "Online banking" },
            { url: "https://mercury.co.nz/", title: "Mercury | Electricity" },
          ],
        },
        { headers: { "x-credits-used": "1" } },
      );
    throw new Error("Unexpected tool");
  });
  vi.stubGlobal("fetch", fetcher);
  const submit = (link: string, cookie = "") =>
    POST(
      new Request(origin + "/api/app/before-you-agree/inspect", {
        method: "POST",
        headers: { origin, accept: "application/json", cookie },
        body: new URLSearchParams({
          locale: "en",
          consent: "yes",
          question: "recipients",
          link,
        }),
      }),
    );
  const result = await submit("Mercury");
  expect((await result.json()).choices).toEqual([
    { name: "Mercury", domain: "mercury.co.nz" },
    { name: "Mercury", domain: "mercury.com" },
  ]);
  expect(repository.reserveReadingSubjects).toHaveBeenCalledWith([
    expect.stringMatching(/^discovery:browser:/),
    expect.stringMatching(/^discovery:ip:/),
  ]);
  expect(repository.reserveReadingModelCall).toHaveBeenCalledOnce();
  expect(repository.archiveReadingPages).not.toHaveBeenCalled();
  expect(fetcher).toHaveBeenCalledTimes(2);
  const browser = result.cookies.get("sd_bya")?.value;
  expect(browser).toBeTruthy();
  repository.reserveReadingSubjects.mockResolvedValueOnce(false);
  expect(
    (await (await submit("mercury.com", "sd_bya=" + browser)).json()).next,
  ).toContain("limited");
  expect(repository.reserveReadingSubjects).toHaveBeenLastCalledWith([
    "browser:" + browserReadingOwner(loadConfig(), browser ?? ""),
    expect.stringMatching(/^ip:/),
  ]);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
