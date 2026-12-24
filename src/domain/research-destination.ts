import { UnsafeUrlError, validateAndNormalizePublicUrl } from "./url";
import { researchLink, regionalPath } from "./reading-research";
import { compatibleReadingLink } from "@/adapters/public-html";

// A changed path is a new document. Never attach its evidence to the old URL.
export function researchDestination(raw: string, target: string) {
  try {
    const source = new URL(validateAndNormalizePublicUrl(raw).canonicalUrl);
    const url = new URL(validateAndNormalizePublicUrl(target).canonicalUrl);
    if (source.href === url.href) return source.href;
    if (
      source.search ||
      url.search ||
      url.protocol !== "https:" ||
      source.hostname.replace(/^www\./, "") !==
        url.hostname.replace(/^www\./, "")
    )
      return;
    if (source.pathname.replace(/\/$/, "") === url.pathname.replace(/\/$/, ""))
      return url.href;
    if (
      market(source) !== market(url) ||
      regionalPath(source) !== regionalPath(url) ||
      !compatibleReadingLink(source, url)
    )
      return;
    return researchLink(source, url.href, true, { area: regionalPath(source) });
  } catch (error) {
    if (!(error instanceof UnsafeUrlError)) throw error;
    return;
  }
}
function market(url: URL) {
  return /^\/([a-z]{2}(?:[-/][a-z]{2})?)(?:\/|$)/iu
    .exec(url.pathname)?.[1]
    ?.toLowerCase();
}
