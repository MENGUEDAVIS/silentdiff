import {
  PUBLIC_CATALOGUE_COMPANIES,
  type PublicCatalogueCompany,
} from "@/data/catalogue";

// Selection based on worldwide web visits (November 2026) and monthly active
// mobile apps (August 2026). Only public documents checked with our reader.
// https://www.similarweb.com/blog/research/market-research/most-visited-websites/
// https://wearesocial.com/wp-content/uploads/2026/10/Digital-2027-Global-Overview.pdf#page=100
type PopularDocument = readonly [
  category: "tos" | "privacy" | "pricing",
  title: string,
  url: string,
  region?: string,
];

interface PopularService {
  readonly name: string;
  readonly domain: string;
  readonly locale?: string;
  readonly iconDomain?: string;
  readonly aliases?: readonly string[];
  readonly documents: readonly PopularDocument[];
}

const services: readonly PopularService[] = [
  {
    name: "Google",
    domain: "google.com",
    aliases: [
      "Google Chrome",
      "Chrome",
      "Google Search",
      "Google Drive",
      "drive.google.com",
      "Google Maps",
      "maps.google.com",
      "Google Photos",
      "photos.google.com",
      "Google Messages",
      "messages.google.com",
      "Gmail",
      "gmail.com",
      "mail.google.com",
      "Gemini",
      "Google Gemini",
      "gemini.google.com",
    ],
    documents: [
      [
        "tos",
        "Google Terms of Service",
        "https://policies.google.com/terms?hl=en",
      ],
      [
        "privacy",
        "Google Privacy Policy",
        "https://policies.google.com/privacy?hl=en",
      ],
      [
        "tos",
        "Chrome Additional Terms",
        "https://www.google.com/chrome/terms/",
      ],
      [
        "tos",
        "Google Drive Terms of Service",
        "https://www.google.com/drive/terms-of-service/",
      ],
      [
        "tos",
        "Google Maps Additional Terms",
        "https://www.google.com/intl/en_US/help/terms_maps/",
      ],
      [
        "tos",
        "Generative AI Prohibited Use Policy",
        "https://policies.google.com/terms/generative-ai/use-policy?hl=en",
      ],
    ],
  },
  {
    name: "Google Play",
    domain: "play.google.com",
    aliases: ["Play Store", "Google Play Services"],
    documents: [
      [
        "tos",
        "Google Play Terms of Service (US)",
        "https://play.google.com/intl/en_us/about/play-terms/",
        "US",
      ],
    ],
  },
  {
    name: "Google One",
    domain: "one.google.com",
    documents: [
      [
        "tos",
        "Google One Additional Terms",
        "https://one.google.com/terms-of-service",
      ],
    ],
  },
  {
    name: "YouTube",
    domain: "youtube.com",
    aliases: ["YouTube Music", "music.youtube.com"],
    documents: [
      [
        "tos",
        "YouTube Terms of Service",
        "https://www.youtube.com/t/terms?hl=en",
      ],
      [
        "privacy",
        "YouTube Privacy Settings",
        "https://www.youtube.com/howyoutubeworks/privacy/",
      ],
    ],
  },
  {
    name: "Meta",
    domain: "facebook.com",
    aliases: ["Facebook"],
    documents: [
      [
        "tos",
        "Facebook Terms of Service",
        "https://www.facebook.com/terms.php?locale=en_US",
      ],
      [
        "privacy",
        "Meta Privacy Policy (Facebook, Instagram, Messenger)",
        "https://www.facebook.com/privacy/policy/?locale=en_US",
      ],
    ],
  },
  {
    name: "OpenAI",
    domain: "openai.com",
    aliases: ["ChatGPT", "chatgpt.com"],
    documents: [
      [
        "pricing",
        "ChatGPT Plans and Pricing",
        "https://openai.com/chatgpt/pricing/",
      ],
    ],
  },
  {
    name: "X",
    domain: "x.com",
    aliases: ["Twitter", "twitter.com"],
    documents: [
      ["tos", "X Terms of Service", "https://x.com/en/tos"],
      ["privacy", "X Privacy Policy", "https://x.com/en/privacy"],
    ],
  },
  {
    name: "TikTok",
    domain: "tiktok.com",
    documents: [
      [
        "tos",
        "TikTok Terms of Service (Other regions)",
        "https://www.tiktok.com/legal/page/row/terms-of-service/en",
        "Other regions",
      ],
      [
        "privacy",
        "TikTok Privacy Policy (Other regions)",
        "https://www.tiktok.com/legal/page/row/privacy-policy/en",
        "Other regions",
      ],
    ],
  },
  {
    name: "WhatsApp",
    domain: "whatsapp.com",
    documents: [
      [
        "tos",
        "WhatsApp Terms of Service",
        "https://www.whatsapp.com/legal/terms-of-service",
      ],
      [
        "privacy",
        "WhatsApp Privacy Policy",
        "https://www.whatsapp.com/legal/privacy-policy",
      ],
    ],
  },
  {
    name: "Microsoft",
    domain: "microsoft.com",
    aliases: [
      "Bing",
      "bing.com",
      "Microsoft 365",
      "Outlook",
      "outlook.com",
      "live.com",
      "cloud.microsoft",
    ],
    documents: [
      [
        "tos",
        "Microsoft Services Agreement",
        "https://www.microsoft.com/en-us/servicesagreement",
      ],
      [
        "privacy",
        "Microsoft Privacy Statement",
        "https://www.microsoft.com/en-us/privacy/privacystatement",
      ],
      [
        "pricing",
        "Microsoft 365 Plans and Pricing (US)",
        "https://www.microsoft.com/en-us/microsoft-365/buy/compare-all-microsoft-365-products",
        "US",
      ],
    ],
  },
  {
    name: "Reddit",
    domain: "redditinc.com",
    aliases: ["reddit.com"],
    documents: [
      [
        "tos",
        "Reddit User Agreement",
        "https://redditinc.com/policies/user-agreement",
      ],
    ],
  },
  {
    name: "Wikipedia",
    domain: "wikimedia.org",
    aliases: ["Wikimedia", "wikipedia.org"],
    documents: [
      [
        "tos",
        "Wikimedia Foundation Terms of Use",
        "https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use",
      ],
      [
        "privacy",
        "Wikimedia Foundation Privacy Policy",
        "https://foundation.wikimedia.org/wiki/Policy:Privacy_policy",
      ],
    ],
  },
  {
    name: "Amazon",
    domain: "amazon.com",
    aliases: ["Amazon Prime"],
    documents: [
      [
        "privacy",
        "Amazon.com Privacy Notice",
        "https://www.amazon.com/gp/help/customer/display.html?nodeId=468496",
        "US",
      ],
      [
        "tos",
        "Amazon Prime Terms (US)",
        "https://www.amazon.com/gp/help/customer/display.html?nodeId=G2B9L3YR7LR8J4XP",
        "US",
      ],
    ],
  },
  {
    name: "Yandex",
    domain: "yandex.com",
    aliases: ["yandex.ru"],
    documents: [
      ["tos", "Yandex User Agreement", "https://yandex.com/legal/rules/en/"],
      [
        "privacy",
        "Yandex Privacy Policy",
        "https://yandex.com/legal/confidential/en/",
      ],
    ],
  },
  {
    name: "Yahoo",
    domain: "yahoo.com",
    documents: [
      [
        "tos",
        "Yahoo Terms of Service (US)",
        "https://legal.yahoo.com/us/en/yahoo/terms/otos/index.html",
        "US",
      ],
      [
        "privacy",
        "Yahoo Privacy Policy (US)",
        "https://legal.yahoo.com/us/en/yahoo/privacy/index.html",
        "US",
      ],
    ],
  },
  {
    name: "LinkedIn",
    domain: "linkedin.com",
    documents: [
      [
        "tos",
        "LinkedIn User Agreement",
        "https://www.linkedin.com/legal/user-agreement",
      ],
      [
        "privacy",
        "LinkedIn Privacy Policy",
        "https://www.linkedin.com/legal/privacy-policy",
      ],
    ],
  },
  {
    name: "Pinterest",
    domain: "pinterest.com",
    documents: [
      [
        "tos",
        "Pinterest Terms of Service",
        "https://policy.pinterest.com/en/terms-of-service",
      ],
      [
        "privacy",
        "Pinterest Privacy Policy",
        "https://policy.pinterest.com/en/privacy-policy",
      ],
    ],
  },
  {
    name: "Naver",
    domain: "naver.com",
    documents: [
      [
        "privacy",
        "Naver Privacy Policy",
        "https://policy.naver.com/policy/privacy_en.html",
      ],
    ],
  },
  {
    name: "Anthropic",
    domain: "anthropic.com",
    aliases: ["Claude", "claude.ai", "claude.com"],
    documents: [
      [
        "pricing",
        "Claude Plans and Pricing",
        "https://www.anthropic.com/pricing",
      ],
    ],
  },
  {
    name: "Netflix",
    domain: "netflix.com",
    documents: [
      [
        "tos",
        "Netflix Terms of Use",
        "https://help.netflix.com/legal/termsofuse",
      ],
      [
        "privacy",
        "Netflix Privacy Statement",
        "https://help.netflix.com/legal/privacy",
      ],
      [
        "pricing",
        "Netflix Plans and Pricing",
        "https://help.netflix.com/en/node/24926",
      ],
    ],
  },
  {
    name: "Twitch",
    domain: "twitch.com",
    aliases: ["twitch.tv"],
    documents: [
      [
        "tos",
        "Twitch Terms of Service",
        "https://legal.twitch.com/en/legal/terms-of-service/",
      ],
      [
        "privacy",
        "Twitch Privacy Notice",
        "https://legal.twitch.com/en/legal/privacy-notice/",
      ],
    ],
  },
  {
    name: "Canva",
    domain: "canva.com",
    documents: [
      [
        "tos",
        "Canva Terms of Use",
        "https://www.canva.com/policies/terms-of-use/",
      ],
      [
        "privacy",
        "Canva Privacy Policy",
        "https://www.canva.com/policies/privacy-policy/",
      ],
    ],
  },
  {
    name: "The New York Times",
    domain: "nytimes.com",
    aliases: ["NYTimes", "New York Times"],
    documents: [
      [
        "privacy",
        "The New York Times Privacy Policy",
        "https://help.nytimes.com/policies/10940941449492-The-New-York-Times-Company-Privacy-Policy",
      ],
    ],
  },
  {
    name: "Walmart",
    domain: "walmart.com",
    documents: [
      [
        "tos",
        "Walmart.com Terms of Use (US)",
        "https://www.walmart.com/help/article/walmart-com-terms-of-use/3b75080af40340d6bbd596f116fae5a0",
        "US",
      ],
    ],
  },
  {
    name: "Brave",
    domain: "brave.com",
    documents: [
      ["tos", "Brave Terms of Use", "https://brave.com/terms-of-use/"],
      [
        "privacy",
        "Brave Browser Privacy Policy",
        "https://brave.com/privacy/browser/",
      ],
    ],
  },
  {
    name: "Samsung",
    domain: "samsung.com",
    documents: [
      [
        "tos",
        "Samsung Terms of Sale (US)",
        "https://www.samsung.com/us/terms-of-sale/",
        "US",
      ],
      [
        "privacy",
        "Samsung Privacy Policy (US)",
        "https://www.samsung.com/us/account/privacy-policy/",
        "US",
      ],
    ],
  },
  {
    name: "DuckDuckGo",
    domain: "duckduckgo.com",
    documents: [
      ["tos", "DuckDuckGo Terms of Service", "https://duckduckgo.com/terms"],
      [
        "privacy",
        "DuckDuckGo Privacy Policy",
        "https://duckduckgo.com/privacy",
      ],
    ],
  },
  {
    name: "Telegram",
    domain: "telegram.org",
    aliases: ["t.me"],
    documents: [
      ["tos", "Telegram Terms of Service", "https://telegram.org/tos"],
      ["privacy", "Telegram Privacy Policy", "https://telegram.org/privacy"],
    ],
  },
  {
    name: "Discord",
    domain: "discord.com",
    documents: [
      ["tos", "Discord Terms of Service", "https://discord.com/terms"],
      ["privacy", "Discord Privacy Policy", "https://discord.com/privacy"],
    ],
  },
  {
    name: "Zoom",
    domain: "zoom.com",
    aliases: ["zoom.us"],
    documents: [
      ["tos", "Zoom Terms of Service", "https://www.zoom.com/en/trust/terms/"],
      [
        "privacy",
        "Zoom Privacy Statement",
        "https://www.zoom.com/en/trust/privacy/privacy-statement/",
      ],
    ],
  },
  {
    name: "Apple",
    domain: "apple.com",
    aliases: ["iCloud", "icloud.com", "App Store"],
    documents: [
      [
        "tos",
        "Apple Media Services Terms (US)",
        "https://www.apple.com/legal/internet-services/itunes/us/terms.html",
        "US",
      ],
      [
        "privacy",
        "Apple Privacy Policy",
        "https://www.apple.com/legal/privacy/en-ww/",
      ],
      [
        "tos",
        "iCloud Terms of Service",
        "https://www.apple.com/legal/internet-services/icloud/en/terms.html",
      ],
      [
        "pricing",
        "iCloud+ Plans and Pricing",
        "https://support.apple.com/en-us/108047",
      ],
    ],
  },
  {
    name: "Spotify",
    domain: "spotify.com",
    documents: [
      [
        "tos",
        "Spotify Terms of Use (US)",
        "https://www.spotify.com/us/legal/end-user-agreement/",
        "US",
      ],
      [
        "pricing",
        "Spotify Premium Plans (US)",
        "https://www.spotify.com/us/premium/",
        "US",
      ],
    ],
  },
  {
    name: "IMDb",
    domain: "imdb.com",
    documents: [
      ["tos", "IMDb Conditions of Use", "https://www.imdb.com/conditions/"],
      ["privacy", "IMDb Privacy Notice", "https://www.imdb.com/privacy/"],
    ],
  },
  {
    name: "Booking.com",
    domain: "booking.com",
    aliases: ["Booking"],
    documents: [
      [
        "tos",
        "Booking.com Terms and Conditions",
        "https://www.booking.com/content/terms.html",
      ],
      [
        "privacy",
        "Booking.com Privacy Notice",
        "https://www.booking.com/content/privacy.html",
      ],
    ],
  },
  {
    name: "Indeed",
    domain: "indeed.com",
    documents: [
      ["tos", "Indeed Terms of Service", "https://www.indeed.com/legal"],
    ],
  },
  {
    name: "Adobe",
    domain: "adobe.com",
    documents: [
      [
        "privacy",
        "Adobe Privacy Policy",
        "https://www.adobe.com/privacy/policy.html",
      ],
    ],
  },
  {
    name: "DeepSeek",
    domain: "deepseek.com",
    documents: [
      [
        "tos",
        "DeepSeek Terms of Use",
        "https://cdn.deepseek.com/policies/en-US/deepseek-terms-of-use.html",
      ],
      [
        "privacy",
        "DeepSeek Privacy Policy",
        "https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html",
      ],
      [
        "pricing",
        "DeepSeek API Models and Pricing",
        "https://api-docs.deepseek.com/quick_start/pricing/",
      ],
    ],
  },
  {
    name: "Chess.com",
    domain: "chess.com",
    documents: [
      [
        "tos",
        "Chess.com User Agreement",
        "https://www.chess.com/legal/user-agreement",
      ],
      [
        "privacy",
        "Chess.com Privacy Policy",
        "https://www.chess.com/legal/privacy",
      ],
    ],
  },
  {
    name: "Snapchat",
    domain: "snap.com",
    aliases: ["snapchat.com", "Snap"],
    documents: [
      ["tos", "Snap Terms of Service", "https://www.snap.com/terms"],
      [
        "privacy",
        "Snap Privacy Policy",
        "https://values.snap.com/privacy/privacy-policy",
      ],
    ],
  },
  {
    name: "Shopify",
    domain: "shopify.com",
    aliases: ["Shop", "shop.app"],
    documents: [
      [
        "privacy",
        "Shopify Consumer Privacy Policy",
        "https://www.shopify.com/legal/privacy/consumers",
      ],
      [
        "tos",
        "Shopify Terms of Service",
        "https://www.shopify.com/legal/terms",
      ],
      [
        "pricing",
        "Shopify Plans and Pricing",
        "https://www.shopify.com/pricing",
      ],
    ],
  },
  // Country rankings from https://www.semrush.com/trending-websites/ (all,
  // retail, telecom). The region below describes the document's audience.
  {
    name: "Glotelho Cameroun",
    domain: "glotelho.cm",
    locale: "fr",
    aliases: ["Glotelho"],
    documents: [
      [
        "tos",
        "Conditions générales de vente",
        "https://glotelho.cm/conditions-generales-de-vente",
        "CM",
      ],
      [
        "privacy",
        "Politique de confidentialité",
        "https://glotelho.cm/politique-de-confidentialite",
        "CM",
      ],
    ],
  },
  {
    name: "MTN Cameroon",
    domain: "mtn.cm",
    aliases: ["MTN Cameroun", "MTN CM"],
    documents: [
      [
        "tos",
        "Subscriber Terms and Conditions",
        "https://mtn.cm/subscriber-terms-and-conditions/",
        "CM",
      ],
      ["privacy", "Privacy Policy", "https://mtn.cm/privacy-policy/", "CM"],
    ],
  },
  {
    name: "Orange Cameroun",
    domain: "orange.cm",
    locale: "fr",
    iconDomain: "orange.ma",
    aliases: ["Orange Cameroon", "Orange CM"],
    documents: [
      [
        "tos",
        "Conditions générales de vente du service prépayé",
        "https://www.orange.cm/fr/conditions-generales-de-vente-grand-public-service-prepaye.html",
        "CM",
      ],
      [
        "privacy",
        "Protection des données personnelles",
        "https://www.orange.cm/fr/assistance/politique-de-protection-des-donnes-personnelles.html",
        "CM",
      ],
    ],
  },
  {
    name: "Orange Côte d’Ivoire",
    domain: "orange.ci",
    locale: "fr",
    iconDomain: "orange.ma",
    aliases: ["Orange CI", "Orange Cote d'Ivoire", "Orange Côte d'Ivoire"],
    documents: [
      [
        "tos",
        "Conditions générales du service RCS",
        "https://www.orange.ci/fr/conditions-generales-rcs.html",
        "CI",
      ],
      [
        "privacy",
        "Politique de confidentialité de Max it",
        "https://www.orange.ci/fr/max-it/politique-de-confidentialite.html",
        "CI",
      ],
    ],
  },
  {
    name: "Orange Sénégal",
    domain: "orange.sn",
    locale: "fr",
    iconDomain: "orange.ma",
    aliases: ["Orange Senegal", "Orange SN"],
    documents: [
      [
        "tos",
        "Conditions d’utilisation du forum d’assistance",
        "https://user-assistance.orange.sn/pages/cgu",
        "SN",
      ],
      [
        "privacy",
        "Politique de confidentialité",
        "https://www.orange.sn/conditions-generales/politique-confidentialite",
        "SN",
      ],
    ],
  },
  {
    name: "Flutterwave",
    domain: "flutterwave.com",
    aliases: ["Flutterwave Nigeria"],
    documents: [
      [
        "tos",
        "Terms and Conditions for Nigeria",
        "https://flutterwave.com/ng/terms",
        "NG",
      ],
      [
        "privacy",
        "Privacy Notice for Nigeria",
        "https://flutterwave.com/ng/privacy-notice",
        "NG",
      ],
    ],
  },
  {
    name: "MTN Ghana",
    domain: "mtn.com.gh",
    iconDomain: "mtn.cm",
    aliases: ["MTN GH"],
    documents: [
      [
        "tos",
        "Pay As You Go Terms and Conditions",
        "https://mtn.com.gh/terms-and-conditions-of-service-pay-as-you-go/",
        "GH",
      ],
      [
        "privacy",
        "Data Protection and Privacy Statement",
        "https://mtn.com.gh/data-protection-and-privacy-statement/",
        "GH",
      ],
    ],
  },
  {
    name: "Vodacom South Africa",
    domain: "vodacom.co.za",
    aliases: ["Vodacom", "Vodacom ZA"],
    documents: [
      [
        "tos",
        "Website Terms and Conditions",
        "https://www.vodacom.co.za/vodacom/terms/website-terms-and-conditions",
        "ZA",
      ],
      [
        "privacy",
        "Privacy and Data Protection Terms",
        "https://www.vodacom.co.za/vodacom/terms/privacy-and-data-protection",
        "ZA",
      ],
    ],
  },
  {
    name: "Orange Maroc",
    domain: "orange.ma",
    locale: "fr",
    aliases: ["Orange Morocco", "Orange MA"],
    documents: [
      [
        "tos",
        "Conditions générales d’utilisation",
        "https://www.orange.ma/CGU",
        "MA",
      ],
    ],
  },
  {
    name: "Airtel Kenya",
    domain: "airtelkenya.com",
    aliases: ["Airtel KE"],
    documents: [
      [
        "tos",
        "Website Terms and Conditions",
        "https://www.airtelkenya.com/ke/personal/terms-conditions-website",
        "KE",
      ],
      [
        "privacy",
        "Copyright and Privacy",
        "https://www.airtelkenya.com/ke/personal/copyright-and-privacy",
        "KE",
      ],
    ],
  },
  {
    name: "Carrefour Kenya",
    domain: "carrefour.ke",
    aliases: ["Carrefour KE"],
    documents: [
      [
        "tos",
        "Website Terms and Conditions",
        "https://www.carrefour.ke/mafken/en/helpcenter/topics/228-get-started?articleId=5079",
        "KE",
      ],
    ],
  },
  {
    name: "BTech",
    domain: "btech.com",
    locale: "ar",
    aliases: ["BTech Egypt", "بي تك"],
    documents: [
      [
        "tos",
        "الشروط والأحكام",
        "https://btech.com/ar/terms-and-conditions",
        "EG",
      ],
    ],
  },
  {
    name: "Mobizil",
    domain: "mobizil.com",
    locale: "ar",
    aliases: ["موبيزل"],
    documents: [
      [
        "privacy",
        "سياسة الخصوصية",
        "https://mobizil.com/privacy-policy/",
        "EG",
      ],
    ],
  },
  {
    name: "nPerf",
    domain: "nperf.com",
    locale: "fr",
    documents: [
      [
        "tos",
        "Conditions générales d’utilisation",
        "https://www.nperf.com/fr/terms-conditions",
      ],
      [
        "privacy",
        "Politique de confidentialité",
        "https://www.nperf.com/fr/privacy-policy",
      ],
    ],
  },
  {
    name: "Dailymotion",
    domain: "dailymotion.com",
    locale: "fr",
    documents: [
      [
        "tos",
        "Conditions générales d’utilisation",
        "https://legal.dailymotion.com/fr/conditions-utilisation/",
      ],
      [
        "privacy",
        "Politique de confidentialité",
        "https://legal.dailymotion.com/fr/politique-de-confidentialite",
      ],
    ],
  },
  {
    name: "Marmiton",
    domain: "marmiton.org",
    locale: "fr",
    documents: [
      [
        "tos",
        "Conditions générales d’utilisation",
        "https://www.marmiton.org/sp/aide/conditions-generales-utilisation.html",
        "FR",
      ],
    ],
  },
  {
    name: "idealo",
    domain: "idealo.de",
    locale: "de",
    aliases: ["Idealo Deutschland"],
    documents: [
      [
        "tos",
        "Allgemeine Geschäftsbedingungen",
        "https://www.idealo.de/legal/agb",
        "DE",
      ],
      [
        "privacy",
        "Datenschutzerklärung",
        "https://www.idealo.de/legal/datenschutz",
        "DE",
      ],
    ],
  },
  {
    name: "OTTO",
    domain: "otto.de",
    locale: "de",
    documents: [
      [
        "tos",
        "Allgemeine Geschäftsbedingungen",
        "https://www.otto.de/service/agb/",
        "DE",
      ],
      [
        "privacy",
        "Datenschutzerklärung",
        "https://www.otto.de/service/datenschutz/",
        "DE",
      ],
    ],
  },
  {
    name: "BBC",
    domain: "bbc.co.uk",
    aliases: ["BBC UK"],
    documents: [
      [
        "tos",
        "Terms of Use for the BBC’s Digital Services",
        "https://www.bbc.co.uk/usingthebbc/terms-of-use/",
        "GB",
      ],
    ],
  },
  {
    name: "Argos",
    domain: "argos.co.uk",
    documents: [
      [
        "tos",
        "Terms and Conditions",
        "https://help.argos.co.uk/help/terms-and-conditions",
        "GB",
      ],
    ],
  },
  {
    name: "El Corte Inglés",
    domain: "elcorteingles.es",
    locale: "es",
    aliases: ["El Corte Ingles"],
    documents: [
      [
        "privacy",
        "Política de privacidad",
        "https://www.elcorteingles.es/politica-de-privacidad/",
        "ES",
      ],
    ],
  },
  {
    name: "IKEA Italia",
    domain: "ikea.com",
    locale: "it",
    aliases: ["IKEA Italy"],
    documents: [
      [
        "privacy",
        "Informativa sulla privacy",
        "https://www.ikea.com/it/it/customer-service/privacy-policy/",
        "IT",
      ],
    ],
  },
  {
    name: "BikeWale",
    domain: "bikewale.com",
    aliases: ["Bike Wale"],
    documents: [
      [
        "tos",
        "Visitor Agreement",
        "https://www.bikewale.com/Privacy/VisitorAgreement/",
        "IN",
      ],
      [
        "privacy",
        "Privacy Policy",
        "https://www.bikewale.com/privacy-policy/",
        "IN",
      ],
    ],
  },
  {
    name: "ASUS Indonesia",
    domain: "asus.com",
    locale: "id",
    aliases: ["ASUS ID"],
    documents: [
      [
        "privacy",
        "Kebijakan Privasi",
        "https://www.asus.com/id/terms_of_use_notice_privacy_policy/privacy_policy/",
        "ID",
      ],
    ],
  },
  {
    name: "LG Indonesia",
    domain: "lg.com",
    locale: "id",
    aliases: ["LG ID"],
    documents: [
      [
        "tos",
        "Ketentuan Penggunaan Layanan LGE",
        "https://www.lg.com/id/lge-terms/",
        "ID",
      ],
      ["privacy", "Kebijakan Privasi", "https://www.lg.com/id/privacy/", "ID"],
    ],
  },
  {
    name: "Rakuten",
    domain: "rakuten.co.jp",
    locale: "ja",
    aliases: ["楽天", "Rakuten Japan"],
    documents: [
      ["privacy", "個人情報保護方針", "https://privacy.rakuten.co.jp/", "JP"],
    ],
  },
  {
    name: "Mercari",
    domain: "mercari.com",
    locale: "ja",
    aliases: ["メルカリ", "Mercari Japan"],
    documents: [
      ["tos", "メルカリ利用規約", "https://static.jp.mercari.com/tos", "JP"],
      [
        "privacy",
        "プライバシーポリシー",
        "https://static.jp.mercari.com/privacy",
        "JP",
      ],
    ],
  },
  {
    name: "Goodreads",
    domain: "goodreads.com",
    documents: [
      ["tos", "Terms of Use", "https://www.goodreads.com/about/terms"],
      ["privacy", "Privacy Policy", "https://www.goodreads.com/about/privacy"],
    ],
  },
  {
    name: "Globo",
    domain: "globo.com",
    locale: "pt",
    documents: [
      [
        "privacy",
        "Política de privacidade",
        "https://privacidade.globo.com/privacy-policy/",
        "BR",
      ],
    ],
  },
  {
    name: "Mercado Livre Brasil",
    domain: "mercadolivre.com.br",
    locale: "pt",
    aliases: ["Mercado Livre", "Mercado Livre BR"],
    documents: [
      [
        "privacy",
        "Resumo da declaração de privacidade",
        "https://www.mercadolivre.com.br/privacidade/resumo",
        "BR",
      ],
      [
        "privacy",
        "Anexo de privacidade para o Brasil",
        "https://www.mercadolivre.com.br/privacidade/declaracao-privacidade/31199",
        "BR",
      ],
    ],
  },
  {
    name: "Mercado Libre México",
    domain: "mercadolibre.com.mx",
    locale: "es",
    iconDomain: "mercadolivre.com.br",
    aliases: ["Mercado Libre Mexico", "Mercado Libre MX"],
    documents: [
      [
        "privacy",
        "Resumen de la declaración de privacidad",
        "https://www.mercadolibre.com.mx/privacidad/resumen",
        "MX",
      ],
      [
        "privacy",
        "Anexo de privacidad para México",
        "https://www.mercadolibre.com.mx/privacidad/declaracion-privacidad/31199",
        "MX",
      ],
    ],
  },
  {
    name: "Mercado Libre Argentina",
    domain: "mercadolibre.com.ar",
    locale: "es",
    iconDomain: "mercadolivre.com.br",
    aliases: ["Mercado Libre AR"],
    documents: [
      [
        "privacy",
        "Resumen de la declaración de privacidad",
        "https://www.mercadolibre.com.ar/privacidad/resumen",
        "AR",
      ],
      [
        "privacy",
        "Anexo de privacidad para Argentina",
        "https://www.mercadolibre.com.ar/privacidad/declaracion-privacidad/31199",
        "AR",
      ],
    ],
  },
  {
    name: "Target",
    domain: "target.com",
    aliases: ["Target USA"],
    documents: [
      [
        "tos",
        "Terms and Conditions",
        "https://www.target.com/c/terms-conditions/-/N-4sr7l",
        "US",
      ],
      [
        "privacy",
        "Privacy Policy",
        "https://www.target.com/c/target-privacy-policy/-/N-4sr7p",
        "US",
      ],
    ],
  },
  {
    name: "Canadian Tire",
    domain: "canadiantire.ca",
    aliases: ["Canadian Tire Canada"],
    documents: [
      [
        "tos",
        "Terms and Conditions",
        "https://www.canadiantire.ca/en/customer-service/policies/termsandconditions.html",
        "CA",
      ],
      [
        "privacy",
        "Canadian Tire Privacy Charter",
        "https://triangle.canadiantire.ca/en/support/legal-and-privacy/privacy-charter.html",
        "CA",
      ],
    ],
  },
];

export const POPULAR_SOURCES = Object.freeze(
  services.flatMap(({ name, domain, documents, locale = "en" }) =>
    documents.map(([category, documentTitle, sourceUrl, region = "Global"]) =>
      Object.freeze({
        companyName: name,
        domain,
        category,
        documentTitle,
        sourceUrl,
        locale,
        region,
      }),
    ),
  ),
);

// These apps share Meta's privacy policy but have their own terms.
const sharedPrivacy = new Map([
  ["instagram", "instagram.com"],
  ["messenger", "messenger.com"],
]);

export interface PublisherMatch {
  readonly name: string;
  readonly domain: string;
  readonly relatedDomain?: string;
}

/** Every matching publisher. Callers must not keep only the first homonym. */
export function matchPublishers(query: string): readonly PublisherMatch[] {
  const value = query.trim().toLowerCase();
  if (!value || value.length > 200) return [];
  if (value === "instagram" || value === "instagram.com") {
    return [
      {
        name: "Instagram",
        domain: "instagram.com",
        relatedDomain: "facebook.com",
      },
    ];
  }
  if (value === "messenger" || value === "messenger.com") {
    return [
      {
        name: "Messenger",
        domain: "messenger.com",
        relatedDomain: "facebook.com",
      },
    ];
  }
  const named = (service: (typeof services)[number]) =>
    [service.name, service.domain, ...(service.aliases ?? [])].map((item) =>
      item.toLowerCase(),
    );
  const exact = services.filter((service) => named(service).includes(value));
  const pool = exact.length
    ? exact
    : value.length < 3
      ? []
      : services.filter((service) =>
          named(service).some((item) => item.startsWith(value)),
        );
  const seen = new Set<string>();
  return pool.flatMap((service) => {
    if (seen.has(service.domain)) return [];
    seen.add(service.domain);
    return [{ name: service.name, domain: service.domain }];
  });
}

export function popularDomain(input: string) {
  const value = input.trim().toLowerCase();
  return (
    sharedPrivacy.get(value) ??
    services.find(
      (s) =>
        s.domain === value ||
        s.name.toLowerCase() === value ||
        s.aliases?.some((alias) => alias.toLowerCase() === value),
    )?.domain
  );
}

export function cataloguePublisher(domain: string) {
  if ([...sharedPrivacy.values()].includes(domain))
    return { domain: "facebook.com", privacyOnly: true };
  return { domain: popularDomain(domain) ?? domain, privacyOnly: false };
}

export type CompanyIcon = Pick<
  PublicCatalogueCompany,
  "logoUrl" | "invertInDark"
>;

// Context.dev Brand icons and official site icons are bundled once per brand. Only known
// domains can produce asset paths, including when the input is an alias.
const icons = new Map<string, CompanyIcon>();
for (const {
  domain,
  logoUrl,
  invertInDark,
  documents,
} of PUBLIC_CATALOGUE_COMPANIES) {
  const icon = Object.freeze({ logoUrl, invertInDark });
  icons.set(domain, icon);
  for (const doc of documents)
    icons.set(new URL(doc.officialUrl).hostname, icon);
}
for (const { domain, documents, iconDomain = domain } of services) {
  const icon =
    icons.get(domain) ??
    Object.freeze({ logoUrl: `/logos/${iconDomain}.png`, invertInDark: false });
  icons.set(domain, icon);
  for (const [, , url] of documents) icons.set(new URL(url).hostname, icon);
}

export function catalogueIcon(
  domain: string,
  soleResultUrl?: string,
): CompanyIcon | undefined {
  const exact = icons.get(domain);
  if (exact) return exact;
  const publisher = cataloguePublisher(domain);
  if (
    publisher.privacyOnly &&
    !POPULAR_SOURCES.some(
      (s) =>
        s.domain === publisher.domain &&
        s.category === "privacy" &&
        s.sourceUrl === soleResultUrl,
    )
  )
    return undefined;
  return icons.get(publisher.domain);
}
