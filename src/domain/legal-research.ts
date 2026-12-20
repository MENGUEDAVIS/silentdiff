import { localizedHelpArticle } from "./reading-research";
import {
  cutoff,
  linkConditions,
  unsafeClause,
  type LinkedCondition,
} from "./legal-conditions";
import { applicableSource, mentions, sourceScope } from "./legal-sources";
import {
  appliesToCountry,
  requestedScope,
  scopeSections,
} from "./reading-scope";
import { cite } from "./supplied-reading";
import type { Evidence } from "./before-you-agree";
import type { LiveQuestion } from "./reading-questions";
import type { CaptureQuality } from "./capture-quality";
import type { SuppliedPage } from "./supplied-reading";
import { discussesResale, legalIntent, type LegalIntent } from "./legal-topics";

const exit =
  /after (?:you )?(?:leav|clos|delet|terminat|cancel|expir)|after (?:account |contract |subscription )?(?:termination|closure|deletion|cancellation|expiry)|following (?:account |contract )?(?:termination|closure|deletion)|once .{0,32}(?:closed|terminated|deleted|ends|expires)|before .{0,40}(?:clos|terminat|delet)|après .{0,34}(?:départ|fermeture|résiliation|clôture|suppression|quitt|fin du)|avant .{0,24}(?:ferm|résili|supprim|quitt)|(?:à compter|dès|lors de) .{0,22}(?:résiliation|fermeture)/iu;
const exportData =
  /(?:export|download|retriev|récupér|télécharg|obtenir une copie|(?:request|with) a copy).{0,80}(?:données|data|files|fichiers|dossiers|reports?|content|contenu|information)|(?:data|données|files|fichiers|dossiers|reports?).{0,48}(?:export|download|récupér|télécharg)/iu;
const challenge =
  /dispute the decision|appeal|request (?:a )?review|contest|recours|réexamen|faire appel|demander (?:un |une )?examen/iu;
const enforcement =
  /suspen|disabled|banned|bans?\b|désactiv|bloqu|interdi|restrict/iu;
const customers =
  /(?:customer|client|end.user|crm|business).{0,30}(?:content|data|information|records)|(?:données|informations|fichiers|contenus?|conversations?).{0,52}(?:client|customer)/iu;
const training = /\btrain(?:ing|ed|s)?\b|entra[iî]n|fine.tun/iu;
const model = /\b(?:AI|IA|LLM)\b|models?|modèles?|intelligence artificielle/iu;
// A right belongs to a specific party and object. Check them in the same
// sentence as the remedy, even when a paragraph mentions multiple parties.
const parties = [
  /\b(?:hosts?|hôtes?|hébergeurs?)\b/iu,
  /\b(?:guests?|travell?ers?|voyageurs?)\b/iu,
  /\b(?:sellers?|vendeurs?|merchants?|marchands?)\b/iu,
  /\b(?:buyers?|acheteurs?)\b/iu,
];
const listing = /\b(?:listings?|annonces?)\b/iu;
const account = /\b(?:accounts?|comptes?)\b/iu;
const objects = [
  listing,
  account,
  /\b(?:payouts?|payments?|versements?|paiements?)\b/iu,
  /\b(?:refunds?|remboursements?)\b/iu,
];
function sameAppealScope(text: string, prompt: string) {
  return [parties, objects].every(
    (group) =>
      !group.some((re) => re.test(prompt)) ||
      (group === objects &&
        account.test(prompt) &&
        !group.some((re) => re.test(text)) &&
        parties.some((re) => re.test(prompt) && re.test(text))) ||
      group.every((re) => re.test(prompt) === re.test(text)),
  );
}
export function matchesLegalEvidence(
  intent: LegalIntent,
  text: string,
  prompt = "",
): boolean {
  if (
    intent === "reversal" &&
    /(?:numéro (?:de téléphone )?incorrect|wrong (?:number|recipient))[^.!?]+[.]\s+[^.!?]*(?:retourner le transfert|return the transfer)/iu.test(
      text,
    ) &&
    !/vous avez reçu|you received/iu.test(text)
  )
    return true;
  if (
    intent === "customerTraining" &&
    /training corpus|corpus d.entraînement/iu.test(text) &&
    model.test(prompt) &&
    text
      .split(/[.!?]\s+/u)
      .some(
        (part) =>
          customers.test(part) &&
          /used in the training of|utilisé\p{L}* pour entraîner/iu.test(part),
      )
  )
    return true;
  const parts = text.split(/[.!?]\s+/u);
  if (
    intent === "appeal" &&
    parts.length > 1 &&
    sameAppealScope(text, prompt)
  ) {
    // The immediately preceding sentence may define the suspended object.
    // Do not carry a customer role across sentences.
    if (
      account.test(prompt) &&
      !parties.some((re) => re.test(text) || re.test(prompt)) &&
      !listing.test(text) &&
      parts.some((part, i) => {
        const previous = parts[i - 1] ?? "";
        return (
          account.test(previous) &&
          enforcement.test(previous) &&
          enforcement.test(part) &&
          challenge.test(part) &&
          !/[?]$/u.test(part)
        );
      })
    )
      return true;
  }
  if (parts.length > 1)
    return parts.some((part) => matchesLegalEvidence(intent, part, prompt));
  if (!text || /[?:]$/u.test(text.trim())) return false;
  switch (intent) {
    case "reversal":
      return (
        !/vous recevez|vous avez reçu|you receive|you have received/iu.test(
          text,
        ) &&
        /annul|revers|cancel|retourner le transfert/iu.test(text) &&
        /par erreur|numéro (?:de téléphone )?incorrect|mauvais (?:numéro|destinataire)|wrong (?:number|recipient)|mistaken transfer/iu.test(
          text,
        )
      );
    case "exitExport":
      if (
        /\bdelet(?:ed|e|ing)\b|supprimé/iu.test(text) &&
        /(?:cannot|can.t|impossible|ne peuvent pas).{0,28}(?:recover|restore|récupér|restaur)/iu.test(
          text,
        ) &&
        /accounts?|comptes?/iu.test(text) &&
        /responses|réponses|files|data|données|fichiers|content|contenus?/iu.test(
          text,
        ) &&
        /(?:delet|supprim|suppression)/iu.test(prompt) &&
        !/subscription|abonnement|résili/iu.test(prompt)
      ) {
        const dataTypes = [
          /responses|réponses/iu,
          /files|fichiers/iu,
          /content|contenus?/iu,
          /data|données/iu,
        ];
        return (
          dataTypes.some((re) => re.test(prompt)) &&
          dataTypes.every((re) => !re.test(prompt) || re.test(text))
        );
      }
      return (
        exportData.test(text) &&
        exit.test(text) &&
        (!/résili|abonnement|subscription|cancel|expir/iu.test(prompt) ||
          /résili|abonnement|subscription|cancel|expir|fin du contrat|termination/iu.test(
            text,
          ))
      );
    case "appeal":
      return (
        enforcement.test(text) &&
        challenge.test(text) &&
        sameAppealScope(text, prompt)
      );
    case "resale":
      // A permission to share one format is not a permission to sell it.
      if (/editable|modifiabl/iu.test(prompt))
        return text
          .split(/\s+(?:and|or|et|ou|but|mais)\s+|[,;]/iu)
          .some(
            (part) =>
              /editable|modifiabl/iu.test(part) && discussesResale(part),
          );
      return (
        discussesResale(text) &&
        !/resell.{0,30}(?:account|subscription)|revendre.{0,30}(?:compte|abonnement)/iu.test(
          text,
        )
      );
    case "customerTraining":
      return (
        customers.test(text) &&
        training.test(text) &&
        model.test(text) &&
        !/train.{0,24}(?:staff|employees|personnel|agents|users|customers|teams|workers)|entraîner.{0,24}(?:équipes|employés)/iu.test(
          text,
        )
      );
  }
}
// Join only contiguous source spans. Never supply missing terms from a prompt.
function procedure(text: string, intent: LegalIntent, prompt: string) {
  const first = text.split("\n", 1)[0] ?? "";
  if (
    intent === "resale" &&
    /^(?:paid files?|fichiers? payants?)$/iu.test(first) &&
    /paid|purchased|bought|acheté|payant/iu.test(prompt) &&
    /file|fichier/iu.test(prompt) &&
    !/modifi|d[ée]riv|création|template|modèle|adapt|transform|gratuit|free|output|created|made with|réalisé|personnalis|customi[sz]/iu.test(
      prompt,
    )
  ) {
    const end =
      /\n[^\n]*(?:may not|cannot|ne peuvent pas) (?:resell|revendre)[^\n]*[.](?=\n|$)/iu.exec(
        text,
      );
    if (
      end &&
      /(?:resell|revendre)(?: or redistribute| ou redistribuer)? (?:the |a |your |le |ce |un |les |ces |des )?(?:paid )?(?:files?|fichiers?)\b/iu.test(
        end[0],
      ) &&
      !/subscription|abonnement|compte|account/iu.test(end[0])
    ) {
      const block = text.slice(0, end.index + end[0].length);
      if (
        !/\n(?:free|gratuit|plugins?|widgets?|templates?|modèles?)\b/iu.test(
          block,
        ) &&
        /licen[cs]|droits/iu.test(block)
      )
        return block;
    }
  }
  if (intent === "reversal") {
    // A list item can name the cause while the lead-in states the consequence.
    if (
      /incorrect instructions|wrong instructions|mauvaises instructions|instructions (?:erronées|incorrectes)/iu.test(
        prompt,
      ) &&
      /(?:won.t|cannot|can.t|may not|ne pouvez pas|ne pourrez pas).{0,55}(?:claim back|refund|rembours|récupér)/iu.test(
        first,
      )
    ) {
      const item =
        /^\s*[-*•] (?:if you|si vous)[^\n]*(?:incorrect instructions|wrong instructions|mauvaises instructions|instructions (?:erronées|incorrectes))[^\n]*[.!](?=\n|$)/iu.exec(
          text.slice(first.length),
        );
      if (item && first.length + item[0].length <= 700) return first + item[0];
    }
    if (cutoff.test(first)) return first;
    if (
      /wrong (?:number|recipient)|mauvais (?:numéro|destinataire)/iu.test(
        first,
      ) &&
      first.endsWith("?") &&
      !/received|reçu/iu.test(first)
    ) {
      const answer = /^\s*([^\n]+)/u.exec(text.slice(first.length));
      if (answer && /revers|annul/iu.test(answer[0])) return first + answer[0];
    }
    if (
      /^[-*] /u.test(first) &&
      /sender|expéditeur/iu.test(first) &&
      /recipient|destinataire/iu.test(first) &&
      /revers|annul/iu.test(first) &&
      /transfer|transaction|transfert/iu.test(first)
    ) {
      // End at the end of the eligibility list, before any subsequent step.
      const list =
        /^[\s\S]{1,630}?\n[-*] [^\n]*(?:attempts|tentatives)[^\n]*(?=\n(?![-*] )|$)/iu.exec(
          text,
        )?.[0];
      if (list && list.length <= 700) return list.trimEnd();
    }
  }
  if (intent === "appeal" && enforcement.test(first)) {
    const next =
      /^\s*(?:To learn how|For details|Pour savoir|Pour contester)[^\n]*/iu.exec(
        text.slice(first.length),
      );
    if (
      next &&
      challenge.test(next[0]) &&
      sameAppealScope(first + next[0], prompt)
    )
      return first + next[0];
  }
}
export type ResearchGroup = {
  area?: string;
  general: boolean;
  withheld?: "exception" | "length" | "ambiguous";
  related?: Evidence[];
  passages: Evidence[];
  conditions: LinkedCondition[];
};
export function legalPassages(
  pages: readonly (SuppliedPage & {
    region?: string;
    quality: CaptureQuality;
  })[],
  question: LiveQuestion,
  prompt: string,
  area?: string,
): ResearchGroup {
  const intent = legalIntent(prompt),
    scope = requestedScope(prompt);
  const local: Evidence[] = [],
    global: Evidence[] = [];
  let blocked: ResearchGroup["withheld"];
  if (intent)
    for (const page of pages) {
      if (page.quality !== "complete_capture") continue;
      const source = sourceScope(page.canonicalUrl);
      if (source && !applicableSource(source, prompt)) continue;
      const region = source?.region ?? page.region;
      const regional = region && region !== "Global";
      if (
        regional &&
        (area ? !appliesToCountry(region ?? "", area) : !source?.region)
      )
        continue;
      const { sections } = scopeSections(page.normalizedText);
      function consider(
        text: string,
        start: number,
        heading: string,
        specific: boolean,
        procedure = false,
      ) {
        if (
          !intent ||
          text.length > 700 ||
          text.length < 16 ||
          !(procedure || matchesLegalEvidence(intent, text, prompt)) ||
          (intent === "resale" &&
            /scenario [0-9]|under certain conditions[.]?$/iu.test(text)) ||
          unsafeClause(text)
        )
          return;
        if (
          /(?:except |unless |hors |sauf |outside |excluding |not applicable|à l.exception)/imu.test(
            heading + "\n" + text,
          )
        ) {
          blocked ??= "exception";
        }
        const target = specific ? local : global;
        if (target.length >= 24) return;
        target.push({
          ...cite(page, question, { text, start }, 0),
          section: heading,
        });
      }
      const byStart = new Map(
        sections.map((section) => [section.start, section]),
      );
      for (const line of page.normalizedText.matchAll(/[^\n]+/gu)) {
        const body = line[0].trim();
        const start = line.index + line[0].indexOf(body);
        const section = byStart.get(start);
        // A stand-alone Markdown link is a reference to another document.
        if (
          body.startsWith("[") &&
          !body.replace(/\[[^\]]+\]\(https?:\/\/[^\s)]+\)/gu, "").trim()
        )
          continue;
        if (body.length > 700) {
          if (matchesLegalEvidence(intent, body, prompt)) blocked = "length";
          continue;
        }
        if (/^To learn (?:about|more)|^Pour en savoir plus/iu.test(body))
          continue;
        const block = procedure(
          page.normalizedText.slice(start, start + 720),
          intent,
          prompt,
        );
        if (intent === "resale" && !block) {
          if (
            /\b(?:wants to|souhaite|veut|scenarios?|scénarios?)\b/iu.test(body)
          )
            continue;
          const formats = [
            /templates?|modèles?/iu,
            /clipart/iu,
            /t-shirts?|print.on.demand|impression/iu,
            /logos?/iu,
            /(?:one|multiple|un seul|plusieurs) clients?/iu,
          ];
          if (
            formats.some((format) => format.test(body) && !format.test(prompt))
          )
            continue;
          if (
            !/(?:\b(?:can|must|may|allows?|allowed|permits?|permitted|prohibited|needs? to|cannot|only|requires?)\b|pouvez|devez|autoris|interdit|permis|uniquement)/iu.test(
              body,
            )
          )
            continue;
        }
        let text = block ?? body;
        if (!/[.!]$/u.test(text) || mentions(text, source?.skipPassages))
          continue;
        if (
          intent === "reversal" &&
          matchesLegalEvidence(intent, text, prompt)
        ) {
          const tail = page.normalizedText.slice(
            start + text.length,
            start + text.length + 710,
          );
          const eligibility =
            /^\s*(?:Qui est éligible|Who (?:is eligible|qualifies))\s*\?\s*[^\n]+/iu.exec(
              tail,
            );
          if (eligibility) text += eligibility[0];
        }
        const details = requestedScope(text);
        const areas = [...(section?.scope.areas ?? []), ...details.areas];
        if (areas.some((a) => !area || !appliesToCountry(a, area))) continue;
        const profiles = new Set(
          [...(section?.scope.profiles ?? []), ...details.profiles].filter(
            (p) => p !== "ai",
          ),
        );
        if (source?.business) profiles.add("business");
        if (
          [...profiles].some(
            (p) =>
              !scope.profiles.includes(p) &&
              !(
                p === "business" &&
                (source?.business ||
                  (intent === "customerTraining" &&
                    /clients?|customer/iu.test(prompt) &&
                    !scope.profiles.length &&
                    !section?.heading &&
                    /(?:votre|your) (?:entreprise|business)/iu.test(text)))
              ),
          ) ||
          scope.profiles.some((p) => !profiles.has(p))
        )
          continue;
        consider(
          text,
          start,
          section?.heading || source?.product || "",
          !!regional || !!areas.length,
          !!block,
        );
      }
    }
  const selected = local.length ? local : global;
  const linked = linkConditions(pages, selected, question, intent);
  const withheld =
    blocked ??
    (selected.length && !linked.passages.length ? "ambiguous" : undefined);
  return {
    area,
    general:
      !local.length &&
      (!!area || global.some((p) => localizedHelpArticle(p.canonicalUrl))),
    ...(withheld
      ? {
          withheld,
          passages: [],
          conditions: [],
          related:
            withheld === "exception" &&
            !local.length &&
            !linked.conditions.length &&
            linked.passages.length <= 8
              ? linked.passages
              : undefined,
        }
      : linked),
  };
}
