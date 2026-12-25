import type { Service } from "@/domain/footprint";
import { footprintCatalogue } from "./footprint";
import type { Locale } from "@/i18n/messages";

export type Version = {
  url: string;
  sha256: string | null;
  captured: Date | null;
  quote: string | null;
  matches: boolean;
  recent: boolean;
};

// The only input to this batch is the published catalogue. A raw document,
// a visitor's choices and the text of their questions never cross this boundary.
export async function publicCheckup(
  locale: Locale,
  library?: {
    publicVersions: (
      references: readonly { url: string; quote?: string }[],
    ) => Promise<readonly Version[]>;
  },
): Promise<Service[]> {
  const catalogue = footprintCatalogue(locale);
  if (!library) return catalogue;
  const references = new Map<string, { url: string; quote?: string }>();
  for (const service of catalogue) {
    for (const { url } of service.documents) references.set(url, { url });
  }
  const claims = catalogue.flatMap((s) =>
    s.finding ? [{ url: s.finding.url, quote: s.finding.quote }] : [],
  );
  let versions: readonly Version[];
  try {
    versions = await library.publicVersions([
      ...references.values(),
      ...claims,
    ]);
  } catch {
    console.warn("Public checkup versions unavailable");
    versions = [];
  }
  const byUrl = new Map(versions.map((v) => [v.url, v]));
  function version(v?: Version) {
    if (!v?.sha256 || !v.captured) return;
    return {
      sha256: v.sha256,
      captured: v.captured.toISOString(),
      recent: v.recent,
    };
  }
  for (const s of catalogue) {
    for (const d of s.documents) d.version = version(byUrl.get(d.url));
    if (!s.finding) continue;
    const { url, quote } = s.finding;
    const v = versions.find((r) => r.url === url && r.quote === quote);
    if (!v?.matches || !v.sha256 || !v.captured) {
      // A changed or missing passage cannot substantiate the old advice.
      s.recheck = s.finding.url;
      delete s.finding;
    } else s.finding.version = version(v);
  }
  return catalogue;
}
