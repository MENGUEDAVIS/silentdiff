import { resolveCompanyIcon } from "@/adapters/brand-context-dev";
import {
  addCatalogueSource,
  listSharedSources,
} from "@/application/runtime-state";
import {
  PUBLIC_CATALOGUE_COMPANIES,
  lookupVerifiedCatalogueCandidates,
  type PublicCatalogueCompany,
} from "@/data/catalogue";
import { POPULAR_SOURCES, cataloguePublisher } from "@/data/popular-sources";
import type { PostgresRepository } from "@/db/repository";
import type {
  DocumentCategory,
  VerifiedDocumentCandidate,
} from "@/domain/discovery";

// Import only the bundled public documents. There is no provider call,
// subscription, or credit reservation until someone chooses to subscribe.
export async function importPopularSources(
  repository: PostgresRepository | null,
  selection: readonly string[] = POPULAR_SOURCES.map((s) => s.sourceUrl),
) {
  const requested = new Set(selection);
  const pages = POPULAR_SOURCES.filter((s) => requested.has(s.sourceUrl)).map(
    (s) => ({
      ...s,
      ...resolveCompanyIcon(s.domain),
    }),
  );
  if (!pages.length || pages.length !== selection.length) return null;
  if (!repository)
    return pages.filter((page) =>
      addCatalogueSource({ ...page, name: page.companyName }),
    ).length;
  return repository.withContextMonitorLocks(
    selection,
    (locked) => locked.addAdminSources(pages),
    { reserveCapacityLock: false },
  );
}

// Public previews use trusted labels and URLs from the bundle. The database
// supplies only the IDs and pause states of explicitly listed pages.
async function readCatalogue(
  repository: PostgresRepository | null,
  domain?: string,
) {
  const pages = POPULAR_SOURCES.filter((s) => !domain || s.domain === domain);
  const paused = new Set<string>();
  if (!pages.length) return { companies: PUBLIC_CATALOGUE_COMPANIES, paused };
  const listed = repository
    ? await repository.listCatalogueEntries(pages.map((s) => s.sourceUrl))
    : listSharedSources().filter((s) => s.listedByAdmin);
  const entries = new Map(listed.map((s) => [s.sourceUrl, s]));
  const companies = new Map(
    PUBLIC_CATALOGUE_COMPANIES.map((c) => [c.domain, c]),
  );
  for (const page of pages) {
    const entry = entries.get(page.sourceUrl);
    if (!entry) continue;
    if (entry.pausedByAdmin) {
      paused.add(page.sourceUrl);
      continue;
    }
    const company = companies.get(page.domain) ?? {
      name: page.companyName,
      slug: page.domain,
      domain: page.domain,
      ...resolveCompanyIcon(page.domain),
      documents: [],
    };
    const document: VerifiedDocumentCandidate = {
      id: entry.id,
      title: page.documentTitle,
      category: page.category,
      officialUrl: page.sourceUrl,
      description: "",
      locale: page.locale,
      region: page.region,
      alreadyMonitored: false,
      verifiedBy: "curated_catalogue",
    };
    companies.set(page.domain, {
      ...company,
      documents: [...company.documents, document],
    });
  }
  return { companies: [...companies.values()], paused };
}

export async function publicCatalogue(
  repository: PostgresRepository | null,
): Promise<readonly PublicCatalogueCompany[]> {
  return (await readCatalogue(repository)).companies;
}

export async function searchCatalogue(
  repository: PostgresRepository | null,
  domain: string,
  categories: readonly DocumentCategory[],
) {
  const publisher = cataloguePublisher(domain);
  const { companies, paused } = await readCatalogue(
    repository,
    publisher.domain,
  );
  const allowed = categories.filter(
    (category) => !publisher.privacyOnly || category === "privacy",
  );
  const candidates = lookupVerifiedCatalogueCandidates(
    publisher.domain,
    allowed,
    companies,
  );
  const pausedCategories = new Set<DocumentCategory>(
    POPULAR_SOURCES.filter(
      (page) => paused.has(page.sourceUrl) && allowed.includes(page.category),
    ).map((page) => page.category),
  );
  return { candidates, paused, pausedCategories };
}
