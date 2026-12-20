import { legalIntent, legalTopics, type LegalIntent } from "./legal-topics";
import { countries } from "./reading-scope";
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
    /\bsim\b|inactiv|dormant|désactiv|deactiv|validity|validité/iu,
  ],
  dispute: [
    "report unauthorized debit card transaction",
    /disput|unauthori[sz]ed|contester|non autoris/iu,
  ],
  export: [
    "export download personal data",
    /export|download.{0,45}data|télécharg.{0,45}données/iu,
  ],
  cancel: ["cancel subscription", /cancel|résili|désabonn/iu],
  customerClosure: [
    "how to close or delete my own account",
    /clos|delet|ferm|clôtur|supprim|suppression/iu,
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
  if (/keep my number|portabilité|conserver mon numéro/iu.test(prompt))
    return "portability";
  if (/\bsim\b/iu.test(prompt) && /inactiv|désactiv|deactiv/iu.test(prompt))
    return "inactiveSim";
  if (/wrong number|mauvais numéro/iu.test(prompt)) return "reversal";
  if (
    /débit.{0,25}non autorisé|unauthori[sz]ed (?:debit|payment)/iu.test(prompt)
  )
    return "dispute";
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
export function researchLink(
  source: URL,
  raw: string,
  allowTranslatedHelp = false,
): string | undefined {
  try {
    const url = new URL(validateAndNormalizePublicUrl(raw).canonicalUrl);
    const domain = publicDomain(source.href);
    const prefix = url.hostname.slice(0, -domain.length);
    if (
      url.protocol !== "https:" ||
      url.search ||
      !url.hostname.endsWith(domain) ||
      !["", "www.", ...helpPrefixes].includes(prefix)
    )
      return;
    const path = decodeURIComponent(url.pathname);
    if (
      /[%?#\\]|(?:^|\/)(?:book|shelf|login|auth|forms?|signin|community|forums?|users?|posts?|status|archives?|history|revisions?|versions?)(?:\/|$)|\b(?:19|20)\d{2}\b|\.(?:pdf|zip|exe)$/iu.test(
        path,
      )
    )
      return;
    if (!prefix || prefix === "www.") {
      if (
        !/(?:^|[/_-])(?:account\/how-to-(?:close|delete)-your-account|help\w*|assistance|support|safety|trust|licen[cs]e|policy|policies|privacy|legal|terms|conditions|tarifs?|pricing|refunds?|portabilite|portabilité|fees|billing|returns?)(?:[./_-]|$)/iu.test(
          path,
        )
      )
        return;
    }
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
        allowTranslatedHelp &&
        helpPrefixes.includes(prefix) &&
        localizedHelpArticle(url.href)
      ) &&
      !["en", "fr"].includes(locale)
    )
      return;
    return url.href;
  } catch (error) {
    if (error instanceof UnsafeUrlError || error instanceof URIError) return;
    throw error;
  }
}
