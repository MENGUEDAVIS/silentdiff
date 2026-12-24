import { mobileMoneySources } from "./mobile-money";
import type { LegalIntent } from "../domain/legal-topics";
const business = [
  "business",
  "professionnel",
  "pro",
  "entreprise",
  "enterprise",
];
const platform = ["API", "platform", "plateforme"];
export interface LegalSource {
  domain: string;
  url: string;
  product: string;
  intent: LegalIntent;
  include?: readonly string[];
  exclude?: readonly string[];
  explicitRegion?: boolean;
  aliases?: readonly string[];
  skipPassages?: readonly string[];
  region?: string;
  business?: boolean;
}
// Exact public articles only. Rules select a document, never an answer.
export const sources: readonly LegalSource[] = [
  {
    domain: "whatsapp.com",
    product: "WhatsApp Business · App",
    intent: "appeal",
    business: true,
    url: "https://faq.whatsapp.com/723378546580115",
    include: business,
    exclude: platform,
    aliases: ["WhatsApp Business App", "WhatsApp Business"],
  },
  {
    domain: "whatsapp.com",
    product: "WhatsApp Business Platform",
    intent: "appeal",
    business: true,
    url: "https://faq.whatsapp.com/1508178557633269/",
    include: platform,
    aliases: [
      "WhatsApp Business Platform",
      "WhatsApp Business API",
      "WhatsApp API",
      "WhatsApp Platform",
    ],
  },
  {
    domain: "canva.com",
    product: "Canva",
    intent: "resale",
    url: "https://www.canva.com/help/using-canva-to-create-products-for-sale/",
  },
  {
    domain: "github.com",
    product: "GitHub",
    intent: "exitExport",
    url: "https://docs.github.com/en/site-policy/github-terms/github-terms-of-service",
  },
  {
    domain: "salesforce.com",
    product: "Salesforce Koa",
    intent: "customerTraining",
    url: "https://www.salesforce.com/agentforce/koa/",
    include: ["Koa"],
    aliases: ["Salesforce Koa", "Koa"],
  },
  {
    domain: "openai.com",
    product: "OpenAI · Business",
    business: true,
    intent: "customerTraining",
    url: "https://openai.com/enterprise-privacy/",
    include: ["business", "enterprise", "entreprise"],
    exclude: ["pro", "API", "personal", "personnel", "free", "gratuit", "plus"],
    aliases: ["ChatGPT Business", "ChatGPT Enterprise"],
    skipPassages: ["ChatGPT for Teachers", "API content"],
  },
  {
    domain: "safaricom.co.ke",
    product: "Safaricom M-PESA · Kenya",
    region: "KE",
    intent: "reversal",
    url: "https://www.safaricom.co.ke/main-mpesa/m-pesa-for-you/getting-started/m-pesa-reversal",
    exclude: ["merchant", "marchand", "paybill", "international"],
  },
  {
    domain: "vodacom.co.tz",
    product: "Vodacom M-Pesa · Tanzania",
    region: "TZ",
    intent: "reversal",
    url: "https://www.vodacom.co.tz/M-pesa-faqs",
  },
  {
    domain: "wave.com",
    product: "Wave Digital Finance · Sénégal",
    region: "SN",
    intent: "reversal",
    url: "https://www.wave.com/fr/terms_wdf_sn/",
    explicitRegion: true,
  },
  {
    domain: "mtn.cm",
    product: "MTN MoMo Cameroun",
    region: "CM",
    intent: "reversal",
    url: mobileMoneySources.reverse,
  },
];
