export type PublicVersion = {
  sha256: string;
  captured: string;
  recent: boolean;
};
export type Service = {
  id: string;
  name: string;
  readingName?: string;
  domain: string;
  aliases: string[];
  countries: string[];
  categories: string[];
  logo?: number;
  invert?: boolean;
  documents: {
    title: string;
    url: string;
    region: string;
    version?: PublicVersion;
  }[];
  recheck?: string;
  finding?: {
    version?: PublicVersion;
    scope: string;
    text: string;
    quote: string;
    url: string;
    date: string;
    region: string;
  };
};
export const inventoryLimit = 1500;
const chromeText =
  /^(?:google account|compte google|informations personnelles|personal info|données et confidentialité|data (?:and|&) privacy|contacts et partage|people (?:and|&) sharing|payments (?:and|&) subscriptions|paiements et abonnements|rechercher dans votre compte google|search google account|sécurité et connexion|security (?:and|&) sign.in|google apps|applications google|home|accueil|security|sécurité|privacy|confidentialité|terms|conditions(?: d’utilisation)?|help|aide|feedback|donner votre avis|tout(?:es)?|all|filtrer|filter|afficher plus|show more|search|rechercher|sign in with google|se connecter avec google|connexion avec google|linked account[s]?|comptes? associés?|access to your google account|accès à votre compte google|(?:vos |your )?(?:connexions|connections|applications et services tiers|third.party apps (?:and|&) services).*|\d+\s*(?:apps?|applications?|services?|connexions?|connections?).*)$/iu;

function key(label: string) {
  return label.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
}
function fold(value: string) {
  return key(value).normalize("NFD").replace(/\p{M}/gu, "");
}
function labels(s: Service) {
  return [s.name, s.domain, ...s.aliases].filter(Boolean);
}

// Allow one insertion, deletion, substitution or adjacent transposition in search only.
function close(a: string, b: string) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length)
    return (
      a.slice(i + Number(a.length > b.length)) ===
      b.slice(i + Number(b.length > a.length))
    );
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2))
  );
}
export function searchServices(services: Service[], query: string) {
  const q = fold(query);
  if (!q) return services;
  return services
    .flatMap((service) => {
      const terms = labels(service).map(fold);
      const rank = terms.includes(q)
        ? 0
        : terms.some((t) => t.includes(q))
          ? 1
          : terms.some((t) => close(q, t))
            ? 2
            : 3;
      return rank < 3 ? [{ service, rank }] : [];
    })
    .sort((a, b) => a.rank - b.rank)
    .map((item) => item.service);
}
export function parseServices(
  services: Service[],
  text: string,
  existing: Service[],
) {
  const lookup = new Map<string, Service | null>();
  for (const service of services)
    for (const value of labels(service)) {
      const k = key(value);
      if (!lookup.has(k)) lookup.set(k, service);
      else if (lookup.get(k)?.id !== service.id) lookup.set(k, null);
    }
  const seen = new Set(existing.map((s) => s.id));
  const added: Service[] = [];
  let ignored = 0,
    duplicates = 0;
  for (const raw of text.split(/[\r\n\t]+/u)) {
    const label = raw
      .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, "")
      .replace(/^\s*[•·]\s*/u, "")
      .replace(/\s+/gu, " ")
      .trim();
    if (!label) continue;
    if (
      label.length > 100 ||
      chromeText.test(label) ||
      !/\p{L}/u.test(label) ||
      /[@<>/?#=]|:\/\/|\d{8}/u.test(label)
    ) {
      ignored++;
      continue;
    }
    const k = key(label);
    const service = lookup.get(k) ?? {
      id: "custom:" + k,
      name: label,
      domain: "",
      categories: [],
      countries: [],
      aliases: [],
      documents: [],
    };
    if (seen.has(service.id)) {
      duplicates++;
      continue;
    }
    if (seen.size >= inventoryLimit) {
      ignored++;
      continue;
    }
    seen.add(service.id);
    added.push(service);
  }
  return { added, duplicates, ignored };
}
