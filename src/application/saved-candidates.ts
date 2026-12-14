import {
  coversTopic,
  matchesPublishedDocument,
  relatedPolicy,
} from "@/adapters/discovery-context-dev";
import { demoCatalogueSources } from "@/application/runtime-state";
import type {
  DiscoveredDocumentRecord,
  PostgresRepository,
} from "@/db/repository";
import type {
  DocumentCategory,
  VerifiedDocumentCandidate,
} from "@/domain/discovery";

export function savedCandidate(
  document: Pick<
    DiscoveredDocumentRecord,
    | "id"
    | "documentTitle"
    | "category"
    | "canonicalUrl"
    | "description"
    | "locale"
    | "region"
    | "curated"
  >,
): VerifiedDocumentCandidate {
  return {
    id: document.id,
    title: document.documentTitle,
    category: document.category,
    officialUrl: document.canonicalUrl,
    description: document.description,
    locale: document.locale,
    region: document.region,
    alreadyMonitored: false,
    verifiedBy: document.curated ? "curated_catalogue" : "provider_discovered",
  };
}

// Older records may point at a homepage or match only a search snippet.
// Recheck their eligibility also when an old selection is activated by ID.
export function eligibleSavedDocument(document: DiscoveredDocumentRecord) {
  return (
    document.curated ||
    document.direct ||
    matchesPublishedDocument(
      document.category,
      new URL(document.canonicalUrl),
      document.domain,
      document.documentTitle,
      document.description,
    )
  );
}

// Used by signed-in search and after login. Never load arbitrary IDs or
// personal links from the URL, and never trigger paid work during rendering.
export async function savedCandidates(
  repository: PostgresRepository | null,
  domain: string,
  categories: readonly DocumentCategory[],
) {
  if (!repository)
    return demoCatalogueSources()
      .filter(
        (source) =>
          source.domain === domain && categories.includes(source.category),
      )
      .map((source) =>
        savedCandidate({
          ...source,
          canonicalUrl: source.sourceUrl,
          description: "",
          locale: "en",
          region: "Global",
          curated: true,
        }),
      );
  const lookup = new Set(categories);
  for (const category of categories) {
    const related = relatedPolicy(category);
    if (related) lookup.add(related);
  }
  const documents = await repository.listDiscoveredDocuments({
    domain,
    categories: [...lookup],
  });
  return documents
    .filter(eligibleSavedDocument)
    .filter((doc) =>
      doc.curated
        ? categories.includes(doc.category)
        : categories.some((topic) =>
            coversTopic(topic, doc.category, doc.documentTitle),
          ),
    )
    .map(savedCandidate);
}
