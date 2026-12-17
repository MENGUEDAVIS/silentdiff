import { catalogueIcon, type CompanyIcon } from "@/data/popular-sources";
import { publicDomain, UnsafeUrlError } from "@/domain/url";

const fallback = Object.freeze({ logoUrl: "/logo.png", invertInDark: false });

// Legacy rows have the SilentDiff placeholder. Resolve them at read time
// without changing the source, its monitoring state or a custom icon.
export function resolveCompanyIcon(
  rawDomainOrUrl: string,
  stored?: CompanyIcon,
): CompanyIcon {
  if (stored?.logoUrl && stored.logoUrl !== fallback.logoUrl) {
    return { logoUrl: stored.logoUrl, invertInDark: stored.invertInDark };
  }
  try {
    return catalogueIcon(publicDomain(rawDomainOrUrl)) ?? fallback;
  } catch (error) {
    // A malformed historical URL must not hide every other source.
    if (error instanceof UnsafeUrlError) return fallback;
    throw error;
  }
}
