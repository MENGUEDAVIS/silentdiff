import { simInactivity } from "./reading-claims";
import { researchTopic } from "./reading-research";
import { evidenceMatches, type Evidence } from "./before-you-agree";
import { asksAboutMetaAI, privacyScore } from "./reading-privacy";
import {
  CHAT_TOPIC,
  MODEL_TRAINING,
  type LiveQuestion,
} from "./reading-questions";
import {
  countries,
  scopeSections,
  requestedScope,
  appliesToCountry,
} from "./reading-scope";
import {
  cite,
  conflictingRefunds,
  readingExcerpts,
  regionalExcerpts,
  sentences,
  type SuppliedPage,
} from "./supplied-reading";

export type ReadingRanker = (
  query: string,
  texts: readonly string[],
) => Promise<number[]>;
type Page = SuppliedPage & { region?: string };
type Selection = { passages: Evidence[]; general: boolean };

// A sole country on the documents labels the answer. It says nothing about
// where the reader lives. Never infer a country across mixed collections.
export function documentAreas(pages: readonly Page[], prompt: string) {
  const requested = requestedScope(prompt);
  if (requested.areas.length || requested.profiles.length)
    return requested.areas.slice(0, 2);
  const country = pages[0]?.region;
  return country &&
    countries.includes(country) &&
    pages.every((page) => page.region === country)
    ? [country]
    : [];
}

function applicable(prompt: string, item: Evidence) {
  const text = item.excerpt;
  if (
    /keep my number|portabilité|conserver mon numéro/iu.test(prompt) &&
    (!/numéro|number|porting/iu.test(text) || /[?:]$/u.test(text))
  )
    return false;
  if (
    /\bsim\b/iu.test(prompt) &&
    /inactiv|désactiv|deactiv/iu.test(prompt) &&
    !simInactivity.test(text)
  )
    return false;
  if (
    /free trial|trial period|période gratuite|essai gratuit/iu.test(prompt) &&
    !/\btrial\b|free period|période gratuite|essai/iu.test(text)
  )
    return false;
  if (
    /who owns|qui possède/iu.test(prompt) &&
    !/your (?:own |uploaded )?(?:content|work|files)|user.generated|user content|you (?:post|upload|submit|create)|vos (?:contenus|créations|fichiers)|vous (?:publiez|créez|téléversez)/iu.test(
      text,
    )
  )
    return false;
  if (
    /return shipping|frais de retour/iu.test(prompt) &&
    !/(?:shipping|postage|delivery|frais|livraison).{0,75}(?:retour|return)|(?:return|retour).{0,75}(?:shipping|postage|delivery|frais|livraison)/iu.test(
      text,
    )
  )
    return false;
  if (
    /who owns|qui possède/iu.test(prompt) &&
    !/owner|retain.{0,50}rights|own (?:your|the)|appartien|propriét|conserv.{0,50}droits/iu.test(
      text,
    )
  )
    return false;
  if (
    item.clauseId === "message-training" &&
    (!CHAT_TOPIC.test(text) || !MODEL_TRAINING.test(text))
  )
    return false;
  if (asksAboutMetaAI(prompt) && !privacyScore(text, true)) return false;
  if (
    /location data|localisation/iu.test(prompt) &&
    !/localisation|\blocation\b|\bgps\b/iu.test(text)
  )
    return false;
  if (
    /transaction data|données.{0,18}transactions|historique de paiement/iu.test(
      prompt,
    ) &&
    !/transaction|payment|paiement/iu.test(text)
  )
    return false;
  if (
    item.clauseId === "data-collected" &&
    /how long|combien de temps|retain|conserv|durée/iu.test(prompt) &&
    !/retain|keep|stor(?:e|age)|conserv|stock|durée/iu.test(text)
  )
    return false;
  if (
    item.clauseId === "recipients" &&
    /(?:from third parties|received from|receive (?:your )?data from|auprès de tiers)/iu.test(
      text,
    )
  )
    return false;
  if (
    item.clauseId === "recipients" &&
    /(?:vendeurs?|sellers?)/iu.test(prompt) &&
    !/vendors?|sellers?|merchants?|vendeurs?|commerçants?/iu.test(text)
  )
    return false;
  const source =
    item.documentTitle + " " + item.canonicalUrl + " " + item.section;
  if (
    /wallet|portefeuille|mauvais numéro|wrong number|mobile money|\bmomo\b/iu.test(
      prompt,
    )
  ) {
    if (
      /onboarding|partner portal|portail partenaire|pay-as-you-go/iu.test(
        source + " " + text,
      )
    )
      return false;
    if (
      !/wallet|portefeuille|mobile money|\bmomo\b|transfert|transfer/iu.test(
        text,
      )
    )
      return false;
    if (
      /freeze|frozen|gel[ée]|bloqu|suspend/iu.test(prompt) &&
      !/(?:freez|frozen|gel[ée]|bloqu|suspen)/iu.test(text)
    )
      return false;
    if (
      /wrong number|mauvais numéro/iu.test(prompt) &&
      !/revers|refund|annul|rembours|wrong number|mauvais numéro/iu.test(text)
    )
      return false;
  }
  if (
    asksAboutMetaAI(prompt) &&
    !/private processing|traitement privé/iu.test(prompt) &&
    /private processing|traitement privé/iu.test(source + " " + text)
  )
    return false;
  return true;
}

// Expand only within the already authorised scope. A heading or an empty
// regional result blocked by an exception must never reopen a global search.
function expansion(
  question: LiveQuestion,
  prompt: string,
  focus: ReturnType<typeof researchTopic>,
) {
  if (asksAboutMetaAI(prompt)) return undefined;
  if (focus === "portability")
    return /portabilité|keep (?:your|the) number|porting|conservant (?:son|votre) numéro/iu;
  if (focus === "dispute")
    return /dispute (?:a |the )?charge|transactions? can be disputed|contester un débit/iu;
  if (focus === "cancel")
    return /cancel.{0,50}subscription|résili.{0,50}abonnement|désabonner/iu;
  if (focus === "export")
    return /export.{0,50}(?:data|files|données)|download (?:your|a copy of)/iu;
  if (question === "recipients")
    return /(?:shar|disclos|sell|receiv|provid|transmet|reçoi|partag).{0,90}(?:information|data|données)|(?:data|données|information).{0,60}(?:shared with|disclosed to|partagées avec)/iu;
  if (question === "close-account")
    return /(?:account|compte).{0,50}(?:delet|clos|fermet|suppr)|(?:delet|clos|fermet|suppr).{0,50}(?:account|compte)/iu;
  if (question === "data-collected") {
    if (/localisation|location data/iu.test(prompt))
      return /location (?:information|data)|precise location|localisation/iu;
    if (/how long|combien de temps|retain|conserv|durée/iu.test(prompt))
      return /(?:retain|keep|conserv|stor(?:e|age)).{0,75}(?:information|data|données)|(?:information|data|données).{0,75}(?:retained|kept|conserv|stored)/iu;
    if (/publicit|advertis/iu.test(prompt))
      return /advertis|targeted ads|marketing|publicit/iu;
    if (/comment.{0,35}utilis|how.{0,30}use|que font/iu.test(prompt))
      return /(?:uses?|process|utilis|trait).{0,45}(?:information|personal data|données).{0,60}(?:to |for |pour |afin )|(?:to |pour )(?:process and settle|detect, prevent|provide our services|traiter les paiements|prévenir la fraude)/iu;
  }
  if (question === "custom") {
    if (/wallet|portefeuille|mauvais numéro|wrong number/iu.test(prompt))
      return /wallet|portefeuille|transfert|transfer|mobile money/iu;
    if (/cancel.*subscription|résilier/iu.test(prompt))
      return /(?:cancel|résili).{0,60}(?:subscription|abonnement)|(?:subscription|abonnement).{0,60}(?:cancel|résili)/iu;
    if (/frais|fees?\b/iu.test(prompt)) return /\bfees?\b|frais de|tarif/iu;
  }
  return undefined;
}

export function prepareReading(
  pages: readonly Page[],
  question: LiveQuestion,
  prompt: string,
  area?: string,
) {
  const base: Selection = area
    ? regionalExcerpts(pages, question, prompt, area)
    : {
        passages: readingExcerpts(
          pages.filter((p) => !p.region || p.region === "Global"),
          question,
          prompt,
        ),
        general: false,
      };
  const empty = { passages: [], general: base.general };
  if (
    (area && !base.general && !base.passages.length) ||
    (!area && requestedScope(prompt).profiles.length) ||
    (question === "refund" && conflictingRefunds(base.passages))
  )
    return empty;
  const localOnly =
    !!area && pages.length > 0 && pages.every((p) => p.region === area);
  const selected = new Map<string, Evidence>();
  function add(e: Evidence) {
    if (
      !selected.has(e.excerpt) &&
      applicable(prompt, e) &&
      pages.some(
        (page) =>
          page.canonicalUrl === e.canonicalUrl && evidenceMatches(page, e),
      )
    )
      selected.set(e.excerpt, e);
  }
  base.passages.forEach(add);
  const focus = researchTopic(question, prompt);
  const pattern = expansion(question, prompt, focus);
  if (pattern || question === "refund" || focus === "inactiveSim")
    for (const page of pages) {
      const region = page.region;
      if (!region || region === "Global") {
        if (area && !base.general) continue;
      } else if (
        !area ||
        (base.general && !localOnly) ||
        !appliesToCountry(region, area)
      )
        continue;
      const masked = scopeSections(page.normalizedText).general;
      // Keep the heading, conditions and list together. Never cross a masked section.
      if (focus === "inactiveSim" || question === "refund") {
        const anchor =
          focus === "inactiveSim"
            ? /(?:sim.{0,65}(?:not used|inactive)|inactive sim|inactivité.{0,45}sim)/iu
            : /(?:refund|rembours).{0,50}:$/iu;
        for (const line of masked.matchAll(/[^\n]+/gu)) {
          if (!anchor.test(line[0])) continue;
          const start = line.index;
          let length = line[0].length;
          for (const next of masked
            .slice(start + length, start + 701)
            .matchAll(/\n+([^\n]+)/gu)) {
            const body = next[1]?.trim();
            if (!body || !/^([-•*]|\d+[.)]|if a sim|si la carte)/iu.test(body))
              break;
            length += next[0].length;
          }
          const text = masked.slice(start, start + length);
          if (
            length > line[0].length &&
            length < 700 &&
            page.normalizedText.slice(start, start + length) === text
          )
            add(cite(page, question, { text, start }, 0));
        }
      }
      if (!pattern) continue;
      let count = 0;
      // Preserve UTF-16 offsets when a renderer wrapped a sentence mid-line.
      for (const part of sentences(
        masked.replace(/(?<=[\p{L},])\n(?=\p{Ll})/gu, " "),
      )) {
        const line = {
          start: part.start,
          text: masked.slice(part.start, part.start + part.text.length),
        };
        if (
          line.text.length < 24 ||
          line.text.length > 700 ||
          /[?:]$/u.test(line.text) ||
          !pattern.test(part.text)
        )
          continue;
        if (
          page.normalizedText.slice(
            line.start,
            line.start + line.text.length,
          ) !== line.text
        )
          continue;
        add(cite(page, question, line, 0));
        if (++count >= 50) break;
      }
    }
  // A wrapped line and its complete clause can have the same origin.
  // Give the model only the longer, contiguous quotation in that case.
  const complete = new Map<string, Evidence>();
  for (const entry of selected.values()) {
    const key = JSON.stringify([
      entry.canonicalUrl,
      entry.versionId,
      entry.start,
    ]);
    const previous = complete.get(key);
    if (!previous || entry.end > previous.end) complete.set(key, entry);
  }
  return {
    passages: [...complete.values()].slice(0, 256),
    general: base.general && !localOnly,
  };
}

export async function rankSelection(
  selection: Selection,
  query: string,
  rank: ReadingRanker,
): Promise<Selection> {
  const { passages, general } = selection;
  if (!passages.length) return selection;
  const indices = await rank(
    query,
    passages.map((p) => p.excerpt),
  );
  return {
    general,
    passages: [...new Set(indices)]
      .slice(0, 5)
      .flatMap((i) => passages[i] ?? []),
  };
}
