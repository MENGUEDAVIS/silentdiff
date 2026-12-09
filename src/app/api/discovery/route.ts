import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ContextDevDiscoveryProvider,
  type ContextDevDiscoveryResult,
} from "@/adapters/discovery-context-dev";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import { loadConfig } from "@/config";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import { RepositoryError } from "@/db/repository";
import type {
  DocumentCategory,
  VerifiedDocumentCandidate,
} from "@/domain/discovery";
import { validateAndNormalizePublicUrl } from "@/domain/url";
import { getRuntimePostgresRepository } from "@/db/runtime";

const CategorySchema = z.enum([
  "tos",
  "privacy",
  "pricing",
  "api",
  "licenses",
  "other",
]);

const DiscoveryRequestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("domain"),
    domain: z.string().trim().min(1).max(255),
    categories: z.array(CategorySchema).min(1).max(2),
  }),
  z.object({
    mode: z.literal("direct"),
    url: z.string().trim().url().max(2048),
  }),
]);

function normalizeDomain(rawDomain: string): string {
  const withProtocol = /^https?:\/\//i.test(rawDomain)
    ? rawDomain
    : `https://${rawDomain}`;
  const normalized = validateAndNormalizePublicUrl(withProtocol, {
    allowHttp: true,
  });
  return normalized.hostname.replace(/^www\./, "");
}

function companyNameFromDomain(domain: string): string {
  const label = domain.split(".")[0] ?? domain;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export async function POST(request: Request): Promise<NextResponse> {
  const config = loadConfig();
  const cookieStore = await cookies();
  const session = verifySessionToken(
    cookieStore.get(SESSION_COOKIE_NAME)?.value,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );
  if (!session || session.role !== "user") {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = DiscoveryRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }

  try {
    const provider = config.contextDevApiKey
      ? new ContextDevDiscoveryProvider({
          apiKey: config.contextDevApiKey,
        })
      : null;

    if (parsed.data.mode === "direct") {
      if (config.demoMode) {
        return NextResponse.json(
          { error: "DISCOVERY_DISABLED_IN_DEMO" },
          { status: 503 },
        );
      }
      if (!provider) {
        return NextResponse.json(
          { error: "CONTEXT_DEV_NOT_CONFIGURED" },
          { status: 503 },
        );
      }
      let normalized: ReturnType<typeof validateAndNormalizePublicUrl>;
      try {
        normalized = validateAndNormalizePublicUrl(parsed.data.url);
      } catch {
        return NextResponse.json({ error: "INVALID_URL" }, { status: 400 });
      }
      const repository = config.demoMode
        ? null
        : getRuntimePostgresRepository();
      const reservation = repository
        ? await repository.reserveDiscoveryCredits(1, session.userId)
        : null;
      let discovery: Awaited<ReturnType<typeof provider.discoverDirect>>;
      try {
        discovery = await provider.discoverDirect(normalized.canonicalUrl);
        if (repository && reservation) {
          await repository.settleDiscoveryCredits(
            reservation.reservationId,
            discovery.creditsUsed,
          );
        }
      } catch (error) {
        if (repository && reservation) {
          await repository.refundDiscoveryCredits(reservation.reservationId);
        }
        throw error;
      }
      const candidate = discovery.candidate;
      if (!candidate) {
        return NextResponse.json({
          domain: normalized.hostname,
          candidates: [],
        });
      }
      const domain = normalized.hostname.replace(/^www\./, "");
      const records = repository
        ? await repository.upsertDiscoveredDocuments([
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
          ])
        : [];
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
    const categories: readonly DocumentCategory[] = parsed.data.categories;
    const repository = config.demoMode ? null : getRuntimePostgresRepository();
    const staticDocuments = PUBLIC_CATALOGUE_COMPANIES.filter(
      (company) => company.domain === domain,
    )
      .flatMap((company) => company.documents)
      .filter((document) => categories.includes(document.category));
    const persistedExisting = repository
      ? await repository.listDiscoveredDocuments({
          domain,
          categories,
        })
      : [];
    const existingCategories = new Set(
      persistedExisting.map((document) => document.category),
    );
    const missingCategories = categories.filter(
      (category) =>
        !existingCategories.has(category) &&
        !staticDocuments.some((document) => document.category === category),
    );
    let newlyDiscovered: ContextDevDiscoveryResult = {
      candidates: [],
      creditsUsed: 0,
    };
    const reservation =
      repository && missingCategories.length > 0
        ? await repository.reserveDiscoveryCredits(
            Math.min(3, missingCategories.length + 1),
            session.userId,
          )
        : null;
    try {
      if (missingCategories.length > 0 && provider && repository) {
        newlyDiscovered = await provider.discover({
          domain,
          categories: missingCategories,
        });
        if (reservation) {
          await repository.settleDiscoveryCredits(
            reservation.reservationId,
            newlyDiscovered.creditsUsed,
          );
        }
      } else if (missingCategories.length > 0 && !config.demoMode) {
        throw new RepositoryError(
          "NOT_FOUND",
          "Context.dev is not configured for live discovery.",
        );
      }
    } catch (error) {
      if (repository && reservation) {
        await repository.refundDiscoveryCredits(reservation.reservationId);
      }
      throw error;
    }
    const records = repository
      ? await repository.upsertDiscoveredDocuments(
          newlyDiscovered.candidates.map((candidate) => ({
            companyName: companyNameFromDomain(domain),
            domain,
            documentTitle: candidate.title,
            category: candidate.category,
            sourceUrl: candidate.officialUrl,
            description: candidate.description,
            locale: candidate.locale,
            region: candidate.region,
          })),
        )
      : [];
    const discovered =
      repository === null
        ? newlyDiscovered.candidates
        : records.map((document) => ({
            id: document.id,
            title: document.documentTitle,
            category: document.category,
            officialUrl: document.canonicalUrl,
            description: document.description,
            locale: document.locale,
            region: document.region,
            alreadyMonitored: false,
            verifiedBy: "provider_discovered" as const,
          }));
    const existingCandidates = persistedExisting.map((document) => ({
      id: document.id,
      title: document.documentTitle,
      category: document.category,
      officialUrl: document.canonicalUrl,
      description: document.description,
      locale: document.locale,
      region: document.region,
      alreadyMonitored: false,
      verifiedBy: "provider_discovered" as const,
    }));
    const candidates: VerifiedDocumentCandidate[] = [
      ...staticDocuments,
      ...existingCandidates,
      ...discovered,
    ];
    return NextResponse.json({
      domain,
      candidates: [
        ...new Map(
          candidates.map((candidate) => [candidate.officialUrl, candidate]),
        ).values(),
      ].slice(0, 6),
      source: persistedExisting.length > 0 ? "catalogue" : "context_dev",
    });
  } catch (error) {
    if (error instanceof RepositoryError) {
      const status =
        error.code === "RATE_LIMITED"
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
