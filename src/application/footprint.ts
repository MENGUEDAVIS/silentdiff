import marks from "@/data/footprint-logos.json";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import { POPULAR_SOURCES, catalogueIcon } from "@/data/popular-sources";
import { paymentPublishers, mobileMoneySources } from "@/data/mobile-money";
import type { Service } from "@/domain/footprint";
import type { Locale } from "@/i18n/messages";

// Editorial order, independent of the user's choices. Never request a mark on selection.
const featured = [
  "whatsapp.com",
  "youtube.com",
  "facebook.com",
  "chatgpt.com",
  "tiktok.com",
  "google.com",
  "netflix.com",
  "telegram.org",
  "canva.com",
  "spotify.com",
  "linkedin.com",
  "x.com",
  "github.com",
  "claude.ai",
  "discord.com",
  "zoom.com",
];
function logo(domain: string) {
  const icon = catalogueIcon(domain);
  if (!icon) return {};
  const tile = marks.paths.indexOf(icon.logoUrl);
  return tile < 0 ? {} : { logo: tile, invert: icon.invertInDark };
}

// Only product-level synonyms. Publisher search aliases can refer to other products.
const aliases: Record<string, string[]> = {
  "drive.google.com": ["Drive Google"],
  "maps.google.com": ["Maps Google"],
  "icloud.com": ["iCloud+"],
  chrome: ["Google Chrome"],
  "x.com": ["Twitter", "twitter.com"],
  "mtn.cm": ["MTN CM", "MTN Cameroun"],
  "orange.cm": ["Orange CM", "Orange Cameroon"],
  "glotelho.cm": ["Glotelho"],
  "telegram.org": ["t.me"],
  "snap.com": ["snapchat.com"],
  "zoom.com": ["zoom.us"],
  "play.google.com": ["Play Store"],
  "claude.ai": ["claude.com"],
  "redditinc.com": ["reddit.com"],
  "wikimedia.org": ["wikipedia.org"],
  "orange.sn": ["Orange Senegal", "Orange SN"],
  "orange.ci": ["Orange CI", "Orange Côte d'Ivoire"],
};
function categories(domain: string, fr: boolean) {
  const groups: [string, string[]][] = [
    [
      fr ? "Réseaux et messages" : "Social and messaging",
      [
        "whatsapp.com",
        "facebook.com",
        "x.com",
        "tiktok.com",
        "telegram.org",
        "linkedin.com",
        "discord.com",
        "snap.com",
        "redditinc.com",
        "pinterest.com",
      ],
    ],
    [
      fr ? "Travail" : "Work",
      [
        "google.com",
        "drive.google.com",
        "cloud.microsoft",
        "icloud.com",
        "github.com",
        "notion.so",
        "zoom.com",
        "canva.com",
        "linkedin.com",
        "microsoft.com",
        "adobe.com",
      ],
    ],
    [
      fr ? "Loisirs" : "Entertainment",
      [
        "netflix.com",
        "youtube.com",
        "spotify.com",
        "tiktok.com",
        "twitch.com",
        "chess.com",
      ],
    ],
    [
      fr ? "Intelligence artificielle" : "AI",
      [
        "chatgpt.com",
        "claude.ai",
        "deepseek.com",
        "anthropic.com",
        "openai.com",
      ],
    ],
    [
      fr ? "Paiements" : "Payments",
      ["stripe.com", "flutterwave.com", "orangemoney.orange.cm", "momo.africa"],
    ],
    [
      fr ? "Achats" : "Shopping",
      [
        "glotelho.cm",
        "amazon.com",
        "shopify.com",
        "canadiantire.ca",
        "walmart.com",
      ],
    ],
    [
      fr ? "Télécoms" : "Telecom",
      [
        "mtn.cm",
        "orange.cm",
        "orange.sn",
        "orange.ci",
        "orange.ma",
        "mtn.com.gh",
        "airtelkenya.com",
        "vodacom.co.za",
      ],
    ],
  ];
  const names = groups
    .filter(([, domains]) => domains.includes(domain))
    .map(([name]) => name);
  return names.length ? names : [fr ? "Autres" : "Other"];
}

// Only the named document follows each product. A publisher's other
// documents require a separate applicability review.
const products = new Map<string, { id: string; name: string; domain: string }>([
  [
    "Google Drive Terms of Service",
    {
      id: "drive.google.com",
      name: "Google Drive",
      domain: "drive.google.com",
    },
  ],
  [
    "Chrome Additional Terms",
    { id: "chrome", name: "Chrome", domain: "google.com" },
  ],
  [
    "Google Maps Additional Terms",
    { id: "maps.google.com", name: "Google Maps", domain: "maps.google.com" },
  ],
  [
    "Microsoft 365 Plans and Pricing (US)",
    { id: "cloud.microsoft", name: "Microsoft 365", domain: "cloud.microsoft" },
  ],
  [
    "Amazon Prime Terms (US)",
    { id: "amazon-prime", name: "Amazon Prime", domain: "amazon.com" },
  ],
  [
    "iCloud Terms of Service",
    { id: "icloud.com", name: "iCloud", domain: "icloud.com" },
  ],
  [
    "iCloud+ Plans and Pricing",
    { id: "icloud.com", name: "iCloud", domain: "icloud.com" },
  ],
  [
    "DeepSeek API Models and Pricing",
    {
      id: "deepseek-api",
      name: "DeepSeek API",
      domain: "api-docs.deepseek.com",
    },
  ],
  [
    "ChatGPT Plans and Pricing",
    { id: "chatgpt.com", name: "ChatGPT", domain: "chatgpt.com" },
  ],
  [
    "Claude Plans and Pricing",
    { id: "claude.ai", name: "Claude", domain: "claude.ai" },
  ],
]);
export function footprintCatalogue(locale: Locale): Service[] {
  const fr = locale === "fr";
  const region = fr ? "Cameroun" : "Cameroon";
  const observed = { date: "2026-12-25", region };
  const results = new Map<string, Service>();
  function add(
    domain: string,
    name: string,
    documents: Service["documents"],
    countries: string[] = [],
    icon = domain,
    id = domain,
  ) {
    const service: Service = {
      id,
      name,
      domain,
      aliases: aliases[id] ?? [],
      countries,
      categories: categories(domain, fr),
      documents,
      ...logo(icon),
    };
    results.set(service.id, service);
    return service;
  }
  const payments = paymentPublishers.map((p) =>
    add(
      p.domain,
      p.name,
      p.documents.map((d) => ({ title: d.title, url: d.url, region })),
      ["CM"],
      p.domain === "momo.africa" ? "mtn.cm" : "orange.cm",
    ),
  );
  const om = payments.find((p) => p.domain === "orangemoney.orange.cm");
  const momo = payments.find((p) => p.domain === "momo.africa");
  if (om && momo) {
    om.aliases = [
      "Orange Money Cameroun",
      "Orange Money Cameroon",
      "OM Cameroun",
    ];
    momo.aliases = [
      "MTN MoMo Cameroun",
      "MTN MoMo Cameroon",
      "MTN Mobile Money Cameroun",
    ];
    om.readingName = om.name;
    momo.readingName = momo.name;
    om.name = "Orange Money CM";
    momo.name = "MTN MoMo CM";
    om.finding = {
      ...observed,
      scope: "Orange Money Afrique",
      url: mobileMoneySources.fraud,
      quote: 'Cliquer sur "dénoncer une arnaque"',
      text: fr
        ? "Pour signaler une tentative d’arnaque dans Orange Money Afrique, ouvrez Mon compte, puis OM anti-arnaques."
        : "To report a suspected scam in Orange Money Afrique, open Mon compte, then OM anti-arnaques.",
    };
    momo.finding = {
      ...observed,
      scope: fr ? "Transfert direct" : "Direct transfer",
      url: mobileMoneySources.reverse,
      quote:
        "Vous recevrez un message confirmant que la demande d'annulation a bien été effectuée.",
      text: fr
        ? "Après une erreur de transfert direct, vérifiez le message reçu. Il confirme la demande d’annulation, sans garantir le remboursement."
        : "After a mistaken direct transfer, check the message. It confirms the cancellation request and does not guarantee a refund.",
    };
  }
  for (const c of PUBLIC_CATALOGUE_COMPANIES)
    add(
      c.domain,
      c.name,
      c.documents.map((d) => ({
        title: d.title,
        url: d.officialUrl,
        region: d.region,
      })),
    );
  for (const d of POPULAR_SOURCES) {
    const product = products.get(d.documentTitle);
    const id = product?.id ?? d.domain;
    const name =
      product?.name ??
      (d.domain === "facebook.com" ? "Facebook" : d.companyName);
    const service =
      results.get(id) ??
      add(product?.domain ?? d.domain, name, [], [], d.domain, id);
    if (product) service.readingName ??= d.sourceUrl;
    if (!service.documents.some((doc) => doc.url === d.sourceUrl))
      service.documents.push({
        title: d.documentTitle,
        url: d.sourceUrl,
        region: d.region,
      });
  }
  // Editorial suggestions can span markets. Document scope remains unchanged.
  const suggestions: Record<string, string[]> = {
    "mtn.cm": ["CM"],
    "orange.cm": ["CM"],
    "glotelho.cm": ["CM"],
    "orange.sn": ["SN"],
    "orange.ci": ["CI"],
    "canadiantire.ca": ["CA"],
  };
  for (const service of results.values()) {
    service.readingName ??= service.domain;
    const marketsForProduct = suggestions[service.id];
    if (marketsForProduct) {
      service.countries = marketsForProduct;
      continue;
    }
    if (service.countries.length) continue;
    const markets = [...new Set(service.documents.map((d) => d.region))];
    if (markets.length && markets.every((code) => /^[A-Z]{2}$/.test(code))) {
      service.countries = markets;
    }
  }
  const mtn = results.get("mtn.cm");
  const privacy = mtn?.documents.find(
    (d) => d.url === "https://mtn.cm/privacy-policy/",
  );
  if (mtn && privacy)
    mtn.finding = {
      ...observed,
      scope: fr ? "Accès aux données" : "Data access",
      url: privacy.url,
      quote:
        "Before providing Personal Data to you, we may ask for proof of identity and sufficient information about your interactions with us that we can locate your Personal Data.",
      text: fr
        ? "Vous pouvez demander à consulter vos données. MTN peut vous demander une preuve d’identité et des précisions sur vos échanges."
        : "You can ask to access your data. MTN may ask for proof of identity and details of your interactions.",
    };
  const rank = (s: Service) =>
    s.finding
      ? -2
      : s.countries.length
        ? -1
        : featured.includes(s.id)
          ? featured.indexOf(s.id)
          : featured.length;
  return [...results.values()].sort((a, b) => rank(a) - rank(b));
}
