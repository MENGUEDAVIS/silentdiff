import { paymentIncident } from "@/domain/payment-incident";
import { missingEvidence } from "./reading-claims";
import { researchTopic, incidentPattern } from "./reading-research";
import {
  appliesToCountry,
  requestedScope,
  scopeSections,
  type Particular,
} from "./reading-scope";
import {
  asksAboutMetaAI,
  privacyScore,
  dataUse,
  type DataUse,
  WHATSAPP_AI_HELP,
} from "./reading-privacy";
import {
  OFFSET_UNIT,
  evidenceMatches,
  type AnswerState,
  type Evidence,
} from "@/domain/before-you-agree";

import {
  CHAT_TOPIC,
  MODEL_TRAINING,
  LIVE_QUESTIONS,
  questionTopic,
  type LiveQuestion as QuestionId,
} from "./reading-questions";
export const READING_LIMIT = 4;

/**
 * Reads a page the visitor supplied. A conclusion exists only when one
 * sentence states the fact without a second, incompatible sentence.
 * A bare topic word selects nothing.
 */
export interface SuppliedPage {
  readonly versionId: string;
  readonly canonicalUrl: string;
  readonly title: string;
  readonly normalizedText: string;
  readonly language?: string;
  readonly sha256: string;
  readonly observedAt: string;
}

export type SuppliedSummary =
  | {
      readonly kind: "price";
      readonly amount: string;
      readonly currency: "EUR" | "USD" | "GBP";
      readonly period: "month" | "year";
    }
  | { readonly kind: "processor_exclusion" }
  | { readonly kind: "data_uses"; readonly uses: readonly DataUse[] }
  | { readonly kind: "renews" }
  | {
      readonly kind: "refund_window";
      readonly days: number;
      readonly onlyIfUnused: boolean;
      readonly from: "purchase" | "payment";
    }
  | { readonly kind: "no_refund" };

export interface SuppliedFinding {
  readonly questionId: QuestionId;
  readonly state: AnswerState;
  readonly presentation: "conclusion" | "passages_only";
  readonly summary: SuppliedSummary | null;
  readonly evidence: readonly Evidence[];
}

const STRONG: Record<Exclude<QuestionId, "custom">, RegExp> = {
  price:
    /(?<!\d)\d{1,12}(?:[.,]\d{1,2})?\s*(?:€|eur\b|usd\b|gbp\b|\$|£)|(?:€|\$|£|usd\b|eur\b|gbp\b)\s*\d/i,
  renewal:
    /automatically renew|renews? (?:not )?automatically|auto(?:matic)?[ -]renew|se renouvelle (?:pas |jamais )?automatiquement|renouvellement automatique|reconduction tacite/i,
  refund:
    /(?:refund|rembours|money back).{0,100}\d{1,3}\s*(?:business |working |calendar )?(?:hours?|heures?|weeks?|semaines?|days?|jours?)|no refunds?|non-refundable|aucun remboursement|pas remboursables?|non remboursable|\d{1,3}\s*(?:days?|jours?).{0,80}(?:refund|rembours)/i,
  "data-collected":
    /we (?:(?:also|may|never|do not|don['’]t) )?(?:use|process|collect|sell|share|retain|store|keep) (?:your |the |this |personal |your contact |that )?(?:data|information)|how we use|we collect|nous (?:ne )?(?:utilisons|traitons|collect|partageons|vendons|conservons|stockons)|nous n[’']utilisons|collect(?:e|ed|ons).{0,50}(?:data|donn[eé]e|email|information)|personal data|donn[eé]es (?:personnelles|à caractère personnel)|pour le compte de nos clients|on behalf of our customers/i,
  recipients:
    /(?:share|disclose|send|transmet|communiqu|partag).{0,60}(?:e-?mail|courriel|phone|téléphone|address|adresse|location|localisation)|receives? (?:your |their )?(?:personal |location |transaction )?(?:data|information)|reçoivent vos données|third part|sous-traitant|(?:share|sell|disclose) (?:your |their )?(?:personal )?(?:data|information)|send (?:your |their |personal )(?:personal )?(?:data|information)|(?:data|information) (?:is|are) (?:not |only )?(?:shared|disclosed|sent) (?:with|to)|donn[eé]es (?:personnelles )?sont (?:partagées|transmises|communiquées) (?:avec|à|aux?)|(?:partag|vend|transmet|communiqu)\w{0,8} (?:(?:pas|jamais) )?(?:vos |les |des )(?:donn|informations)/i,
  "ai-training": MODEL_TRAINING,
  messages: CHAT_TOPIC,
  "message-training": MODEL_TRAINING,

  "sensitive-data":
    /precise location|localisation pr[eé]cise|biometric|biom[eé]tr|passport|pi[eè]ce d.identit/i,
  "content-rights":
    /you retain|vous conservez|intellectual property|licence to use your content|licence sur vos/i,
  "close-account":
    /(?:delet|clos|supprim|clôtur|ferm).{0,30}(?:account|compte)|suppression du compte|close your account|fermer votre compte|cancel your subscription|r[eé]silier/i,
  contact:
    /support@|contact@|help cent(?:er|re)|centre d.aide|customer support/i,
};

// Statement patterns are intentionally narrower than the passage search.
// A question, an exception or a processing time cannot establish entitlement.
const RENEWS =
  /^(?:(?:(?:your|the|our|this) (?:subscription|plan)|subscriptions?) (?:will )?(?:renew[s]? automatically|automatically renew[s]?)(?: (?:each (?:month|year)|monthly|annually|at the end of (?:each|the) (?:billing )?(?:cycle|period)))?|(?:votre |cet |l['’])abonnement se renouvelle automatiquement(?: (?:chaque (?:mois|année)|tous les (?:ans|mois)|à la fin de chaque période annuelle))?)[.!]?$/iu;
const NO_REFUND =
  /^(?:all sales are non-refundable|no refunds?(?: (?:are|will be) (?:issued|given|provided))?|aucun remboursement(?: n['’]est (?:possible|accordé))?|les achats ne sont pas remboursables)[.!]?$/iu;
const REFUND_EN =
  /^(?:you (?:may|can) request a refund|(?:a refund is|refunds are) available) within (\d{1,3}) days? of (payment|purchase)(?: (only if (?:the )?service has not been used|if unused))?[.!]?$/iu;
const REFUND_FR =
  /^(?:vous pouvez demander un remboursement|un remboursement est possible) dans les (\d{1,3}) jours? (?:suivant|après) (le paiement|l['’]achat)(?: ((?:seulement|uniquement) si le service n['’]a pas été utilisé))?[.!]?$/iu;

function refundStatement(text: string): SuppliedSummary | null {
  if (NO_REFUND.test(text)) return { kind: "no_refund" };
  const match = REFUND_EN.exec(text) ?? REFUND_FR.exec(text);
  if (!match) return null;
  const days = Number(match[1]);
  return days >= 1 && days <= 365
    ? {
        kind: "refund_window",
        days,
        from: /payment|paiement/iu.test(match[2] ?? "")
          ? "payment"
          : "purchase",
        onlyIfUnused: !!match[3],
      }
    : null;
}

const PERIOD =
  /\b(?:monthly|annually|yearly|months?|years?|mois|ans?|années?|mensuel(?:le)?|annuel(?:le)?|mo|yr)\b/iu;
const PRICE_INTRO =
  /^(?:(?:the|our|this|your) (?:(?:[\p{L}-]+ ){0,3}(?:plan|subscription|price|fee)) (?:costs|is)|(?:le |notre |votre |l['’])(?:forfait|tarif|prix|abonnement)(?: [\p{L}-]+){0,2} (?:coûte|est de|est à)) /iu;
const PRICE =
  /^(?:(€|£|USD|US\$|EUR|GBP) )?((?:\d{1,3}(?: \d{3}){1,3}|\d{1,10})(?:[.,]\d{1,2})?)(?: ?(€|£|USD|US\$|EUR|GBP))? ?(per month|a month|each month|monthly|\/mo|\/month|par mois|chaque mois|per year|a year|each year|annually|yearly|\/yr|\/year|par an|chaque année)[.!]?$/iu;

function priceStatement(sentence: string): SuppliedSummary | null {
  const text = sentence
    .replace(PRICE_INTRO, "")
    .replace(/^(€|£|US\$)(?=\d)/u, "$1 ");
  const match = PRICE.exec(text);
  if (!match || !!match[1] === !!match[3] || !match[2] || !match[4])
    return null;
  const currency = (match[1] ?? match[3])?.toUpperCase();
  return {
    kind: "price",
    amount: match[2].replaceAll(" ", "").replace(",", "."),
    currency:
      currency === "€" || currency === "EUR"
        ? "EUR"
        : currency === "£" || currency === "GBP"
          ? "GBP"
          : "USD",
    period: /month|mois|\/mo$/iu.test(match[4]) ? "month" : "year",
  };
}

function* splitSentences(text: string) {
  let cursor = 0;
  for (const boundary of text.matchAll(/(?<=[.!?])\s+|\n+|$/gu)) {
    const raw = text.slice(cursor, boundary.index);
    const sentence = raw.trim();
    if (sentence)
      yield { text: sentence, start: cursor + raw.indexOf(sentence) };
    cursor = boundary.index + boundary[0].length;
  }
}

export const limitation =
  /^(?:however\b|nevertheless\b|but\b|toutefois\b|cependant\b|en revanche\b|except|unless|only (?:if|for)|this (?:does not|only) appl|billed|subject to|sauf|uniquement|facturation|sous réserve|cette (?:offre|règle) ne)/iu;

const refundCondition =
  /(?:receipt|proof of purchase|reçu|justificatif|preuve d.achat|defect|défect|non.rembours|excluded|exclu|is required|obligatoire|must be|doit être)/iu;
export function* sentences(text: string) {
  let pending: { text: string; start: number } | undefined;
  for (const current of splitSentences(text)) {
    if (
      pending &&
      (limitation.test(current.text) ||
        limitation.test(pending.text) ||
        (STRONG.refund.test(pending.text) &&
          refundCondition.test(current.text)) ||
        (STRONG.refund.test(current.text) &&
          refundCondition.test(pending.text))) &&
      current.start - pending.start - pending.text.length <= 3
    ) {
      yield {
        start: pending.start,
        text: text.slice(pending.start, current.start + current.text.length),
      };
      pending = undefined;
    } else {
      if (pending) yield pending;
      pending = current;
    }
  }
  if (pending) yield pending;
}

// Look for the requested operation, not a generic word such as "account".
const withdrawalRight =
  /r[eé]tract(?:ation|er|ez)|right (?:of withdrawal|to withdraw(?! (?:your |my |the )?(?:consent|funds|money|cash|request)))|withdraw(?:al)? (?:from (?:this |the |my |your )?(?:contract|agreement|purchase)|period)|cooling[- ]off period/iu;
const operations = [
  [withdrawalRight, withdrawalRight],
  [
    /géolocalisation|localisation|location data/iu,
    /géolocalisation|localisation|location (?:data|information)|precise location|\bGPS\b/iu,
  ],
  [
    /frais|fees?\b/iu,
    /(?:\bfees?\b|charges?\b|frais|tarif|commission|cost of).{0,90}(?:transfer|transaction|convert|withdraw|retrait|compte|devises|currency|account|cash|taux|rate|mensuel)|(?:convert|exchange|withdraw|transaction|transfert|retrait|compte|devise|account).{0,90}(?:fees?|charges?|frais|commission|tarif)/iu,
  ],
  [/carte sim|ma sim|sim card/iu, /\bsim(?: card)?\b|carte sim/iu],
  [
    /mauvais numéro|wrong number/iu,
    /wrong (?:recipient|number)|erroneous|mistaken transfer|mauvais (?:destinataire|numéro)|erreur de transfert|annuler (?:un|le) transfert|transaction reversal/iu,
  ],
  [/héberg|hosted/iu, /héberg|hosted|hosting|data cent(?:er|re)/iu],
  [
    /targeted advertising|publicité ciblée/iu,
    /targeted (?:advertising|ads)|personalized ads|publicité ciblée|interest.based (?:advertising|ads)/iu,
  ],
  [
    /merchant payouts?|freeze my wallet/iu,
    /payouts?|freeze|frozen|suspend.{0,35}(?:wallet|account)|gel du compte/iu,
  ],
  [
    /keep my number|portabilité/iu,
    /portability|porting|portabilité|conserver (?:mon|votre) numéro/iu,
  ],
  [/export my|exporter mes/iu, /export|download (?:a copy|your)|portabilité/iu],
] as const;
function serviceTopic(prompt: string) {
  const incident = paymentIncident(prompt);
  if (incident) return incidentPattern(incident);
  return operations.find(([query]) => query.test(prompt))?.[1];
}
function relevance(text: string, question: QuestionId, prompt?: string) {
  if (question !== "data-collected") return 0;
  if (asksAboutMetaAI(prompt)) return privacyScore(text, true);
  if (dataUse(text)) return 9;
  if (!privacyScore(text, false)) return 0;
  if (
    /conserv|retain|how long|combien de temps/iu.test(prompt ?? "") &&
    /conserv|retain|keep|storage|durée/iu.test(text)
  )
    return 8;
  if (
    /(?:we (?:also |may )?(?:use|process)|nous (?:utilisons|traitons)|traitent (?:également )?vos données|utilis(?:e|ons|ent) vos données|use your personal data).{0,110}(?:to |pour |afin |for )/iu.test(
      text,
    )
  )
    return 6;
  return privacyScore(text, false);
}
function afterClosure(question: QuestionId, prompt?: string) {
  return (
    question === "close-account" &&
    /reste|subsist|conserv|sauvegarde|remain|retain|kept|backups?|keep|what happens|que deviennent/iu.test(
      prompt ?? "",
    )
  );
}
const closureEffects = [
  /(?:suppression|delet|disappear|effac|remov|base active|active database).{0,130}(?:sauvegardes?|backups?)|(?:sauvegardes?|backups?).{0,100}(?:suppression|delet|remain|retain|effac)/iu,
  /(?:suppression|delet|ferm|clos).{0,100}(?:effa|remov|eras|base active|live database)|(?:effa|remov|eras).{0,100}(?:suppression|delet|ferm|clos)/iu,
  /(?:partag|shared|archives?|public).{0,90}(?:subsist|remain|conserv|available|accessibles?|retain)/iu,
];
function topicMatcher(question: QuestionId, prompt?: string) {
  const meta = asksAboutMetaAI(prompt);
  const sector =
    prompt &&
    questionTopic(prompt) === question &&
    ["custom", "data-collected", "price", "recipients"].includes(question)
      ? serviceTopic(prompt)
      : undefined;
  const retention =
    question === "data-collected" &&
    /how long|retain|keep my|combien de temps|durée|conserv/iu.test(
      prompt ?? "",
    );
  const effects = afterClosure(question, prompt);
  const terms =
    question === "custom"
      ? (prompt?.toLowerCase().match(/\p{L}{4,}/gu) ?? [])
          .filter(
            (term) =>
              ![
                "what",
                "when",
                "where",
                "does",
                "with",
                "your",
                "pour",
                "comment",
                "quand",
                "quel",
                "quelle",
                "sont",
                "mes",
                "dans",
                "vous",
                "whatsapp",
              ].includes(term),
          )
          .slice(0, 10)
      : [];
  return (text: string) => {
    if (
      retention &&
      !/retain|keep|stor(?:e|age)|conserv|stock|durée/iu.test(text)
    )
      return null;
    if (effects) {
      for (const [effect, pattern] of closureEffects.entries()) {
        const match = pattern.exec(text);
        if (match) return { index: match.index, effect };
      }
    }
    if (sector && !meta) {
      if (question === "recipients" && !STRONG.recipients.test(text))
        return null;
      return sector.exec(text);
    }
    if (question === "message-training" && !CHAT_TOPIC.test(text)) return null;
    if (meta && question === "data-collected")
      return privacyScore(text, true) ? { index: 0 } : null;
    if (meta && !asksAboutMetaAI(text)) return null;
    const lower = question === "custom" ? text.toLowerCase() : "";
    return question === "custom"
      ? terms
          .map((term) => ({ index: lower.indexOf(term) }))
          .find((m) => m.index >= 0)
      : STRONG[question].exec(text);
  };
}

// Prefer a complete answer to the selected question over a longer page with
// more navigation text. Never stitch two versions together into one quote.
export function preferRenderedText(
  direct: string,
  rendered: string,
  question: QuestionId | "overview",
  prompt?: string,
) {
  if (question !== "overview") {
    const matches = topicMatcher(question, prompt);
    const contains = (text: string) => {
      let best = 0;
      for (const sentence of sentences(text))
        if (matches(sentence.text)) {
          if (question !== "data-collected") {
            if (!missingEvidence(question, prompt ?? "", [sentence.text]))
              return 2;
            best = 1;
            continue;
          }
          best = Math.max(
            best,
            privacyScore(sentence.text, asksAboutMetaAI(prompt)),
          );
        }
      return best;
    };
    const local = contains(direct);
    const remote = contains(rendered);
    if (local !== remote) return remote > local;
  }
  return rendered.length > direct.replace(/\s+/gu, " ").length;
}
export function particularClauses(
  pages: readonly (SuppliedPage & { region?: string })[],
  question?: QuestionId,
  prompt?: string,
) {
  const found: Particular[] = [];
  for (const page of pages) {
    const { sections } = scopeSections(page.normalizedText);
    const region = page.region;
    if (region && /^[A-Z]{2,3}$/u.test(region)) {
      const relevant = analyzeSuppliedPages([page], prompt)
        .filter((f) => !question || f.questionId === question)
        .flatMap((f) => f.evidence)
        .filter(
          (e) =>
            !sections.some(
              (section) =>
                e.start >= section.start &&
                e.start < section.start + section.text.length,
            ),
        );
      for (const e of relevant.slice(0, 3))
        found.push({
          areas: [region],
          profiles: [],
          heading: "",
          start: e.start,
          excerpt: e.excerpt,
          title: page.title,
          url: page.canonicalUrl,
          topics: question ? [question] : [],
        });
    }
    for (const section of sections) {
      const text = section.text;
      const topics = LIVE_QUESTIONS.filter((q) =>
        topicMatcher(q, prompt)(text),
      );
      if (
        question &&
        !(question === "custom"
          ? topicMatcher(question, prompt)(text)
          : topics.includes(question)) &&
        !(
          question === "data-collected" &&
          !serviceTopic(prompt ?? "") &&
          !asksAboutMetaAI(prompt) &&
          !/conserv|retain|how long|combien de temps/iu.test(prompt ?? "") &&
          /privacy|données|information|data|confidentialité|opt out|object to|opposer|consent/iu.test(
            text,
          )
        ) &&
        !(question === "refund" && /rembours|refund/iu.test(text))
      )
        continue;
      if (!section.text) continue;
      const areas =
        region && /^[A-Z]{2,3}$/u.test(region)
          ? [...new Set([region, ...section.scope.areas])]
          : section.scope.areas;
      const excerpt = section.text.slice(0, 1000);
      if (
        page.normalizedText.slice(
          section.start,
          section.start + excerpt.length,
        ) !== excerpt
      )
        throw new Error("Unverified scope");
      found.push({
        ...section.scope,
        areas,
        heading: section.heading,
        start: section.start,
        excerpt,
        title: page.title,
        url: page.canonicalUrl,
        topics,
      });
      if (found.length >= 120) return found;
    }
  }
  return found;
}
function generalPages(pages: readonly SuppliedPage[]) {
  return pages.map((page) => ({
    ...page,
    normalizedText: scopeSections(page.normalizedText).general,
  }));
}
export function readingExcerpts(
  pages: readonly SuppliedPage[],
  question: QuestionId,
  prompt?: string,
) {
  return rankExcerpts(generalPages(pages), question, prompt);
}
// Country-specific evidence stays tied to the original UTF-16 offsets.
// A province's policy cannot stand in for its entire country.
export function regionalExcerpts(
  pages: readonly (SuppliedPage & { region?: string })[],
  question: QuestionId,
  prompt: string,
  area: string,
) {
  const profiles = requestedScope(prompt).profiles;
  const applies = (code: string) => appliesToCountry(code, area);
  const eligible = pages.filter(
    (page) => !page.region || page.region === "Global" || applies(page.region),
  );
  const clauses = particularClauses(eligible, question, prompt);
  const excluded =
    /(?:\boutside|\bexcept\b(?: for)?|exception of (?:residents|users|customers|people)|\bexcluding|\bnot applicable|\bhors (?:de|du)|\bsauf |à l.exception de|ne s.applique pas)/iu;
  const isExcluded = (item: Particular) => {
    // A storage destination is distinct from a restriction on eligible users.
    const text =
      question === "data-collected"
        ? item.excerpt.replace(
            /\b(?:transfers?|transferred|store[ds]?|processed) (?:your |the |certain )?(?:personal )?(?:data |information )?outside\b|(?:traitées?|transférées?|stockées?) hors (?:du|de)\b/giu,
            "",
          )
        : item.excerpt;
    return excluded.test(item.heading + " " + text);
  };
  if (clauses.some((item) => item.areas.some(applies) && isExcluded(item)))
    return { passages: [], general: false };
  const specific = clauses.flatMap((item) => {
    if (
      isExcluded(item) ||
      !item.areas.length ||
      !item.areas.every(applies) ||
      item.profiles.some((profile) =>
        profile === "ai"
          ? !asksAboutMetaAI(prompt)
          : !profiles.includes(profile),
      )
    )
      return [];
    const page = eligible.find((p) => p.canonicalUrl === item.url);
    if (!page || item.excerpt.length >= 1000) return [];
    const evidence = cite(
      page,
      question,
      { start: item.start, text: item.excerpt },
      0,
    );
    if (evidence.excerpt !== item.excerpt) return [];
    return [{ ...evidence, section: item.heading }];
  });
  const local = readingExcerpts(
    eligible.filter((p) => p.region && applies(p.region)),
    question,
    prompt,
  );
  const selected = [...specific, ...local].filter(
    (row, i, all) =>
      all.findIndex(
        (other) =>
          other.versionId === row.versionId && other.start === row.start,
      ) === i,
  );
  if (selected.length) {
    const ranked = selected
      .map((row) => ({ row, score: relevance(row.excerpt, question, prompt) }))
      .sort((a, b) => b.score - a.score);
    return {
      passages: ranked.slice(0, 12).map((entry) => entry.row),
      general: false,
    };
  }
  // Do not override a relevant conditional clause with the general rule.
  if (clauses.some((item) => item.areas.some(applies)))
    return { passages: [], general: false };
  return {
    passages: readingExcerpts(
      eligible.filter((p) => !p.region || p.region === "Global"),
      question,
      prompt,
    ).slice(0, 12),
    general: true,
  };
}
export function conflictingRefunds(excerpts: readonly Evidence[]) {
  const claims = new Set(
    excerpts.flatMap(({ excerpt }) =>
      [...sentences(excerpt)].flatMap(({ text }) => {
        const fact = refundStatement(text);
        return fact ? [JSON.stringify(fact)] : [];
      }),
    ),
  );
  return claims.size > 1;
}
function rankExcerpts(
  pages: readonly SuppliedPage[],
  question: QuestionId,
  prompt?: string,
) {
  const matchText = topicMatcher(question, prompt);
  const merchant =
    question === "data-collected" &&
    /(?:clients?|customers?|contacts?|coordonnées)/iu.test(prompt ?? "");
  if (question === "data-collected") {
    const ranked: { score: number; evidence: Evidence }[] = [];
    for (const page of pages) {
      const best: typeof ranked = [];
      for (const sentence of sentences(page.normalizedText)) {
        if (sentence.text.length < 24 || sentence.text.length > 700) continue;
        const match = matchText(sentence.text);
        if (!match) continue;
        const score =
          merchant &&
          /(?:pour le compte de nos clients|données (?:de nos |des )?clients|on behalf of our customers|customer data)/iu.test(
            sentence.text,
          )
            ? 7
            : relevance(sentence.text, question, prompt);
        if (
          !score ||
          (best.length === 12 && score <= (best[11]?.score ?? 0)) ||
          best.some((item) => item.evidence.excerpt === sentence.text)
        )
          continue;
        best.push({
          score,
          evidence: cite(page, question, sentence, match.index),
        });
        best.sort((a, b) => b.score - a.score);
        if (best.length > 12) best.pop();
      }
      ranked.push(...best);
    }
    const seen = new Set<string>();
    return ranked
      .sort((a, b) => b.score - a.score)
      .flatMap(({ evidence }) => {
        if (seen.has(evidence.excerpt)) return [];
        seen.add(evidence.excerpt);
        return [evidence];
      });
  }
  // Reserve space for distinct consequences before generic account instructions.
  const effects = afterClosure(question, prompt)
    ? new Map<number, Evidence>()
    : undefined;
  const preferred: Evidence[] = [];
  const other: Evidence[] = [];
  for (const page of pages) {
    const primary: Evidence[] = [];
    const secondary: Evidence[] = [];
    for (const sentence of sentences(page.normalizedText)) {
      const match = matchText(sentence.text);
      if (!match || sentence.text.length < 24 || sentence.text.length > 700)
        continue;
      if (effects && "effect" in match && typeof match.effect === "number") {
        if (!effects.has(match.effect))
          effects.set(
            match.effect,
            cite(page, question, sentence, match.index),
          );
        continue;
      }
      // Long policies often introduce the topic well before describing the uses.
      const direct =
        question !== "messages" ||
        (/(?:encrypt|chiffr|stor(?:e|age)|retain|conserv|deliver|undelivered|read your|access|stock|livr|supprim|delet)/iu.test(
          sentence.text,
        ) &&
          /[.!?]$/u.test(sentence.text));
      const group = direct ? primary : secondary;
      if (group.length < 12)
        group.push(cite(page, question, sentence, match.index));
      if (primary.length === 12 && !effects) break;
    }
    preferred.push(...primary);
    other.push(...secondary.slice(0, 12 - primary.length));
  }
  return [...(effects?.values() ?? []), ...preferred, ...other];
}

export function cite(
  page: SuppliedPage,
  questionId: QuestionId,
  sentence: { text: string; start: number },
  focus: number,
): Evidence {
  const width = 700;
  const offset = Math.max(
    0,
    Math.min(sentence.text.length - width, focus - 180),
  );
  let start = sentence.start + offset;
  let end = Math.min(start + width, sentence.start + sentence.text.length);
  if (/[\uDC00-\uDFFF]/.test(page.normalizedText.charAt(start))) start++;
  if (/[\uD800-\uDBFF]/.test(page.normalizedText.charAt(end - 1))) end--;
  const excerpt = page.normalizedText.slice(start, end);
  const evidence: Evidence = {
    clauseId: questionId,
    versionId: page.versionId,
    sha256: page.sha256,
    canonicalUrl: page.canonicalUrl,
    section: "",
    language: page.language ?? "und",
    observedAt: page.observedAt,
    excerpt,
    start,
    end,
    offsetUnit: OFFSET_UNIT,
    contextBefore: "",
    contextAfter: "",
    documentTitle: page.title,
  };
  if (!evidenceMatches(page, evidence)) throw new Error("Unverified excerpt");
  return evidence;
}

interface Candidates {
  readonly excerpts: Evidence[];
  readonly claims: Map<
    string,
    { summary: SuppliedSummary; evidence: Evidence }
  >;
  unclear: boolean;
}

function result(
  questionId: QuestionId,
  candidates: Candidates,
  allowDataSummary: boolean,
): SuppliedFinding {
  const first = candidates.excerpts[0];
  if (allowDataSummary && questionId === "data-collected" && first) {
    const uses = new Set<DataUse>();
    const evidence = candidates.excerpts.filter((item) => {
      if (item.versionId !== first.versionId) return false;
      const use = dataUse(item.excerpt);
      if (!use || uses.has(use)) return false;
      const official =
        use === "shared" || use === "replies"
          ? item.canonicalUrl === WHATSAPP_AI_HELP
          : /^https:\/\/x\.com\/(?:en\/)?privacy\/?$/u.test(item.canonicalUrl);
      if (official) uses.add(use);
      return official;
    });
    if (uses.size && evidence[0] === first)
      return {
        questionId,
        state: "conditional",
        presentation: "conclusion",
        summary: { kind: "data_uses", uses: [...uses] },
        evidence,
      };
  }
  if (
    questionId === "data-collected" &&
    first &&
    /^(?:(?:Pour éviter toute ambiguïté, )?notre Politique de Protection ne s['’]applique pas dans la mesure où nous traitons des Données à Caractère Personnel en tant que sous-traitant pour le compte de nos clients|(?:For the avoidance of doubt, )?our Privacy Statement does not apply to the extent we process Personal Data in the role of a processor on behalf of our customers)\.$/iu.test(
      first.excerpt,
    )
  ) {
    return {
      questionId,
      state: "conditional",
      presentation: "conclusion",
      summary: { kind: "processor_exclusion" },
      evidence: [first],
    };
  }
  const claims = [...candidates.claims.values()];
  const conflict =
    questionId === "refund" &&
    new Set(
      claims.map(({ summary }) =>
        summary.kind === "refund_window" ? summary.days : summary.kind,
      ),
    ).size > 1;
  const proved = claims.length === 1 && !candidates.unclear;
  const summary = proved ? (claims[0]?.summary ?? null) : null;
  // The excerpt cap applies after, never before, finding the supporting text.
  const evidence = [
    ...new Set([...claims.map((c) => c.evidence), ...candidates.excerpts]),
  ].slice(0, 3);
  const state: AnswerState = conflict
    ? "conflicting"
    : summary?.kind === "refund_window" && summary.onlyIfUnused
      ? "conditional"
      : summary
        ? "documented"
        : evidence.length
          ? "insufficient_evidence"
          : "not_found_in_reviewed_documents";
  return {
    questionId,
    state,
    presentation:
      state === "insufficient_evidence" ? "passages_only" : "conclusion",
    summary,
    evidence,
  };
}

export function analyzeSuppliedPages(
  pages: readonly SuppliedPage[],
  prompt?: string,
): SuppliedFinding[] {
  // Only summarize broad data-use questions. A specific request (retention,
  // resale, location, etc.) needs its own answer, even for familiar sources.
  const broad =
    !prompt ||
    (/(?:comment|que font|qu[e’']est.ce|what|how).{0,60}(?:utilis|font|données|informations|data|information)/iu.test(
      prompt,
    ) &&
      !/(?:durée|conserv|temps|long|retain|keep|stor|sell|vend|partag|share|advert|publicit|effac|supprim|delet|photos?|contacts?|clients?|localisation|location|age|train|entra[iî]n|si je refuse|opt out)/iu.test(
        prompt,
      ));
  const withdrawn = pages.some((page) =>
    /no longer (?:use|appl)|(?:do not|never|don['’]t) use [^.!?\n]{0,100}(?:train|personali[sz]|advertis)|(?:ne |n['’])[^.!?\n]{0,40}(?:plus|pas|jamais)[^.!?\n]{0,60}(?:entra[iî]n|modèles|personnalis)|(?:clause|section).{0,30}(?:obsolete|withdrawn|superseded)/iu.test(
      page.normalizedText,
    ),
  );
  const originals = pages;
  pages = generalPages(pages);
  const ids: readonly QuestionId[] = prompt
    ? [...LIVE_QUESTIONS, "custom"]
    : LIVE_QUESTIONS;
  const topics = ids.map<{
    questionId: QuestionId;
    candidates: Candidates;
  }>((questionId) => ({
    questionId,
    candidates: { excerpts: [], claims: new Map(), unclear: false },
  }));
  const ranked = new Set<QuestionId>([
    "messages",
    "message-training",
    "custom",
    "data-collected",
  ]);
  if (
    afterClosure("close-account", prompt) &&
    prompt &&
    questionTopic(prompt) === "close-account"
  )
    ranked.add("close-account");
  if (asksAboutMetaAI(prompt)) {
    ranked.add("ai-training");
    ranked.add("recipients");
  }
  for (const topic of topics) {
    if (ranked.has(topic.questionId))
      topic.candidates.excerpts.push(
        ...rankExcerpts(pages, topic.questionId, prompt).slice(0, 3),
      );
  }
  for (const page of pages) {
    for (const sentence of sentences(page.normalizedText)) {
      for (const { questionId, candidates } of topics) {
        if (questionId === "custom" || ranked.has(questionId)) continue;
        const match = STRONG[questionId].exec(sentence.text);
        if (!match) continue;
        const interpreted =
          questionId === "price" ||
          questionId === "renewal" ||
          questionId === "refund";
        if (
          candidates.excerpts.length === 3 &&
          (!interpreted || candidates.claims.size >= 2)
        )
          continue;
        const evidence = cite(page, questionId, sentence, match.index);
        if (candidates.excerpts.length < 3) candidates.excerpts.push(evidence);
        if (!interpreted) continue;
        const text = sentence.text.replace(/\s+/gu, " ");
        if (questionId === "price" && !PERIOD.test(text)) continue;
        let summary: SuppliedSummary | null = null;
        if (evidence.excerpt === sentence.text) {
          if (questionId === "price") summary = priceStatement(text);
          if (questionId === "renewal" && RENEWS.test(text))
            summary = { kind: "renews" };
          if (
            questionId === "refund" &&
            !refundCondition.test(prompt ?? "") &&
            researchTopic("refund", prompt) !== "refundPayment"
          )
            summary = refundStatement(text);
        }
        if (!summary) {
          candidates.unclear = true;
          if (
            candidates.excerpts.length === 3 &&
            !candidates.excerpts.includes(evidence)
          )
            candidates.excerpts[2] = evidence;
          continue;
        }
        const key = JSON.stringify(summary);
        if (!candidates.claims.has(key))
          candidates.claims.set(key, { summary, evidence });
      }
    }
  }
  // Preserve restricted passages as quotes when no general rule was found.
  // They are never interpreted as an unconditional answer or sent to Bedrock.
  for (const page of originals) {
    for (const section of scopeSections(page.normalizedText).sections) {
      if (section.heading || section.text.length > 700) continue;
      for (const { questionId, candidates } of topics) {
        if (candidates.excerpts.length || questionId === "data-collected")
          continue;
        const match = topicMatcher(questionId, prompt)(section.text);
        if (match)
          candidates.excerpts.push(
            cite(page, questionId, section, match.index),
          );
      }
    }
  }
  return topics.map(({ questionId, candidates }) =>
    result(questionId, candidates, broad && !withdrawn),
  );
}
