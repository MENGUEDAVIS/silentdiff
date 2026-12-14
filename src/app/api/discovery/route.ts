import { resolvePublicDocument } from "@/adapters/public-document";
import { discoverSiteDocuments } from "@/adapters/discovery-site";
import {
  savedCandidate,
  savedCandidates,
} from "@/application/saved-candidates";
import { searchCatalogue } from "@/application/popular-catalogue";
import { popularDomain } from "@/data/popular-sources";
import { requestSession } from "@/application/request-session";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ContextDevDiscoveryProvider,
  humanizePath,
  inferCategory,
  documentPath,
  coversTopic,
} from "@/adapters/discovery-context-dev";
import { loadConfig } from "@/config";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import { RepositoryError } from "@/db/repository";
import {
  DOCUMENT_CATEGORIES,
  limitCandidates,
  type DocumentCategory,
  type VerifiedDocumentCandidate,
} from "@/domain/discovery";
import {
  publicDomain,
  UnsafeUrlError,
  validateAndNormalizePublicUrl,
} from "@/domain/url";
import { getRuntimePostgresRepository } from "@/db/runtime";

const CategorySchema = z.enum(DOCUMENT_CATEGORIES);

const DiscoveryRequestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("domain"),
    domain: z.string().trim().min(1).max(255),
    categories: z.array(CategorySchema).min(1).max(2),
  }),
  z.object({
    mode: z.literal("direct"),
    url: z.string().trim().url().max(2048),
    preview: z.boolean().optional(),
  }),
]);

function normalizeDomain(rawDomain: string): string {
  // Keep explicit domains for operator entries and paid discovery. A parent
  // company's shared policies apply only to curated catalogue results.
  if (rawDomain.includes(".")) return publicDomain(rawDomain);
  const known = PUBLIC_CATALOGUE_COMPANIES.find(
    (c) => c.name.toLowerCase() === rawDomain.toLowerCase(),
  );
  if (known) return known.domain;
  return popularDomain(rawDomain) ?? publicDomain(rawDomain);
}

function withWww(input: string) {
  return /^(?:https?:\/\/)?www\./i.test(input);
}

function companyNameFromDomain(domain: string): string {
  const label = domain.split(".")[0] ?? domain;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export async function POST(request: Request): Promise<NextResponse> {
  const config = loadConfig();
  const session = await requestSession(config, { checkAccount: true });
  const body: unknown = await request.json().catch(() => null);
  const parsed = DiscoveryRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }

  try {
    if (
      parsed.data.mode === "direct" &&
      (parsed.data.preview || config.demoMode)
    ) {
      // A supplied link is only a preview. The authenticated subscription
      // endpoint validates DNS, reserves credits and captures the first copy.
      const { hostname, canonicalUrl } = validateAndNormalizePublicUrl(
        parsed.data.url,
      );
      const url = new URL(canonicalUrl);
      const path = documentPath(url);
      const title = humanizePath(path).trim();
      const supplied: VerifiedDocumentCandidate = {
        id: "direct",
        title: (title || hostname).slice(0, 160),
        category: inferCategory(path),
        officialUrl: canonicalUrl,
        description: "",
        locale: "en",
        region: "Global",
        alreadyMonitored: false,
        verifiedBy: "user_supplied",
      };
      return NextResponse.json({
        domain: hostname,
        candidates: [supplied],
        simulated: config.demoMode,
      });
    }
    if (!session || session.role !== "user") {
      if (parsed.data.mode === "domain") {
        const domain = normalizeDomain(parsed.data.domain);
        const { candidates } = await searchCatalogue(
          config.demoMode ? null : getRuntimePostgresRepository(),
          domain,
          parsed.data.categories,
        );
        if (candidates.length)
          return NextResponse.json({ domain, candidates, source: "catalogue" });
        return NextResponse.json(
          {
            error: "UNAUTHORIZED",
            domain: withWww(parsed.data.domain) ? "www." + domain : domain,
          },
          { status: 401 },
        );
      }
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }
    const repository = config.demoMode ? null : getRuntimePostgresRepository();
    let siteRequested = false;
    let providerRequested = false;
    const provider =
      repository && config.contextDevApiKey
        ? new ContextDevDiscoveryProvider({
            apiKey: config.contextDevApiKey,
            reserveRequest: async () => {
              const firstCall = !providerRequested && !siteRequested;
              if (firstCall)
                await repository.assertVerifiedUser(session.userId);
              const { reservationId } =
                await repository.reserveDiscoveryCredits(
                  1,
                  session.userId,
                  firstCall,
                );
              providerRequested = true;
              return (used) =>
                repository.settleDiscoveryCredits(reservationId, used);
            },
          })
        : null;

    if (parsed.data.mode === "direct") {
      const normalized = validateAndNormalizePublicUrl(parsed.data.url);
      if (!provider || !repository) {
        return NextResponse.json(
          { error: "CONTEXT_DEV_NOT_CONFIGURED" },
          { status: 503 },
        );
      }
      await resolvePublicDocument(normalized.canonicalUrl);
      const discovery = await provider.discoverDirect(normalized.canonicalUrl);
      const candidate = discovery.candidate;
      if (!candidate) {
        return NextResponse.json({
          domain: normalized.hostname,
          candidates: [],
        });
      }
      const domain = normalized.hostname.replace(/^www\./, "");
      const records = await repository.upsertDiscoveredDocuments(
        [
          {
            companyName: companyNameFromDomain(domain),
            domain,
            documentTitle: candidate.title,
            category: candidate.category,
            sourceUrl: candidate.officialUrl,
            description: candidate.description,
            locale: candidate.locale,
            region: candidate.region,
          },
        ],
        "direct",
      );
      return NextResponse.json({
        domain,
        candidates: [
          records[0]
            ? {
                ...candidate,
                id: records[0].id,
                title: records[0].documentTitle,
                officialUrl: records[0].canonicalUrl,
              }
            : candidate,
        ],
        source: "context_dev",
      });
    }

    const domain = normalizeDomain(parsed.data.domain);
    const categories: readonly DocumentCategory[] = [
      ...new Set(parsed.data.categories),
    ];
    const catalogue = await searchCatalogue(repository, domain, categories);
    const persistedExisting = await savedCandidates(
      repository,
      domain,
      categories,
    );
    const missingCategories = categories.filter(
      (category) =>
        !catalogue.pausedCategories.has(category) &&
        !persistedExisting.some((document) =>
          document.verifiedBy === "curated_catalogue"
            ? document.category === category
            : coversTopic(category, document.category, document.title),
        ) &&
        !catalogue.candidates.some(
          (document) => document.category === category,
        ),
    );
    const hasCached =
      catalogue.candidates.length > 0 || persistedExisting.length > 0;
    let site: Awaited<ReturnType<typeof discoverSiteDocuments>> | undefined;
    let limited = false;
    if (repository && missingCategories.length) {
      try {
        await repository.beginSiteDiscovery(session.userId);
        siteRequested = true;
      } catch (error) {
        if (
          !hasCached ||
          !(error instanceof RepositoryError) ||
          error.code !== "RATE_LIMITED"
        )
          throw error;
        limited = true;
      }
      if (siteRequested) {
        site = await discoverSiteDocuments(
          domain,
          missingCategories,
          withWww(parsed.data.domain),
        );
      }
    }
    const linked = site?.candidates ?? [];
    const remaining = missingCategories.filter(
      (category) =>
        !linked.some((candidate) =>
          coversTopic(category, candidate.category, candidate.title),
        ),
    );
    const fallback =
      remaining.length && !limited && provider
        ? await provider.discover({
            domain,
            categories: remaining,
            hasExisting: linked.length > 0 || hasCached,
            excluded: new Set([
              ...(site?.excluded ?? []),
              ...persistedExisting.map((d) => d.officialUrl),
              ...catalogue.candidates.map((d) => d.officialUrl),
            ]),
          })
        : { candidates: [] };
    const newlyDiscovered = limitCandidates([
      ...linked,
      ...fallback.candidates,
    ]);
    const records =
      repository && newlyDiscovered.length
        ? await repository.upsertDiscoveredDocuments(
            newlyDiscovered.map((candidate) => ({
              companyName: companyNameFromDomain(domain),
              domain,
              documentTitle: candidate.title,
              category: candidate.category,
              sourceUrl: candidate.officialUrl,
              description: candidate.description,
              locale: candidate.locale,
              region: candidate.region,
            })),
            "domain",
          )
        : [];
    const discovered = [...persistedExisting, ...records.map(savedCandidate)];
    const candidates = new Map<string, VerifiedDocumentCandidate>();
    for (const document of [...catalogue.candidates, ...discovered]) {
      if (
        !catalogue.paused.has(document.officialUrl) &&
        !candidates.has(document.officialUrl)
      )
        candidates.set(document.officialUrl, document);
    }
    return NextResponse.json({
      domain,
      candidates: limitCandidates([...candidates.values()]),
      partial: limited || ("partial" in fallback && fallback.partial),
      source: providerRequested
        ? "context_dev"
        : linked.length
          ? "site"
          : "catalogue",
    });
  } catch (error) {
    if (error instanceof UnsafeUrlError) {
      if (error.code === "URL_FRAGMENT_ROUTE")
        return NextResponse.json({ error: error.code }, { status: 400 });
      return NextResponse.json(
        {
          error:
            parsed.data.mode === "domain" ? "INVALID_DOMAIN" : "INVALID_URL",
        },
        { status: 400 },
      );
    }
    if (error instanceof RepositoryError) {
      const status =
        error.code === "KILL_SWITCH_ACTIVE"
          ? 423
          : error.code === "EMAIL_VERIFICATION_REQUIRED"
            ? 403
            : error.code === "RATE_LIMITED"
              ? 429
              : error.code === "BUDGET_EXCEEDED"
                ? 402
                : error.code === "NOT_FOUND"
                  ? 503
                  : 500;
      return NextResponse.json({ error: error.code }, { status });
    }
    console.error("Document discovery failed.", error);
    return NextResponse.json({ error: "DISCOVERY_FAILED" }, { status: 502 });
  }
}
