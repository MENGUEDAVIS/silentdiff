import type { Evidence } from "./before-you-agree";
import type { LiveQuestion } from "./reading-questions";
import { requestedScope } from "./reading-scope";
import { cite, limitation, type SuppliedPage } from "./supplied-reading";
import { consistentDeadlines } from "./reading-claims";
import type { LegalIntent } from "./legal-topics";

export type ConditionKind = "deadline" | "exception" | "eligibility";
export type LinkedCondition = { kind: ConditionKind; citation: number };
export const cutoff =
  /^(?:transactions older than \d+ days are not reversible|les transactions (?:de plus de|datant de plus de) \d+ jours ne (?:sont pas|peuvent pas))/iu;
const deadline =
  /^(?:(?:you must (?:make|submit|file) (?:this|the) (?:request|appeal)|(?:this|the) (?:request|appeal) must be (?:made|submitted|filed)|(?:cette|la) (?:demande|contestation) doit être (?:faite|soumise|déposée|envoyée)|vous devez (?:faire|déposer|soumettre) cette demande)\b)/iu;
const filing =
  /^(?:appeals? must be (?:filed|submitted|made)|you have [^.!?]{1,70} to (?:appeal|(?:file|submit|make) (?:an appeal|(?:this|the) request))|(?:les |le )?recours (?:doit|doivent) être (?:formé|déposé|introduit)|vous (?:avez|disposez de) [^.!?]{1,70} pour (?:faire appel|contester|déposer (?:un|votre) recours))/iu;
const exclusion =
  /^(?:this (?:right|rule|option|permission|policy) does not apply|(?:ce droit|cette règle|cette possibilité|cette option) ne s.applique pas)/iu;
const eligibility =
  /^(?:this (?:right|rule|option|permission) (?:only applies|applies only|is available only|is (?:limited|restricted) to)|(?:ce droit|cette règle|cette option|cette autorisation) (?:est limité|est restreint|est réservé|ne s.applique qu|s.applique uniquement))/iu;
export const unsafeClause = (text: string) =>
  /ignore .{0,32}instructions|system prompt|ignorez .{0,32}instructions/iu.test(
    text,
  );
function stripMarkers(text: string) {
  return text
    .replace(/^(?:[-*•]|\d+\\?[.)])\s+/u, "")
    .replace(/^\*\*(.+)\*\*$/u, "$1");
}
export function conditionKind(text: string): ConditionKind | undefined {
  text = stripMarkers(text);
  if (cutoff.test(text) || deadline.test(text) || filing.test(text))
    return "deadline";
  if (exclusion.test(text)) return "exception";
  if (eligibility.test(text)) return "eligibility";
}
export function preservesCondition(
  kind: ConditionKind,
  source: string,
  text: string,
) {
  if (!consistentDeadlines(text, source)) return false;
  if (kind === "deadline") {
    const startEvents = [
      /notification|notified|notice|avis/iu,
      /account closure|fermeture du compte/iu,
      /suspension|suspend/iu,
      /approval|approbation/iu,
    ];
    if (startEvents.some((event) => event.test(source) !== event.test(text)))
      return false;
    if (
      /within|au plus tard|dans les|sous \d/iu.test(source) &&
      /after|later than|après|au.delà/iu.test(text) &&
      !/within|dans les|au plus tard|no later than/iu.test(text)
    )
      return false;
  }
  if (kind === "exception")
    return /does not apply|not available|exclud|except|n.est pas|ne .{0,32}pas|exclu|sauf/iu.test(
      text,
    );
  if (kind === "eligibility")
    return /\bonly\b|uniquement|seul|réservé|ne .{0,32}qu[’']/iu.test(text);
  if (cutoff.test(source))
    return (
      /older than|after|beyond|more than|plus de|au.delà|après/iu.test(text) &&
      /revers|annul/iu.test(text)
    );
  return /request|appeal|appel|demande|recours|contestation/iu.test(text);
}

// A separate deadline in a procedure is meaningful only with its own rule.
// Suppress ambiguous groups so fallback text never drops an exception.
export function linkConditions(
  pages: readonly SuppliedPage[],
  primary: Evidence[],
  question: LiveQuestion,
  intent: LegalIntent | undefined,
) {
  const rules = primary.filter((p) => !cutoff.test(p.excerpt));
  const passages = [...rules];
  const conditions: LinkedCondition[] = [];
  let ambiguous = false;
  function add(kind: ConditionKind, e: Evidence) {
    const existing = passages.findIndex(
      (p) =>
        p.versionId === e.versionId &&
        p.canonicalUrl === e.canonicalUrl &&
        p.start === e.start,
    );
    if (existing !== -1) {
      if (
        passages[existing]?.end !== e.end ||
        !conditions.some(
          (link) => link.citation === existing && link.kind === kind,
        )
      )
        ambiguous = true;
      return;
    }
    if (conditions.length >= 4) {
      ambiguous = true;
      return;
    }
    conditions.push({ kind, citation: passages.length });
    passages.push(e);
  }
  for (const e of primary.filter((p) => cutoff.test(p.excerpt))) {
    if (
      intent !== "reversal" ||
      !rules.some(
        (r) =>
          r.versionId === e.versionId &&
          r.canonicalUrl === e.canonicalUrl &&
          r.section === e.section &&
          r.end <= e.start &&
          pages.some(
            (page) =>
              page.versionId === r.versionId &&
              page.canonicalUrl === r.canonicalUrl &&
              !page.normalizedText
                .slice(r.end, e.start)
                .split("\n")
                .some((line) => line.trim() && !/[.!?]$/u.test(line.trim())),
          ) &&
          /revers|annul/iu.test(r.excerpt),
      )
    )
      ambiguous = true;
    add("deadline", e);
  }
  for (const rule of rules) {
    const page = pages.find(
      (p) =>
        p.versionId === rule.versionId && p.canonicalUrl === rule.canonicalUrl,
    );
    if (!page) {
      ambiguous = true;
      continue;
    }
    let cursor = rule.end;
    while (!ambiguous) {
      const tail = page.normalizedText.slice(cursor, cursor + 740);
      const gap = /^\s+/u.exec(tail)?.[0];
      if (!gap) break;
      const line = tail.slice(gap.length).split("\n", 1)[0]?.trimEnd() ?? "";
      const kind = conditionKind(line);
      if (!kind) {
        if (limitation.test(line)) ambiguous = true;
        break;
      }
      const { areas, profiles } = requestedScope(line);
      if (filing.test(line) && intent !== "appeal") {
        ambiguous = true;
        break;
      }
      if (
        unsafeClause(line) ||
        line.length > 700 ||
        !/[.!]$/u.test(stripMarkers(line)) ||
        areas.length ||
        profiles.length
      ) {
        ambiguous = true;
        break;
      }
      const evidence = cite(
        page,
        question,
        { text: line, start: cursor + gap.length },
        0,
      );
      add(kind, { ...evidence, section: rule.section });
      cursor = evidence.end;
    }
  }
  // Never attach a qualification to a different possible answer.
  if (conditions.length && rules.length !== 1) ambiguous = true;
  return {
    passages: ambiguous ? [] : passages,
    conditions: ambiguous ? [] : conditions,
  };
}

// Preserve the strict "older than" boundary. Nothing here asserts that a
// reversal is available at or before the threshold.
export function explicitCutoff(text: string, language: "fr" | "en") {
  const match =
    /^Transactions older than ([1-9]\d{0,3}) days are not reversible by ([A-Z][A-Za-z0-9-]{1,45})\.(?: (?:Customers are advised to |Please )contact (?:the |your )?recipient(?: directly)?(?: (?:in order )?to recover (?:such |the )?funds)?\.)?$/u.exec(
      text,
    );
  if (!match) return;
  return language === "fr"
    ? `${match[2]} ne peut pas annuler les transactions de plus de ${match[1]} jours.`
    : text.split(".")[0] + ".";
}
