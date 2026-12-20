import type { Locale } from "@/i18n/messages";
import type { LiveSubscription } from "./runtime-state";
import { buildCompanyBrief, demoCompanyPages } from "./company-brief";
import type { PostgresRepository } from "@/db/repository";
import { computeContentSha256 } from "@/fixtures/registry";
import type { CompanyBrief } from "@/domain/company-brief";

export async function personalBrief(
  company: unknown,
  watches: readonly LiveSubscription[],
  repo: Pick<PostgresRepository, "companyPages"> | null,
  country: string,
  locale: Locale,
) {
  if (typeof company !== "string" || !company) return;
  const urls = watches
    .filter((s) => s.domain === company && s.status !== "cancelled")
    .map((s) => s.sourceUrl);
  if (!urls.length) return;
  const pages = repo
    ? await repo.companyPages(company, urls)
    : demoCompanyPages(company, locale);
  return { domain: company, brief: buildCompanyBrief(pages, country, locale) };
}
export function briefVersion(brief: CompanyBrief) {
  return computeContentSha256(JSON.stringify(brief));
}
