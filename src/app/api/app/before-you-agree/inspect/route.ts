import { MAX_READING_PAGES } from "@/domain/reading-questions";
import { resolveService } from "@/application/service-resolution";
import { paymentIncident } from "@/domain/payment-incident";
import { needsTopic, looksLikeQuestion } from "@/domain/reading-clarification";
import { precisionOptions } from "@/i18n/reading-precision";
import type { ReadingPrecision } from "@/application/reading-precision";
import { personalize, readingProfiles } from "@/application/reading-profile";
import { contextKey } from "@/domain/reading-profile";
import { followUp } from "@/application/reading-follow-up";
import { beforeYouAgreeCopy } from "@/i18n/before-you-agree";
import { asksAboutMetaAI, WHATSAPP_AI_HELP } from "@/domain/reading-privacy";
import { randomUUID } from "node:crypto";
import { networkHash } from "@/application/network-hash";
import { NextResponse } from "next/server";
import { z } from "zod";
import { readCookieFromRequest } from "@/application/auth";
import {
  exactService,
  serviceName,
  knownPublisher,
  readingUrl,
  resolveReadingQuery,
} from "@/application/before-you-agree";
import { buildPublicRedirectUrl } from "@/application/http";
import { unavailableReadingUrls } from "@/application/reading-access";
import { requestSession } from "@/application/request-session";
import {
  claimDetail,
  browserReadingOwner,
  collectSuppliedReading,
  singleRegionFindings,
  memoryReadingStore,
  visibleReading,
} from "@/application/supplied-reading";
import {
  readingContext,
  permittedReadingUrl,
} from "@/application/reading-context";
import { answerReading } from "@/application/reading-answer";
import {
  LIVE_QUESTIONS,
  QUESTION_LENGTH,
  questionTopic,
} from "@/domain/reading-questions";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import {
  contextAvailable,
  contextSnapshot,
} from "@/application/context-snapshot";
import { converseBedrock } from "@/adapters/ai-explainer";
import {
  researchPages,
  type ResumeResearch,
} from "@/application/research-agent";

export const dynamic = "force-dynamic";

const BROWSER_COOKIE = "sd_bya";

export async function POST(request: Request) {
  const config = loadConfig();
  if (!config.flags.enableBeforeYouAgree) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  if (request.headers.get("origin") !== config.appBaseUrl) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const form = await request.formData().catch(() => null);
  const locale = form?.get("locale") === "fr" ? "fr" : "en";
  const home = "/" + locale + "/before-you-agree/lecture";
  const interactive = request.headers.get("accept") === "application/json";
  const back = (suffix = "") =>
    interactive
      ? NextResponse.json(
          { next: home + suffix },
          { headers: { "Cache-Control": "private, no-store" } },
        )
      : NextResponse.redirect(buildPublicRedirectUrl(home + suffix), {
          status: 303,
          headers: { "Cache-Control": "private, no-store" },
        });
  if (form?.get("consent") !== "yes") return back();

  const selected = z
    .enum([...LIVE_QUESTIONS, "overview", "custom"])
    .safeParse(form.get("question") ?? "overview");
  if (!selected.success || form.getAll("question").length > 1)
    return back("?status=invalid_url");
  const free =
    selected.data === "custom"
      ? z
          .string()
          .trim()
          .min(5)
          .max(QUESTION_LENGTH)
          .regex(/^[^\p{Cc}\p{Cf}@]+$/u)
          .refine((value) => !/(?:https?:|www\.|\d{7,})/iu.test(value))
          .safeParse(form.get("prompt"))
      : null;
  if (free && (!free.success || form.getAll("prompt").length !== 1))
    return back("?status=invalid_question");

  const invalid = () => back("?status=invalid_url");
  const stored = z
    .uuid()
    .safeParse(readCookieFromRequest(request, BROWSER_COOKIE));
  const browserId = stored.success ? stored.data : randomUUID();
  const session = await requestSession(config, { request });
  const ref = form.get("reading");
  const previous =
    typeof ref === "string" && z.uuid().safeParse(ref).success && stored.success
      ? await visibleReading(config, browserId, ref, session?.userId)
      : undefined;
  if (ref !== null && (!previous || form.has("link") || form.has("publisher")))
    return invalid();
  let prompt = followUp(previous, free?.data, locale);
  if (previous?.precision) {
    if (
      !previous.question ||
      form.has("question") ||
      form.has("prompt") ||
      form.getAll("detail").length !== 1
    )
      return invalid();
    const option = precisionOptions(previous.precision.field, locale).find(
      (o) => o.value === form.get("detail"),
    );
    if (!option) return invalid();
    const original =
      previous.prompt ??
      beforeYouAgreeCopy(locale).questions[previous.question];
    if (!original) return invalid();
    prompt = original + " · " + option.label;
  } else if (form.has("detail")) {
    if (
      previous?.resolvedDetail &&
      previous.resolvedDetail === form.get("detail") &&
      form.getAll("detail").length === 1 &&
      !form.has("question") &&
      !form.has("prompt")
    )
      return back("?reading=" + previous.id);
    return invalid();
  }
  let precision: ReadingPrecision | undefined;
  const topic = prompt ? questionTopic(prompt) : selected.data;
  const question =
    previous?.precision && previous.question
      ? previous.question
      : topic === "custom" &&
          previous?.question &&
          !paymentIncident(prompt ?? "") &&
          /^(?:et |and |what about |qu.en est.il )/iu.test(prompt ?? "")
        ? previous.question
        : topic;
  if (!previous && free?.data && needsTopic(free.data))
    return back("?status=clarify_topic");
  let originalPrompt = previous?.precision
    ? previous.originalPrompt
    : undefined;
  const country = form.get("readingCountry");
  const activity = form.get("readingProfile");
  if ((country !== null || activity !== null) && question !== "overview") {
    if (
      previous?.precision ||
      session?.role !== "user" ||
      form.getAll("readingCountry").length > 1 ||
      form.getAll("readingProfile").length > 1
    )
      return back("?status=profile_changed");
    const prefs = await readingProfiles(config, browserId).get(session.userId);
    if (
      (country !== null && country !== prefs.country) ||
      (activity !== null && activity !== contextKey(prefs))
    )
      return back("?status=profile_changed");
    const original = prompt ?? beforeYouAgreeCopy(locale).questions[question];
    if (original) {
      originalPrompt = original;
      prompt = personalize(
        original,
        {
          ...prefs,
          country: country ? prefs.country : "",
          activity: activity ? prefs.activity : "",
        },
        locale,
      );
    }
  }
  const raw = previous
    ? [previous.precision?.researchRoot ?? previous.pages[0]?.canonicalUrl]
    : form.getAll("link");
  if (!raw.length || raw.length > MAX_READING_PAGES) return invalid();
  const slug = form.get("publisher");
  const publisher = typeof slug === "string" ? knownPublisher(slug) : null;
  if (!publisher && (slug !== null || raw.length > 1)) return invalid();
  const repository = config.demoMode ? null : getRuntimePostgresRepository();
  const bearer = config.awsBearerTokenBedrock;
  const model = config.readingDocumentModel;
  let resumeResearch: ResumeResearch | undefined;
  let interrupted = false;
  let planningAttempts = 0;
  let fetches = 0;
  const now = new Date();
  const context =
    repository && config.contextDevApiKey
      ? readingContext({
          onUnavailable: () => {
            interrupted = true;
          },
          apiKey: config.contextDevApiKey,
          ledger: repository,
          maps: repository.researchMaps,
          question,
          now: () => new Date(),
          onExtract: () => {
            fetches++;
          },
        })
      : undefined;
  let requestedService = previous?.requestedService;
  const planningEnabled = !!(
    model &&
    bearer &&
    config.flags.enableReadingAi &&
    config.aiProvider === "bedrock" &&
    question !== "overview"
  );
  async function plan(system: string, userPrompt: string) {
    if (!repository || !model || !bearer) return null;
    if (
      !(await repository.reserveReadingModelCall(config.readingModelDailyCap))
    ) {
      return null;
    }
    planningAttempts++;
    try {
      return await converseBedrock({
        system,
        userPrompt,
        model,
        bearer,
        region: config.awsRegion,
        signal: AbortSignal.timeout(15000),
        onUsage: (usage) =>
          repository.recordAiUsage({
            ...usage,
            scope: "reading",
          }),
      });
    } catch {
      console.warn("Reading planner unavailable.");
      return null;
    }
  }
  let release: (() => boolean) | undefined;
  // Searching by name can end in a clarification. Charge the reading
  // allowance only when collection starts, even across separate requests.
  async function authorized(prefix: "" | "discovery:" = "") {
    if (!repository) return false;
    return repository.reserveReadingSubjects([
      prefix + "browser:" + browserReadingOwner(config, browserId),
      prefix + "ip:" + networkHash(request, config.sessionSecret),
    ]);
  }
  function rememberBrowser(response: NextResponse) {
    if (!stored.success)
      response.cookies.set(BROWSER_COOKIE, browserId, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 400,
        secure: config.appBaseUrl.startsWith("https:"),
      });
    return response;
  }
  try {
    const links: string[] = [];
    const regions = new Map<string, string>();
    for (const item of raw) {
      if (typeof item !== "string") return invalid();
      const value = item.trim();
      let url = readingUrl(value);
      if (!url && looksLikeQuestion(value)) return invalid();
      if (!url && !publisher && !previous && serviceName(value)) {
        requestedService = value;
        url = exactService(value, prompt, locale) ?? null;
        if (!url) {
          const local = resolveReadingQuery(value);
          if (local.kind === "choices") {
            if (!interactive) return invalid();
            return NextResponse.json(
              {
                choices: local.choices.map(({ domain, name }) => ({
                  domain,
                  name,
                })),
              },
              { headers: { "Cache-Control": "private, no-store" } },
            );
          }
        }
        if (!url && context && repository) {
          if ((await repository.getInstanceSettings()).killSwitchActive)
            return back("?status=unavailable");
          if (!(await authorized("discovery:"))) return back("?status=limited");
          const resolution = await resolveService(
            value,
            await context.findService(value),
            planningEnabled ? plan : undefined,
          );
          url = resolution.url ?? null;
          if (!url && interactive && resolution.choices.length)
            return rememberBrowser(
              NextResponse.json(
                { choices: resolution.choices },
                { headers: { "Cache-Control": "private, no-store" } },
              ),
            );
          if (!url && interrupted) return back("?status=unavailable");
        }
      }
      if (!url) return invalid();
      if (publisher) {
        const doc = publisher.documents.find((d) => d.url === url);
        if (!doc) return invalid();
        regions.set(url, doc.region);
      }
      links.push(url);
    }
    const [link, ...extra] = links;
    if (!link) return invalid();
    const confirmedName = form.get("serviceName");
    // The label is untrusted context only. It never selects or authorizes a URL.
    if (
      !previous &&
      !publisher &&
      typeof confirmedName === "string" &&
      serviceName(confirmedName)
    )
      requestedService = confirmedName;
    const resolved = resolveReadingQuery(link);
    if (
      resolved.kind === "choices" &&
      resolved.choices[0]?.slug === "atelier-lumen"
    ) {
      if (interactive)
        return NextResponse.json({
          next: "/" + locale + "/before-you-agree/atelier-lumen",
        });
      return NextResponse.redirect(
        buildPublicRedirectUrl(
          "/" + locale + "/before-you-agree/atelier-lumen",
        ),
        303,
      );
    }
    // A known homepage may link only to the marketing overview. Prefer the
    // publisher's current, worldwide legal documents within the consent limit.
    const homeUrl = new URL(link);
    const choice =
      resolved.kind === "choices" && resolved.choices.length === 1
        ? resolved.choices[0]
        : undefined;
    const metaHelp =
      !publisher &&
      !homeUrl.search &&
      ["whatsapp.com", "www.whatsapp.com"].includes(homeUrl.hostname) &&
      ["/", "/legal/privacy-policy", "/legal/privacy-policy/"].includes(
        homeUrl.pathname,
      ) &&
      asksAboutMetaAI(prompt);
    const official =
      !publisher && choice && homeUrl.pathname === "/" && !homeUrl.search
        ? knownPublisher(choice.slug)
            ?.documents.filter(
              (doc) =>
                doc.region === "Global" &&
                (!metaHelp || doc.category === "privacy") &&
                new URL(doc.url).hostname.replace(/^www\./u, "") ===
                  homeUrl.hostname.replace(/^www\./u, "") &&
                (question === "price"
                  ? doc.category === "pricing"
                  : doc.category === "privacy" || doc.category === "tos"),
            )
            .sort(
              (a, b) =>
                Number(b.locale === locale) - Number(a.locale === locale),
            )
            .filter(
              (doc, i, docs) =>
                docs.findIndex((other) => other.category === doc.category) ===
                i,
            )
            .slice(0, 2)
            .map((doc) => doc.url)
        : undefined;
    const related = metaHelp
      ? [WHATSAPP_AI_HELP, ...(official ?? [])]
      : official;
    if (!previous && links.some((url) => !permittedReadingUrl(url)))
      return invalid();
    if (!previous && !contextAvailable(context))
      return back("?status=unavailable");
    if ((await unavailableReadingUrls(repository, links)).size)
      return back("?status=unavailable");

    if (previous?.precision) {
      release = claimDetail(previous);
      if (!release) return back("?reading=" + previous.id);
    }
    const store = memoryReadingStore();
    const collected = await collectSuppliedReading({
      previous: previous ?? undefined,
      search: repository
        ? (url, terms, now) => repository.searchPublicPolicies(url, terms, now)
        : undefined,
      lookup: repository
        ? (url, now) => repository.latestPublicPolicy(url, now)
        : undefined,
      context,
      research:
        repository && context && planningEnabled && !homeUrl.search
          ? async (seeds, remainingReads) => {
              if (remainingReads && !(await authorized("discovery:")))
                return [];
              return researchPages({
                remainingReads,
                searchBudget: previous?.precision?.searchBudget,
                onUnavailable: () => {
                  interrupted = true;
                },
                onResume: (resume) => {
                  resumeResearch = resume;
                },
                seeds,
                requestedService,
                onClarify: (value) => {
                  precision = value;
                },
                context,
                library: repository,
                now,
                prompt:
                  prompt ??
                  beforeYouAgreeCopy(locale).questions[question] ??
                  question,
                plan,
              });
            }
          : undefined,
      prompt,
      question,
      holderId: browserId,
      ownerKey: browserReadingOwner(config, browserId, session?.userId),
      ipHash: networkHash(request, config.sessionSecret),
      rawUrl: link,
      extraUrls: publisher ? extra : undefined,
      suggestedUrls: !publisher && related?.length ? related : undefined,
      regions,
      now,
      read: (url) => contextSnapshot(url, context),
      store: {
        load: store.load,
        async save(reading) {
          reading = {
            ...reading,
            requestedService: requestedService ?? homeUrl.hostname,
          };
          let pages =
            previous?.precision && reading.pages.every((p) => p.reused)
              ? reading.pages
              : ((await repository?.archiveReadingPages(reading)) ??
                reading.pages);
          const socket = config.readingEmbeddingSocket;
          const generate = async (): Promise<
            Awaited<ReturnType<typeof answerReading>>
          > =>
            repository && !precision && question !== "overview"
              ? await answerReading(
                  { ...reading, pages },
                  question,
                  locale,
                  config,
                  (limit) => repository.reserveReadingModelCall(limit),
                  fetch,
                  (usage) =>
                    repository.recordAiUsage({ ...usage, scope: "reading" }),
                  socket
                    ? (query, texts) =>
                        repository.rankReadingVectors(socket, query, texts)
                    : undefined,
                )
              : { attempts: 0, explanation: undefined };
          let result = await generate();
          if (
            repository &&
            resumeResearch &&
            result.decisions?.length &&
            result.decisions.every(
              (d) =>
                !!d.coverage ||
                d.reason === "no_evidence" ||
                d.reason === "abstained" ||
                d.reason === "review_rejected" ||
                d.reason === "unsupported",
            )
          ) {
            const more = await resumeResearch(
              result.decisions.map((d) => ({
                area: d.area,
                gap: d.reviewGap ?? d.coverage ?? d.reason,
                target: d.reviewTarget,
              })),
            );
            if (more.some((p) => p.quality !== "complete_capture"))
              interrupted = true;
            if (more.some((p) => p.quality === "complete_capture")) {
              const combined = [...reading.pages, ...more];
              reading = {
                ...reading,
                pages: combined,
                findings: singleRegionFindings(combined, reading.prompt),
              };
              pages = [
                ...pages,
                ...(await repository.archiveReadingPages({
                  pages: more,
                  createdAt: reading.createdAt,
                })),
              ];
              const next = await generate();
              const previousDecisions = result.decisions;
              result = {
                ...next,
                attempts: result.attempts + next.attempts,
                decisions: next.decisions?.map((d) => {
                  const first = previousDecisions.find(
                    (item) => item.area === d.area,
                  );
                  if (
                    first?.coverage === "partial" &&
                    first.answer &&
                    d.reason &&
                    [
                      "budget",
                      "provider_error",
                      "format",
                      "too_many",
                      "length",
                    ].includes(d.reason)
                  )
                    return { ...first, incomplete: true };
                  return d;
                }),
              };
            }
          }
          if (
            result.decisions &&
            (interrupted ||
              reading.pages.some((p) => p.quality !== "complete_capture"))
          ) {
            result = {
              ...result,
              decisions: result.decisions.map((d) =>
                d.coverage === "not_specified"
                  ? {
                      ...d,
                      coverage: undefined,
                      reason: "no_evidence" as const,
                      incomplete: true,
                    }
                  : { ...d, incomplete: true },
              ),
            };
          }
          if (repository)
            await repository.recordReadingUsage(
              {
                continuation: !!previous?.precision,
                readerHash: browserReadingOwner(config, browserId),
                question,
                pages: reading.pages,
                createdAt: reading.createdAt,
                fetches,
                bedrockAttempts: planningAttempts + result.attempts,
                bedrockSuccesses:
                  result.decisions?.filter(
                    (item) => item.answer || item.coverage === "not_specified",
                  ).length ??
                  result.regionalAnswers?.length ??
                  (result.explanation ? 1 : 0),
              },
              true,
            );
          await store.save({
            ...reading,
            precision,
            originalPrompt,
            resolvedDetail: previous?.precision
              ? String(form.get("detail"))
              : undefined,
            pages: repository
              ? await Promise.all(
                  reading.pages.map(async (page) => ({
                    ...page,
                    comparison: await repository.library.comparison(page),
                  })),
                )
              : reading.pages,
            question: question === "overview" ? undefined : question,
            explanation: result.explanation,
            regionalAnswers: result.regionalAnswers,
            decisions: result.decisions,
            asked: previous?.precision ? prompt : free?.data,
            history: previous?.precision
              ? previous.history
              : previous?.question
                ? [
                    ...(previous.history ?? []),
                    {
                      id: previous.id,
                      prompt:
                        previous.asked ??
                        previous.prompt ??
                        beforeYouAgreeCopy(locale).questions[
                          previous.question
                        ] ??
                        previous.question,
                    },
                  ].slice(-4)
                : undefined,
          });
        },
      },
      reserve: release
        ? () => true
        : repository
          ? () => authorized()
          : undefined,
    });
    const response = back(
      collected.ok
        ? "?reading=" + collected.reading.id
        : "?status=" + collected.error,
    );
    return collected.ok ? rememberBrowser(response) : response;
  } catch {
    console.error("Could not complete a personal reading.");
    return back("?status=unavailable");
  } finally {
    release?.();
  }
}
