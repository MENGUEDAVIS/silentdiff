import {
  paymentIncident,
  incidentEvidence,
  complaintClause,
} from "@/domain/payment-incident";
import { legalIntent, legalTopics, type LegalIntent } from "./legal-topics";
import { countries, appliesToCountry } from "./reading-scope";
import type { LiveQuestion } from "./reading-questions";
import { asksAboutMetaAI } from "./reading-privacy";
import {
  publicDomain,
  validateAndNormalizePublicUrl,
  UnsafeUrlError,
} from "./url";

// Only these constant search phrases leave the application. Never interpolate
// the visitor's prompt, a snippet, an account identifier or a page title.
export const researchTopics = {
  ...legalTopics,
  monetization: [
    "creator monetization program eligibility available countries regions",
    /mon[eé]ti[sz]|creator (?:program|rewards)|pays [eé]ligibles/iu,
  ],
  monetizationFr: [
    "monétisation créateurs pays éligibles programme conditions",
    /mon[eé]ti[sz]|cr[eé]ateurs?|pays [eé]ligibles/iu,
  ],
  privacy: ["privacy policy personal data", /privacy|confidentialit/iu],
  terms: ["terms of service", /terms|conditions/iu],
  pricing: ["pricing plans subscription", /pricing|tarif/iu],
  chats: [
    "private messages AI chats privacy encryption",
    /chats|messages|encryption/iu,
  ],
  portability: [
    "portabilité numéro changer opérateur",
    /portabilit|porting|keep your number|conserver (?:votre|mon) numéro/iu,
  ],
  inactiveSim: [
    "SIM card inactivity deactivation number",
    /inactiv|dormant|d[eé]sactiv|deactiv|validity|validit[eé]|expir/iu,
  ],
  inactiveSimFr: [
    "durée validité carte SIM ligne prépayée inactivité suspension numéro",
    /inactiv|d[eé]sactiv|validit[eé]|suspension|r[eé]siliation|r[eé]attribution/iu,
  ],
  dispute: [
    "réclamation débit non autorisé fraude unauthorized transaction complaint",
    /fraud|disput|unauthori[sz]ed|contester|non autoris|r[eé]clamation|complaint|arnaque/iu,
  ],
  undelivered: [
    "réclamation paiement débité service non reçu failed payment complaint",
    /r[eé]clamation|complaint|failed.payment|paiement|billing|rembours|refund/iu,
  ],
  export: [
    "export download personal data",
    /export|download.{0,45}data|télécharg.{0,45}données/iu,
  ],
  dataCopy: [
    "request a copy of personal information data access rights",
    /copy.of|request.{0,30}data|access.{0,30}information|copie|droit.d.acc[eè]s/iu,
  ],
  complaints: [
    "procédure réclamation litige délai traitement complaints resolution",
    /r[eé]clamation|litige|m[eé]diation|complaints?|dispute/iu,
  ],
  cancel: ["cancel subscription", /cancel|résili|désabonn/iu],
  customerClosure: [
    "how to close or delete my own account",
    /clos|delet|ferm|clôtur|supprim|suppression/iu,
  ],
  regionalRefund: [
    "returns refund policy country regional terms conditions de retour remboursement par pays",
    /rembours|retour|returns?|refund|regional|country|pays/iu,
  ],
  refundProcedure: [
    "how to request refund defective item return procedure service après vente réclamation",
    /refund|defect|return|retour|rembours|sav|r[eé]clamation/iu,
  ],
  refundPayment: [
    "refund processing time money credited bank account",
    /refund|rembours/iu,
  ],
  refundRequest: [
    "refund request deadline how many days after purchase",
    /refund|rembours/iu,
  ],
  recipients: [
    "privacy policy who we share personal information with",
    /privac|shar|disclos|confidentialit|partag|données|data.protection/iu,
  ],
  closure: [
    "delete deactivate account permanently",
    /delet|deactiv|clos[eiu]|supprim|fermeture/iu,
  ],
  refund: ["refund policy eligibility", /refund|rembours/iu],
  returns: ["return shipping fees policy", /return|retour/iu],
  fees: [
    "currency conversion fee exchange rate",
    /conversion|exchange rate|currency|devises/iu,
  ],
  retention: [
    "privacy policy retention how long keep data",
    /retain|retention|how long|conserv|durée/iu,
  ],
  advertising: [
    "opt out targeted advertising privacy settings",
    /ads|advertis|publicit|targeting/iu,
  ],
  training: [
    "privacy policy AI model training data",
    /train|entra[iî]n|models?|modèles?/iu,
  ],
  ownership: [
    "ownership rights content output terms",
    /ownership|copyright|rights|propriété|droits/iu,
  ],
} as const;
export type ResearchTopic = keyof typeof researchTopics;
export function researchTopic(
  question: LiveQuestion | "overview",
  prompt = "",
): ResearchTopic | undefined {
  if (question === "overview") return;
  const incident = paymentIncident(prompt);
  if (incident) return incident;
  if (
    /mon[eé]ti[sz]|creator (?:program|rewards|payouts)|r[eé]mun[eé]ration des cr[eé]ateurs/iu.test(
      prompt,
    )
  )
    return "monetization";
  const intent = legalIntent(prompt);
  if (intent) return intent;
  if (asksAboutMetaAI(prompt)) return;
  if (question === "recipients") return "recipients";
  if (
    question === "close-account" &&
    /can i|how (?:do|can) i|(?:client|utilisateur) peut.il|puis.je|est.ce que je|comment (?:puis.je|fermer|supprimer|clôturer)|myself|moi.même/iu.test(
      prompt,
    )
  )
    return "customerClosure";
  if (question === "refund") {
    if (
      /(?:how long|how many|when|deadline|délai|combien|quand|jusqu|temps|jours?).{0,80}(?:request|apply|submit|demand|réclam)|(?:request|demand).{0,50}(?:deadline|délai)/iu.test(
        prompt,
      )
    )
      return "refundRequest";
    if (
      /(?:when|how soon|how long|how many|time|délai|combien|quand|sous quel|jours?).{0,90}(?:receive|get (?:my|a|the) (?:money|refund)|credited|processed|arrive|appear|reach|recev|reçoi|être remboursé|serai.je remboursé|versé|crédité|virement|argent|compte bancaire)|(?:arriv|process|receiv|crédit|verser|virement).{0,65}(?:how long|combien|délai)/iu.test(
        prompt,
      )
    )
      return "refundPayment";
    return "refund";
  }
  if (
    /(?:export|download|copy of|portabilit|télécharg|copie).{0,45}(?:\bdata\b|personal information|donn[eé]es)|\bdata portability\b/iu.test(
      prompt,
    )
  )
    return "export";
  if (
    /keep my number|portabilité|conserver mon numéro|number porting/iu.test(
      prompt,
    )
  )
    return "portability";
  if (
    /\bsim\b/iu.test(prompt) &&
    /inactiv|d[eé]sactiv|deactiv|validit[yée]|expir|dormant/iu.test(prompt)
  )
    return "inactiveSim";
  if (/wrong number|mauvais numéro/iu.test(prompt)) return "reversal";
  if (/export my|exporter mes/iu.test(prompt)) return "export";
  if (/cancel.{0,30}subscription|résilier.{0,30}abonnement/iu.test(prompt))
    return "cancel";
  if (/return shipping|frais de retour/iu.test(prompt)) return "returns";
  if (/conversion de devises|currency conversion/iu.test(prompt)) return "fees";
  if (/opt out of targeted advertising|publicité ciblée/iu.test(prompt))
    return "advertising";
  if (/who owns|qui possède/iu.test(prompt) || question === "content-rights")
    return "ownership";
  if (
    question === "data-collected" &&
    /how long|combien de temps|durée|conserv/iu.test(prompt)
  )
    return "retention";
  if (question === "close-account") return "closure";

  if (question === "message-training" || question === "ai-training")
    return "training";
}

const helpPrefixes = ["help.", "support.", "faq.", "helpx.", "help-center."];
// Only a public help host actually reported by the publisher map may be expanded.
export function mappedHelpHost(
  domain: string,
  rows: readonly { url: string }[],
) {
  const hosts = new Set<string>();
  for (const { url } of rows) {
    try {
      const target = new URL(validateAndNormalizePublicUrl(url).canonicalUrl);
      if (!target.search && !target.port) hosts.add(target.hostname);
    } catch (error) {
      if (!(error instanceof UnsafeUrlError)) throw error;
    }
  }
  return helpPrefixes
    .map((prefix) => prefix + domain)
    .find((host) => hosts.has(host));
}
export function legalResearchTopic(topic: ResearchTopic): topic is LegalIntent {
  return Object.hasOwn(legalTopics, topic);
}
// Titles and paths rank documents only. They are never submitted as evidence.
const subjects: Record<LegalIntent, readonly RegExp[]> = {
  appeal: [
    /\bappeals?\b|recours|contester|contestation|réexamen|reinstate|rétabliss/iu,
    /suspen|disabled|banned|désactiv|bloqu/iu,
    /account|compte|shop|boutique/iu,
  ],
  reversal: [
    /wrong (?:number|recipient|account)|mauvais (?:numéro|destinataire)|mistaken|erreur de transfert/iu,
    /reversal|reverse|annul|recover/iu,
    /payment|transfer|paiement|transfert/iu,
  ],
  exitExport: [
    /export|download|télécharg|retriev|portabilit/iu,
    /(?:delet|clos|terminat|supprim|ferm|résili).{0,40}(?:account|compte|subscription|abonnement)|(?:account|compte).{0,20}(?:clos|delet|ferm|suppr)/iu,
    /data|données|responses|réponses|content|contenu/iu,
  ],
  resale: [
    /resell|revente|commercial|copyright|droits d.auteur|resale|selling/iu,
    /licen[cs]|propriété intellectuelle/iu,
    /design|templates?|modèles?/iu,
  ],
  customerTraining: [
    /train|entra[iî]n|fine tun/iu,
    /\b(?:ai|ia|llm)\b|artificial intelligence|intelligence artificielle/iu,
    /model|modèle|customer data|données clients|privacy|confidentialité/iu,
  ],
};
export function documentRank(topic: LegalIntent, url: URL, title: string) {
  if (/\/(?:sections?|categories)\//iu.test(url.pathname)) return 0;
  const text = (decodeURIComponent(url.pathname) + " " + title).replace(
    /[-_/]+/gu,
    " ",
  );
  const [action, event, object] = subjects[topic].map((re) => re.test(text));
  const score =
    (action ? 4 : 0) +
    (event ? (topic === "exitExport" ? 6 : 3) : 0) +
    (object ? 1 : 0);
  if (score >= 3) {
    if (topic === "appeal" && !event && !object) return 0;
    if (topic === "resale" && !action && !object) return 0;
    return score - (localizedHelpArticle(url.href) ? 0.5 : 0);
  }
  if (topic === "customerTraining" && /privacy|confidentialité/iu.test(text))
    return 2;
  return /(?:^|\/)(?:terms(?:[- ](?:of|and)[- ](?:service|use|conditions)|[- ]conditions)?|cgu|cgv)\/?$/iu.test(
    url.pathname,
  )
    ? 1
    : 0;
}

// A translated help article with the same numeric ID is one document.
export function distinctArticles(links: string[]) {
  const seen = new Set<string>();
  return links.filter((link) => {
    const url = new URL(link);
    const id =
      /^\/hc\/(?:en|fr)(?:-[a-z]{2})?\/articles\/(\d+)(?:-|\/|$)/iu.exec(
        url.pathname,
      )?.[1];
    if (!id) return true;
    const key = url.origin + "/" + id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
export function localizedHelpArticle(raw: string) {
  const url = new URL(raw);
  return (
    helpPrefixes.some((prefix) => url.hostname.startsWith(prefix)) &&
    /^\/hc\/(?:en|fr)-[a-z]{2}\/articles\/\d+(?:-[^/]+)?\/?$/iu.test(
      url.pathname,
    )
  );
}
export function incidentPattern(incident: keyof typeof incidentEvidence) {
  return new RegExp(
    incidentEvidence[incident].source + "|" + complaintClause.source,
    "iu",
  );
}

const regionalSupport = /^(?:help|support|faq)-([a-z]{2})\./iu;
function marketCode(code?: string) {
  const id = code?.toUpperCase();
  if (id === "UK") return "GB";
  return id && countries.includes(id) ? id : undefined;
}
function supportMarket(url: URL) {
  return marketCode(regionalSupport.exec(url.hostname)?.[1]);
}
function pathMarket(path: string) {
  // Country/language, language/country and scoped help sections. A language
  // alone or the translation setting of an article is not a target country.
  const pair =
    /^\/(?:(?:help|support|legal|privacy|policies)\/)?(?:([a-z]{2})\/(?:en|fr)|(?:en|fr)\/([a-z]{2}))(?=\/|$)/iu.exec(
      path,
    );
  if (pair) return marketCode(pair[1]) ?? marketCode(pair[2]);
  // Outside a policy section, a standalone /de/ or /es/ can be a language.
  const code =
    /^\/(?:help|articles?|support|legal|privacy|policies)\/([a-z]{2}|eea)(?=\/|$)/iu
      .exec(path)?.[1]
      ?.toUpperCase();
  if (!code || code === "EN" || code === "FR") return;
  return code === "EU" || code === "EEA" ? code : marketCode(code);
}
function decodedPath(url: URL) {
  try {
    return decodeURIComponent(url.pathname);
  } catch (error) {
    if (error instanceof URIError) return;
    throw error;
  }
}
export function regionalPath(url: URL) {
  return supportMarket(url) ?? pathMarket(decodedPath(url) ?? "");
}
// A translation is not evidence of governing law. Only use the locale to
// avoid choosing a conflicting market when the user specified one.
export function conflictingLocale(url: URL, area?: string) {
  if (!area || localizedHelpArticle(url.href)) return false;
  const market = marketCode(
    /(?:^|\/)(?:en|fr)[_-]([a-z]{2})(?=\/|$)/iu.exec(
      decodedPath(url) ?? "",
    )?.[1],
  );
  return !!market && market !== area.split("-")[0];
}
// These classifications help rank documents. A title or topic match never
// changes the origin, path or territory allowed for a tool call.
const policyPath =
  /(?:^|[/_-])(?:mon[eé]ti[sz]ation|pays-[eé]ligibles|creator-program|creator-rewards|eligibility|eligible-countries|account\/how-to-(?:close|delete)-your-account|fraud|complaints?|arnaque|réclamations?|safety|trust|licen[cs]e|policy|policies|privacy|legal|terms|conditions|tarifs?|pricing|refunds?|portabilite|portabilité|fees|billing|returns?)(?:[./_-]|$)/iu;
const supportPath = /(?:^|[/_-])(?:help\w*|assistance|support)(?:[./_-]|$)/iu;
const privatePath =
  /(?:^|\/)(?:book|shelf|login|auth|forms?|signin|community|forums?|users?|posts?|status|archives?|history|revisions?|versions?|accounts?|dashboard|members?|my|admin|orders?|transactions?|messages?|rooms?|basket|cart|checkout|payment|api|u|p|me|h|c|customers?|uploads-private)(?:\/|$)/iu;
const sensitivePath =
  /(?:^|[-_/])(?:password|signin|signup|reset|invite|token|session|auth|oauth|jsessionid|access_token|verification|credentials|secret|related|profiles?|tickets?|sign-in)(?:[-_/]|$)|\/(?:verify|private|requests?|settings|signout|logout|log-in|log-out|user-content|user-generated|shares?)(?:\/|$)|[a-z0-9]{40,}|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}/iu;

function checkedLink(
  source: URL,
  raw: string,
  contextPDF: boolean,
  agent: boolean,
) {
  try {
    const url = new URL(validateAndNormalizePublicUrl(raw).canonicalUrl);
    const domain = publicDomain(source.href);
    if (url.search || url.port || !url.hostname.endsWith(domain)) return;
    const prefix = url.hostname.slice(0, -domain.length);
    const support = helpPrefixes.includes(prefix);
    const extended =
      agent &&
      (prefix === "docs." ||
        (prefix.indexOf(".") === prefix.length - 1 &&
          !!prefix &&
          !!supportMarket(url)));
    if (prefix !== "" && prefix !== "www." && !support && !extended) return;
    const path = decodedPath(url);
    if (
      !path ||
      /[%?#\\@;=\p{Cc}\p{Cf}]|\.(?:zip|exe)$/iu.test(path) ||
      /%2f/iu.test(url.pathname)
    )
      return;
    // A public how-to article may discuss a private action. Do not
    // reject a help slug just because the words “private” or “settings” occur in it.
    const route = path
      .replace(/\/account\/how-to-(?:close|delete)-your-account\/?$/iu, "")
      .replace(/(\/(?:help|support|faq|assistance)\/.+)\/account\/?$/iu, "$1");
    if (
      privatePath.test(route) ||
      sensitivePath.test(path) ||
      /^\/in\/(?!en\/|fr\/)/iu.test(path)
    )
      return;
    const pdf = /\.pdf$/iu.test(path);
    if (
      pdf &&
      !(
        contextPDF &&
        source.hostname === url.hostname &&
        /(?:^|[ /_.-])(?:conditions|terms|cgu|cgv|privacy|confidentialit[ée]|tarifs?|fees)(?:[ /_.-]|$)/iu.test(
          path.split("/").at(-1) ?? "",
        )
      )
    )
      return;
    if (!pdf && /\b(?:19|20)\d{2}\b/iu.test(path)) return;
    const kind =
      pdf || policyPath.test(path)
        ? ("policy" as const)
        : support || extended || supportPath.test(path)
          ? ("support" as const)
          : ("public" as const);
    return { url, path, prefix, kind };
  } catch (error) {
    if (error instanceof UnsafeUrlError) return;
    throw error;
  }
}

export function researchCandidate(source: URL, raw: string, area?: string) {
  const checked = checkedLink(source, raw, true, true);
  if (!checked) return;
  const { url, path, kind } = checked;
  if (
    /\.[a-z0-9]{1,8}\/?$/iu.test(path) &&
    !/\.(?:html?|php|aspx?|pdf)\/?$/iu.test(path)
  )
    return;
  // Tag and category indexes group articles without supplying a clause.
  if (/\/(?:tags?|categor(?:y|ies)|catégories?)\/[^/]+\/?$/iu.test(path))
    return;
  const host = supportMarket(url),
    scoped = pathMarket(path),
    region = host ?? scoped;
  if (host && scoped && host !== scoped) return;
  const origin = regionalPath(source);
  if (region && origin && region !== origin) return;
  const single = /^\/([a-z]{2}|eea)(?=\/|$)/iu.exec(path)?.[1]?.toUpperCase();
  if (
    !scoped &&
    single &&
    !["EN", "FR", "HC"].includes(single) &&
    (marketCode(single) || single === "EU" || single === "EEA")
  )
    return;
  const target = area ?? origin;
  if (
    (region &&
      target &&
      !appliesToCountry(region, target) &&
      !target.startsWith(region + "-")) ||
    conflictingLocale(url, target ?? region)
  )
    return;
  // Keep unlabelled routes out of personal resources and opaque identifiers.
  if (kind === "public" && (!/\p{L}{3}/u.test(path) || /\d{6,}/u.test(path)))
    return;
  return { url: url.href, region, kind };
}

// Non-agent readers can only consume the original narrow legal/help subset.
export function researchLink(
  source: URL,
  raw: string,
  allowTranslatedHelp = false,
  context?: { area?: string },
): string | undefined {
  const checked = checkedLink(source, raw, !!context, false);
  if (!checked || checked.kind === "public") return;
  const { url, path, prefix } = checked;
  if (conflictingLocale(url, context?.area)) return;
  const market = (p: string) =>
    /^\/(?:hc\/)?([a-z]{2}(?:[-/][a-z]{2})?)(?:\/|$)/iu
      .exec(p)?.[1]
      ?.toLowerCase();
  for (const part of path.matchAll(
    /\/(?:help|articles?|support|legal|privacy|policies)\/([a-z]{2}(?:-[a-z]{2})?|eea)(?=\/|$)/giu,
  )) {
    const code = part[1]?.toUpperCase();
    if (
      code &&
      !["EN", "FR"].includes(code) &&
      (countries.includes(code) ||
        ["UK", "EU", "EEA"].includes(code) ||
        code.includes("-"))
    )
      return;
  }
  const locale = market(path);
  if (
    locale &&
    locale !== market(source.pathname) &&
    !(
      context?.area &&
      !market(source.pathname) &&
      regionalPath(url) === context.area
    ) &&
    !(
      allowTranslatedHelp &&
      helpPrefixes.includes(prefix) &&
      localizedHelpArticle(url.href)
    ) &&
    !["en", "fr"].includes(locale)
  )
    return;
  return url.href;
}
