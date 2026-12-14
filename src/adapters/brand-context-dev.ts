import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";

// A logo must never trigger a billable brand lookup during activation.
export function resolveCompanyIcon(rawDomainOrUrl: string) {
  const domain = rawDomainOrUrl
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0];
  const company = PUBLIC_CATALOGUE_COMPANIES.find((c) => c.domain === domain);
  return {
    logoUrl: company?.logoUrl ?? "/logo.png",
    invertInDark: company?.invertInDark ?? false,
  };
}
