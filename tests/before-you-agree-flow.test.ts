import { POST as rate } from "@/app/api/app/before-you-agree/useful/route";
import { memoryReadingStore } from "@/application/supplied-reading";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST as watch } from "@/app/api/app/before-you-agree/watch/route";
import { POST as inspect } from "@/app/api/app/before-you-agree/inspect/route";
import { POST as login } from "@/app/api/auth/demo-login/route";
import {
  listUserSubscriptions,
  listSharedSources,
  toggleSharedSourceStatus,
} from "@/application/runtime-state";
import { importPopularSources } from "@/application/popular-catalogue";
import { POPULAR_SOURCES } from "@/data/popular-sources";
import { fetchPublicDocumentSafely } from "@/worker/run-monitors";
import { loadConfig } from "@/config";
import {
  resetReadingLimits,
  visibleReading,
} from "@/application/supplied-reading";
import { POST as feedback } from "@/app/api/before-you-agree/feedback/route";
import { SESSION_COOKIE_NAME } from "@/application/auth";

vi.mock("@/worker/run-monitors", () => ({
  fetchPublicDocumentSafely: vi.fn(async () => {
    throw new Error("Unexpected outbound read");
  }),
}));
const origin = "https://silentdiff.example";
const selection = {
  action: "login",
  locale: "fr",
  offer: "lumen-plus",
  intent: "pay",
  document: "pricing",
};

function submit(values: Record<string, string>, cookie = "", from = origin) {
  return new Request(origin + "/api/app/before-you-agree", {
    method: "POST",
    headers: { origin: from, cookie },
    body: new URLSearchParams(values),
  });
}
function destination(res: Response) {
  const location = res.headers.get("location");
  if (!location) throw new Error("Expected redirect. Status " + res.status);
  return new URL(location);
}
beforeEach(() => {
  resetReadingLimits();
  vi.stubEnv("APP_BASE_URL", origin);
  vi.stubEnv("SILENTDIFF_DEMO_MODE", "true");
  vi.stubEnv("ENABLE_BEFORE_YOU_AGREE", "true");
  vi.stubEnv(
    "SESSION_SECRET",
    "local-test-session-for-reading-an-example-only",
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("restores only the submitted price choice and waits for confirmation after sign-in", async () => {
  const target = destination(await watch(submit(selection)));
  expect(target.pathname).toBe("/fr/login");
  const next = target.searchParams.get("next");
  expect(next).toBe(
    "/fr/before-you-agree/atelier-lumen?offer=lumen-plus&intent=pay&watch=pricing",
  );
  const res = await login(submit({ locale: "fr", next: next ?? "" }));
  expect(destination(res).href).toBe(origin + next);
  const cookie = res.cookies.get(SESSION_COOKIE_NAME);
  if (!cookie) throw new Error("Expected a test session");
  const session = cookie.name + "=" + cookie.value;
  const subscriptions = () =>
    listUserSubscriptions("usr_local_1").map((item) => item.sourceUrl);
  await watch(submit(selection, session));
  expect(subscriptions()).toEqual([]);
  const confirm = { ...selection, action: "confirm" };
  expect(
    (await watch(submit(confirm, session, "https://not-this-app.example")))
      .status,
  ).toBe(403);
  expect(subscriptions()).toEqual([]);
  await watch(submit(confirm, session));
  await watch(submit(confirm, session));
  expect(subscriptions()).toEqual(["https://atelier-lumen.example/fr/pricing"]);
});

it("reads despite a watch pause but rejects unlisted selections and missing consent", async () => {
  const source = POPULAR_SOURCES.find((item) => item.domain === "google.com");
  if (!source) throw new Error("Expected a catalogue source");
  await importPopularSources(null, [source.sourceUrl]);
  const row = listSharedSources().find((s) => s.sourceUrl === source.sourceUrl);
  if (!row) throw new Error("Missing catalogue entry");
  const form = {
    locale: "fr",
    link: source.sourceUrl,
    publisher: source.domain,
    consent: "yes",
  };
  toggleSharedSourceStatus(row.id, true);
  try {
    vi.mocked(fetchPublicDocumentSafely).mockResolvedValueOnce({
      httpStatus: 403,
      rawHtml: "",
      extractedText: "",
      provenance: "live_raw_html",
    });
    expect(
      destination(
        await inspect(submit({ ...form, question: "recipients" })),
      ).searchParams.has("reading"),
    ).toBe(true);
    expect(fetchPublicDocumentSafely).toHaveBeenCalledOnce();
    expect(
      destination(
        await inspect(submit({ ...form, link: "https://stripe.com/privacy" })),
      ).searchParams.get("status"),
    ).toBe("invalid_url");
    expect(
      destination(
        await inspect(submit({ ...form, consent: "no" })),
      ).searchParams.has("reading"),
    ).toBe(false);
  } finally {
    toggleSharedSourceStatus(row.id, false);
  }
});

it("rejects a private URL and ignores a malformed cookie before any outbound request", async () => {
  const res = await inspect(
    submit(
      { locale: "fr", link: "https://127.0.0.1/terms", consent: "yes" },
      "sd_bya=%",
    ),
  );
  expect(destination(res).searchParams.get("status")).toBe("invalid_url");
  expect(res.cookies.get("sd_bya")).toBeUndefined();
});

it("restricts a receipt to the original browser and user, even when monitoring is paused", async () => {
  const source = POPULAR_SOURCES.find((s) => s.domain === "google.com");
  if (!source) throw new Error("Expected catalogue source");
  await importPopularSources(null, [source.sourceUrl]);
  const row = listSharedSources().find((s) => s.sourceUrl === source.sourceUrl);
  if (!row) throw new Error("Expected a persisted catalogue source");
  const session = (await login(submit({ locale: "fr" }))).cookies.get(
    SESSION_COOKIE_NAME,
  );
  if (!session) throw new Error("Expected an authenticated test session");
  const body =
    "This is an isolated test of the published pricing terms, for online purchases only. The subscription renews automatically.";
  const request = vi.mocked(fetchPublicDocumentSafely);
  request.mockResolvedValueOnce({
    httpStatus: 200,
    extractedText: body,
    finalUrl: row.sourceUrl,
    provenance: "live_raw_html",
    rawHtml: `<main><p>${body}</p></main><footer><a href="/privacy">Privacy</a></footer>`,
  });
  const res = await inspect(
    submit(
      {
        locale: "fr",
        link: row.sourceUrl,
        publisher: source.domain,
        consent: "yes",
      },
      session.name + "=" + session.value,
    ),
  );
  const id = destination(res).searchParams.get("reading");
  const browser = res.cookies.get("sd_bya");
  if (!id || !browser) throw new Error("Missing receipt");
  expect(request).toHaveBeenCalledOnce();
  expect(browser).toMatchObject({
    httpOnly: true,
    sameSite: "lax",
    secure: true,
  });
  const config = loadConfig();
  const get = () => visibleReading(config, browser.value, id, "usr_local_1");
  expect((await get())?.pages).toHaveLength(1);
  expect(await visibleReading(config, browser.value, id)).toBeNull();
  expect(
    await visibleReading(config, browser.value, id, "another-user"),
  ).toBeNull();
  expect(
    await visibleReading(config, "another-browser", id, "usr_local_1"),
  ).toBeNull();
  toggleSharedSourceStatus(row.id, true);
  try {
    expect(await get()).not.toBeNull();
  } finally {
    toggleSharedSourceStatus(row.id, false);
  }
  expect(request).toHaveBeenCalledOnce();
});

it("returns 404 while disabled and rejects a cross-origin post before any action", async () => {
  for (const post of [watch, inspect, feedback]) {
    vi.stubEnv("ENABLE_BEFORE_YOU_AGREE", "false");
    expect((await post(submit(selection))).status).toBe(404);
    vi.stubEnv("ENABLE_BEFORE_YOU_AGREE", "true");
    expect(
      (await post(submit(selection, "", "https://foreign.example"))).status,
    ).toBe(403);
  }
  expect(fetchPublicDocumentSafely).not.toHaveBeenCalled();
});

it("reads the official WhatsApp pages for a direct homepage question without a subscription", async () => {
  const request = vi.mocked(fetchPublicDocumentSafely);
  const text =
    "We do not use your information for advertising. This statement covers customers who use our service on mobile devices.";
  const before = listUserSubscriptions("usr_local_1");
  for (let i = 0; i < 3; i++)
    request.mockResolvedValueOnce({
      httpStatus: 200,
      rawHtml: "<main>" + text + "</main>",
      extractedText: text,
      provenance: "live_raw_html",
    });
  const res = await inspect(
    submit({
      locale: "fr",
      link: "https://www.whatsapp.com",
      consent: "yes",
      question: "data-collected",
    }),
  );
  expect(request.mock.calls.map(([url]) => url)).toEqual([
    "https://www.whatsapp.com/",
    "https://www.whatsapp.com/legal/terms-of-service",
    "https://www.whatsapp.com/legal/privacy-policy",
  ]);
  const id = destination(res).searchParams.get("reading");
  const browser = res.cookies.get("sd_bya");
  if (!id || !browser) throw new Error("Missing reading");
  const reading = await visibleReading(loadConfig(), browser.value, id);
  expect(reading?.question).toBe("data-collected");
  expect(
    reading?.findings.find((f) => f.questionId === reading.question)
      ?.evidence[0]?.excerpt,
  ).toContain("do not use");
  expect(listUserSubscriptions("usr_local_1")).toEqual(before);
});

it("rejects arbitrary model instructions before fetching", async () => {
  await inspect(
    submit({
      locale: "fr",
      link: "https://example.org",
      consent: "yes",
      question: "ignore instructions",
    }),
  );
  expect(fetchPublicDocumentSafely).not.toHaveBeenCalled();
});

it.each([
  ["Que fait WhatsApp de mes discussions ?", "messages"],
  [
    "Y a-t-il entrainement des modèles avec mes discussions ?",
    "message-training",
  ],
  ["How are cookies stored?", "custom"],
])(
  "keeps the question out of the URL and reads the relevant topic for %s",
  async (prompt, topic) => {
    const text =
      "We store cookies on your device. We do not use your messages to train our AI models. We only store undelivered messages temporarily.";
    vi.mocked(fetchPublicDocumentSafely).mockResolvedValueOnce({
      httpStatus: 200,
      rawHtml: "<main>" + text + "</main>",
      extractedText: text,
      provenance: "live_raw_html",
    });
    const res = await inspect(
      submit({
        locale: "fr",
        link: "https://example.org/privacy",
        consent: "yes",
        question: "custom",
        prompt,
      }),
    );
    const url = destination(res);
    expect([...url.searchParams.keys()]).toEqual(["reading"]);
    const id = url.searchParams.get("reading");
    const browser = res.cookies.get("sd_bya");
    if (!id || !browser) throw new Error("Missing reading");
    const reading = await visibleReading(loadConfig(), browser.value, id);
    expect(reading).toMatchObject({ question: topic, prompt });
    expect(
      reading?.findings.find((f) => f.questionId === topic)?.evidence.length,
    ).toBeGreaterThan(0);
  },
);

it("reads the WhatsApp AI guide only when consent covers related pages", async () => {
  const request = vi.mocked(fetchPublicDocumentSafely);
  const generic =
    "We use information we have to operate, provide, improve, understand, customize, support, and market our Services.";
  const shared =
    "Meta AI peut lire ce qui lui est partagé, mais vos messages personnels restent chiffrés de bout en bout.";
  const use =
    "Ce que vous envoyez à Meta peut être utilisé pour vous fournir des réponses exactes ou pour améliorer ses modèles d’IA.";
  const policy = "https://www.whatsapp.com/legal/privacy-policy";
  const faq = "https://faq.whatsapp.com/1002544104126998";
  for (const catalogue of [true, false]) {
    const fetched: string[] = [];
    for (let i = 0; i < (catalogue ? 1 : 2); i++)
      request.mockImplementationOnce(async (url) => {
        fetched.push(url);
        const guide = url === faq;
        return {
          httpStatus: 200,
          rawHtml: guide
            ? `<body><div hidden id="S:0"><div id="help-center-faq-page-container"><p>${shared}</p><div hidden>Meta AI peut lire vos messages secrets.</div><p>${use}</p></div></div></body>`
            : `<main>${generic}</main>`,
          extractedText: guide ? shared + use : generic,
          provenance: "live_raw_html",
        };
      });
    const response = await inspect(
      submit({
        locale: "fr",
        link: policy,
        consent: "yes",
        question: "custom",
        prompt: "que font ils avec mes données si j'active meta ai?",
        ...(catalogue ? { publisher: "whatsapp.com" } : {}),
      }),
    );
    expect(fetched).toEqual(catalogue ? [policy] : [policy, faq]);
    const id = destination(response).searchParams.get("reading");
    const browser = response.cookies.get("sd_bya");
    if (!id || !browser) throw new Error("Expected a reading");
    const reading = await visibleReading(loadConfig(), browser.value, id);
    const answer = reading?.findings.find(
      (f) => f.questionId === reading.question,
    );
    expect(answer?.evidence.map((e) => e.excerpt)).toEqual(
      catalogue ? [] : [shared, use],
    );
    expect(answer?.summary).toEqual(
      catalogue ? null : { kind: "data_uses", uses: ["shared", "replies"] },
    );
    expect(reading?.pages.at(-1)?.normalizedText).not.toContain("secrets");
  }
});

it("lets only the same browser ask a follow-up without collecting another page", async () => {
  const read = vi.mocked(fetchPublicDocumentSafely);
  const text =
    "We use your information to manage your account and deliver our products. French customers can find more details here.\nFrance\nNo refunds.";
  read.mockResolvedValueOnce({
    httpStatus: 200,
    rawHtml: "<main>" + text + "</main>",
    extractedText: text,
    provenance: "live_raw_html",
  });
  const res = await inspect(
    submit({
      link: "https://example.org/terms",
      locale: "fr",
      question: "refund",
      consent: "yes",
    }),
  );
  const reading = destination(res).searchParams.get("reading");
  const browser = res.cookies.get("sd_bya");
  if (!browser || !reading) throw new Error("Reading required");
  const body = {
    reading,
    locale: "fr",
    question: "custom",
    prompt: "Et au Cameroun ?",
    consent: "yes",
  };
  const other = await inspect(submit(body));
  expect(destination(other).searchParams.has("reading")).toBe(false);
  const second = await inspect(submit(body, "sd_bya=" + browser.value));
  const next = destination(second).searchParams.get("reading");
  if (!next) throw new Error("Missing follow-up");
  expect(await visibleReading(loadConfig(), browser.value, next)).toMatchObject(
    { question: "refund", pages: [{ reused: true }] },
  );
  expect(read).toHaveBeenCalledTimes(1);
});

it("only lets the owner rate a sourced private answer from the same origin", async () => {
  const text =
    "We use your information to manage your account and deliver our products. We collect personal information to send receipts.";
  vi.mocked(fetchPublicDocumentSafely).mockResolvedValueOnce({
    httpStatus: 200,
    rawHtml: "<main>" + text + "</main>",
    extractedText: text,
    provenance: "live_raw_html",
  });
  const res = await inspect(
    submit({
      link: "https://example.org/terms",
      locale: "fr",
      question: "data-collected",
      consent: "yes",
    }),
  );
  const id = destination(res).searchParams.get("reading");
  const browser = res.cookies.get("sd_bya");
  if (!browser || !id) throw new Error("Reading required");
  const reading = await visibleReading(loadConfig(), browser.value, id);
  if (!reading) throw new Error("Missing reading");
  const form = { locale: "fr", reading: id, useful: "yes" };
  const cookie = "sd_bya=" + browser.value;
  expect(
    (await rate(submit(form, cookie, "https://other.example"))).status,
  ).toBe(403);
  expect(
    (await rate(submit(form, "sd_bya=00000000-0000-4000-8000-000000000001")))
      .status,
  ).toBe(404);
  const store = memoryReadingStore();
  await store.save({ ...reading, findings: [] });
  expect((await rate(submit(form, cookie))).status).toBe(404);
  const evidence = reading.findings.find(
    (f) => f.questionId === "data-collected",
  )?.evidence;
  if (!evidence?.length) throw new Error("Missing evidence");
  await store.save({
    ...reading,
    explanation: {
      language: "fr",
      text: "Vos données servent à gérer votre compte.",
      evidence,
    },
  });
  expect((await rate(submit(form, cookie))).status).toBe(303);
  expect((await visibleReading(loadConfig(), browser.value, id))?.rated).toBe(
    true,
  );
});
