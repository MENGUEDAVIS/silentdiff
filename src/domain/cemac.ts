import { mobileMoneySources } from "@/data/mobile-money";
import { validateAndNormalizePublicUrl } from "./url";

// Only public references go to search. A match is a review candidate.
export const regulations = {
  complaints: {
    terms:
      '"COBAC" "R-2020/06" traitement réclamations consommateurs services financiers filetype:pdf',
    copies: [
      "https://cnefcongo.cg/wp-content/uploads/bsk-pdf-manager/2023-11-23_125.pdf",
      "https://www.cnef-ge.org/images/blog_cnef/Reglament_COBAC_R_2020-06__RELATIVO_AL_TRATAMIENTO_DE_LAS_RECLAMACIONES_DE_LOS_CONSUMIDORES_DE_SERVICIOS_FINANCIEROS.pdf",
    ],
  },
  payments: {
    terms: '"04/18" "CEMAC" services de paiement COBAC filetype:pdf',
    copies: [
      "https://www.beac.int/wp-content/uploads/2019/07/REGLEMENT-N-04-18-CEMAC-UMAC-COBAC-du-21-d%C3%A9cembre-2018.pdf",
      mobileMoneySources.payments,
    ],
  },
};
export type Regulation = keyof typeof regulations;
export type ReviewCopy = { url: string; matches: boolean };
function matches(ref: Regulation, text: string) {
  const plain = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/gu, " ");
  const title = plain.slice(0, 1600);
  if (!/\barticle [1l]\b/u.test(plain) || !/\barticle 5\b/u.test(plain))
    return false;
  return ref === "complaints"
    ? /cobac.{0,20}2020[ /-]+06\b/u.test(title) &&
        /traitement des reclamations/u.test(title) &&
        /services financiers/u.test(title)
    : /services de paiement/u.test(title) &&
        /cemac|afrique centrale/u.test(title) &&
        /article 44\b.{0,550}tracabilite des reclamations/u.test(plain) &&
        /decembre 2018/u.test(plain);
}
export async function locateRegulation(
  ref: Regulation,
  read: (url: string) => Promise<string | null>,
  search: (query: string) => Promise<string[]>,
) {
  const source = regulations[ref];
  const results: ReviewCopy[] = [];
  async function inspect(url: string) {
    const text = await read(url);
    const ok = !!text && matches(ref, text);
    results.push({ url, matches: ok });
    return ok;
  }
  for (const url of source.copies) if (await inspect(url)) return results;
  for (const raw of await search(source.terms)) {
    let url: URL;
    try {
      url = new URL(validateAndNormalizePublicUrl(raw).canonicalUrl);
    } catch {
      continue;
    }
    if (
      url.protocol !== "https:" ||
      url.search ||
      url.port ||
      !url.pathname.toLowerCase().endsWith(".pdf") ||
      ![
        "beac.int",
        "www.beac.int",
        "cnefcongo.cg",
        "www.cnef-ge.org",
        "cnefcameroun.cm",
        "cemac.int",
        "www.cemac.int",
      ].includes(url.hostname) ||
      results.some((r) => r.url === url.href)
    )
      continue;
    if ((await inspect(url.href)) || results.length >= 4) break;
  }
  return results;
}
