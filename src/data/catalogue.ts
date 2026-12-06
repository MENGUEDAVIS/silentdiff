import type { DocumentCategory, VerifiedDocumentCandidate } from "@/domain/discovery";

export interface PublicCatalogueCompany {
  readonly slug: string;
  readonly name: string;
  readonly domain: string;
  readonly logoUrl: string;
  readonly invertInDark: boolean;
  readonly documents: readonly VerifiedDocumentCandidate[];
}

export const PUBLIC_CATALOGUE_COMPANIES: readonly PublicCatalogueCompany[] =
  Object.freeze([
    {
      slug: "stripe",
      name: "Stripe",
      domain: "stripe.com",
      logoUrl: "https://media.brand.dev/f84ec17d-0743-4adf-9692-5c8c7cf4c65f.svg",
      invertInDark: true,
      documents: [
        {
          id: "stripe-tos",
          title: "Stripe Services Agreement",
          category: "tos",
          officialUrl: "https://stripe.com/legal/ssa",
          description: "Main commercial agreement, account terms, and dispute resolution.",
          locale: "en",
          region: "Global",
          alreadyMonitored: true,
          verifiedBy: "curated_catalogue",
        },
        {
          id: "stripe-privacy",
          title: "Stripe Privacy Policy",
          category: "privacy",
          officialUrl: "https://stripe.com/privacy",
          description: "Personal data handling, sub-processors, and regional privacy rights.",
          locale: "en",
          region: "Global",
          alreadyMonitored: true,
          verifiedBy: "curated_catalogue",
        },
        {
          id: "stripe-pricing",
          title: "Stripe Pricing & Fees",
          category: "pricing",
          officialUrl: "https://stripe.com/pricing",
          description: "Card processing fees, billing tiers, and international conversion rates.",
          locale: "en",
          region: "Global",
          alreadyMonitored: true,
          verifiedBy: "curated_catalogue",
        },
      ],
    },
    {
      slug: "openai",
      name: "OpenAI",
      domain: "openai.com",
      logoUrl: "https://media.brand.dev/a7b47394-c02c-46a9-91f9-1c4837404086.svg",
      invertInDark: true,
      documents: [
        {
          id: "openai-tos",
          title: "Terms of Use",
          category: "tos",
          officialUrl: "https://openai.com/policies/terms-of-use/",
          description: "Consumer and service terms, content ownership, and arbitration.",
          locale: "en",
          region: "Global",
          alreadyMonitored: true,
          verifiedBy: "curated_catalogue",
        },
        {
          id: "openai-privacy",
          title: "Privacy Policy",
          category: "privacy",
          officialUrl: "https://openai.com/policies/privacy-policy/",
          description: "Data retention, model training controls, and regional notices.",
          locale: "en",
          region: "Global",
          alreadyMonitored: true,
          verifiedBy: "curated_catalogue",
        },
      ],
    },
    {
      slug: "github",
      name: "GitHub",
      domain: "github.com",
      logoUrl: "https://media.brand.dev/3b0c65ee-7044-4a6b-9d77-bf8c1e59e2fa.png",
      invertInDark: true,
      documents: [
        {
          id: "github-tos",
          title: "GitHub Terms of Service",
          category: "tos",
          officialUrl:
            "https://docs.github.com/site-policy/github-terms/github-terms-of-service",
          description: "Repository rights, acceptable use, and account termination rules.",
          locale: "en",
          region: "Global",
          alreadyMonitored: true,
          verifiedBy: "curated_catalogue",
        },
        {
          id: "github-privacy",
          title: "GitHub General Privacy Statement",
          category: "privacy",
          officialUrl:
            "https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement",
          description: "How GitHub collects, uses, and shares account and telemetry data.",
          locale: "en",
          region: "Global",
          alreadyMonitored: true,
          verifiedBy: "curated_catalogue",
        },
        {
          id: "github-pricing",
          title: "GitHub Plans & Pricing",
          category: "pricing",
          officialUrl: "https://github.com/pricing",
          description: "Team, Enterprise, Actions minutes, and Copilot billing.",
          locale: "en",
          region: "USD",
          alreadyMonitored: true,
          verifiedBy: "curated_catalogue",
        },
      ],
    },
    {
      slug: "anthropic",
      name: "Anthropic",
      domain: "anthropic.com",
      logoUrl: "https://media.brand.dev/dfc8aba1-bc98-4794-9071-5a33e460b0e5.svg",
      invertInDark: true,
      documents: [
        {
          id: "anthropic-tos",
          title: "Consumer & Commercial Terms",
          category: "tos",
          officialUrl: "https://www.anthropic.com/legal/consumer-terms",
          description: "Usage terms for Claude and the Anthropic API.",
          locale: "en",
          region: "Global",
          alreadyMonitored: true,
          verifiedBy: "curated_catalogue",
        },
        {
          id: "anthropic-privacy",
          title: "Privacy Policy",
          category: "privacy",
          officialUrl: "https://www.anthropic.com/legal/privacy",
          description: "Data retention, safety review, and privacy rights.",
          locale: "en",
          region: "Global",
          alreadyMonitored: true,
          verifiedBy: "curated_catalogue",
        },
      ],
    },
    {
      slug: "notion",
      name: "Notion",
      domain: "notion.so",
      logoUrl: "https://media.brand.dev/0a7f8891-c898-4781-9032-d0b2f53e15a5.svg",
      invertInDark: true,
      documents: [
        {
          id: "notion-tos",
          title: "Master Subscription Agreement",
          category: "tos",
          officialUrl: "https://www.notion.so/terms",
          description: "Workspace terms, customer data ownership, and billing.",
          locale: "en",
          region: "Global",
          alreadyMonitored: true,
          verifiedBy: "curated_catalogue",
        },
        {
          id: "notion-privacy",
          title: "Privacy Policy",
          category: "privacy",
          officialUrl: "https://www.notion.so/privacy",
          description: "Personal data processing, AI features, and regional compliance.",
          locale: "en",
          region: "Global",
          alreadyMonitored: true,
          verifiedBy: "curated_catalogue",
        },
      ],
    },
  ]);

/**
 * Looks up ONLY verified curated documents for a domain + categories.
 * Never fabricates or guesses URLs for unknown domains.
 */
export function lookupVerifiedCatalogueCandidates(
  rawDomain: string,
  categories: readonly DocumentCategory[],
): readonly VerifiedDocumentCandidate[] {
  const clean = rawDomain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0];

  const company = PUBLIC_CATALOGUE_COMPANIES.find((c) => c.domain === clean);
  if (!company) return [];
  const catSet = new Set(categories);
  return company.documents.filter((d) => catSet.has(d.category));
}
