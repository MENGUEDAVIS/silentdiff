import { inventoryLimit } from "@/domain/footprint";
import { footprintCatalogue } from "./footprint";
import { publicCheckup } from "./footprint-evidence";

// Only already public document versions, never a person's saved footprint.
export async function mobileCatalogue(
  library?: Parameters<typeof publicCheckup>[1],
) {
  const english = new Map(
    footprintCatalogue("en").map((s) => [s.id, s.categories]),
  );
  const services = (await publicCheckup("fr", library))
    .filter(
      (s) =>
        s.documents.length > 0 &&
        (!s.countries.length ||
          s.countries.some((c) => c === "CM" || c === "FR")),
    )
    .map(({ id, name, aliases, countries, categories, domain, documents }) => ({
      id,
      name,
      aliases,
      countries,
      categories,
      domain,
      en: english.get(id) ?? categories,
      documents: documents.map(({ title, url, region, version }) => ({
        title,
        url,
        region,
        version,
      })),
    }));
  return { schema: 1, inventoryLimit, services };
}
