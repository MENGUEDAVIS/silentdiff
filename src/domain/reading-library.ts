import { cameroon } from "@/data/cameroon";
import { mobileMoneySources, paymentPublishers } from "@/data/mobile-money";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import { legalSource } from "./legal-sources";
import { WHATSAPP_AI_HELP } from "./reading-privacy";
import type { LiveQuestion } from "./reading-questions";
const officialPaths = new Set([
  mobileMoneySources.reverse,
  ...PUBLIC_CATALOGUE_COMPANIES.flatMap((c) =>
    c.documents.map((d) => d.officialUrl),
  ),
  ...cameroon.map((c) => c.url),
  ...paymentPublishers.flatMap((p) => p.documents.map((d) => d.url)),
]);
// Only an exact public catalogue path may acquire a language prefix.
export function isCatalogueTranslation(url: string, original?: string) {
  const u = new URL(url);
  if (u.search || u.hash || u.username || u.password || u.href !== url)
    return false;
  const base =
    u.origin + u.pathname.replace(/^\/(?:en|fr)(?:-[a-z]{2})?(?=\/)/iu, "");
  return (
    base !== url && (!original || original === base) && officialPaths.has(base)
  );
}
// A submitted URL with a query string never enters the shared library.
export function shareablePolicy(url: string) {
  if (
    url ===
    "https://www.standardbank.co.za/southafrica/personal/about-us/legal/privacy-statement"
  )
    return true;
  if (
    legalSource(url) ||
    url === WHATSAPP_AI_HELP ||
    officialPaths.has(url) ||
    isCatalogueTranslation(url)
  )
    return true;
  const u = new URL(url);
  return (
    u.protocol === "https:" &&
    !u.search &&
    !u.hash &&
    !u.username &&
    !u.password &&
    !u.port &&
    !u.hostname.endsWith(".") &&
    ((/^(?:help|support)\./u.test(u.hostname) &&
      /^\/hc\/(?:en|fr)-[a-z]{2}\/articles\/\d{6,18}-[a-z][a-z0-9-]{4,160}\/?$/iu.test(
        u.pathname,
      )) ||
      (/^faq\./u.test(u.hostname) && /^\/\d{10,18}\/?$/u.test(u.pathname)) ||
      /^\/(?:legal\/)?ai-(?:features-addendum|trust|terms|policy)\/?$/iu.test(
        u.pathname,
      ) ||
      /^\/(?:(?:[a-z]{2}(?:-[a-z]{2})?)\/)?(?:(?:company\/)?legal\/)?(?:privacy(?:-policy|-notice)?|terms(?:-of-(?:use|service))?|tos|licen[cs]e|tarifs|pricing|legal|cookies|confidentialite|cgu|cgv|refunds|end-user-agreement)\/?$/iu.test(
        u.pathname,
      ))
  );
}

const policyTerms: Record<LiveQuestion | "overview", string> = {
  "data-collected":
    "privacy OR confidentialité OR information OR data OR données",
  messages: "messages OR chats OR discussions OR encrypted OR chiffrés",
  "message-training": "training OR train OR entraînement OR entraîner",
  "ai-training": "training OR train OR entraînement OR entraîner",
  "sensitive-data": "sensitive OR sensibles OR biometric OR localisation",
  price: "price OR pricing OR prix OR tarif OR billing",
  refund: "refund OR refunds OR remboursement OR remboursable",
  renewal: "renewal OR renews OR reconduction OR renouvellement",
  recipients: "share OR disclose OR third OR partage OR tiers",
  "content-rights": "license OR licence OR intellectual OR propriété",
  "close-account": "delete OR deletion OR suppression OR fermer",
  contact: "contact OR contacter",
  custom: "terms OR conditions OR privacy OR confidentialité",
  overview: "terms OR conditions OR privacy OR confidentialité",
};
export function searchTerms(question: LiveQuestion | "overview") {
  return policyTerms[question];
}
