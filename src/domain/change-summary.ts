import type { DeterministicDiffResult } from "./diff";
import { MODEL_TRAINING } from "./reading-questions";
import type { Locale } from "@/i18n/messages";
const subjects = [
  [MODEL_TRAINING, "l’entraînement de l’IA", "AI training"],
  [/\b(?:refund|rembours)/iu, "les remboursements", "refunds"],
  [/\b(?:renew|renouvel|reconduction)/iu, "le renouvellement", "renewal"],
  [
    /\b(?:price[ds]?|billed|pricing|prix|tarifs?|frais|fees?|billing|facturation|paiements?|payments?)\b/iu,
    "les tarifs",
    "pricing",
  ],
  [
    /\b(?:data retention|conservation des données|retention period|durée de conservation)/iu,
    "la conservation des données",
    "data retention",
  ],
  [
    /\b(?:personal data|personal information|données personnelles)/iu,
    "les données personnelles",
    "personal data",
  ],
  [/\b(?:messages?|chats?)\b/iu, "les messages", "messages"],
  [/\b(?:credits?|crédits?)\b/iu, "les crédits", "credits"],
  [
    /\b(?:résili|terminat|cancel|annulation)/iu,
    "la résiliation",
    "cancellation",
  ],
  [/\b(?:liabilit|responsabilit|indemn)/iu, "la responsabilité", "liability"],
  [
    /\b(?:arbitrage|arbitration|jurisdiction|juridiction)/iu,
    "le règlement des litiges",
    "dispute resolution",
  ],
  [/\b(?:privacy|confidentialit)/iu, "la confidentialité", "privacy"],
] as const;
function topic(text: string, fr: boolean) {
  return subjects.find(([pattern]) => pattern.test(text))?.[fr ? 1 : 2];
}
// Compare one explicit value only when all surrounding wording matches
// uniquely in this edit block. Never pair unrelated amounts by line number.
const value =
  /[$€£¥]\s?\d+(?:[.,]\d+)*(?!\d|[.,]\d)|(?<![\d.,])\d+(?:[.,]\d+)*\s?(?:[$€£¥%]|(?:USD|EUR|GBP|FCFA|days?|jours?|months?|mois|years?|ans?|hours?|heures?)\b)/giu;
function measure(text: string) {
  if (text.length > 450 || text.startsWith("…") || text.endsWith("…")) return;
  const matches = [...text.matchAll(value)];
  const hit = matches[0];
  if (matches.length !== 1 || !hit || hit[0].length > 26) return;
  const amount = hit[0];
  const before = text.slice(0, hit.index),
    after = text.slice(hit.index + amount.length);
  if (
    !/\p{L}{3}/u.test(before + " " + after) ||
    /[+−–—(\d-]\s*$/u.test(before) ||
    /^[\d]|^[\s.,’]+\d/u.test(after)
  )
    return;

  if (/\d[.,’]$/u.test(before)) return;
  const key =
    text.slice(0, hit.index) +
    amount.replace(/[\d.,]+/u, "#") +
    text.slice(hit.index + amount.length);
  return { key, amount };
}
export function changeSummary(diff: DeterministicDiffResult, locale: Locale) {
  const fr = locale === "fr";
  if (!diff.hasChanges)
    return fr
      ? "Aucun changement de texte observé."
      : "No text changes observed.";
  const topics = new Set<string>(),
    facts = new Set<string>();
  const block = new Map<
    string,
    { old: string[]; next: string[]; label: string }
  >();
  function flush() {
    for (const { old, next, label } of block.values()) {
      if (old.length !== 1 || next.length !== 1 || old[0] === next[0]) continue;
      const title = label.charAt(0).toUpperCase() + label.slice(1);
      facts.add(
        fr
          ? `Pour ${label}, le texte indique ${next[0]} au lieu de ${old[0]}.`
          : `${title} now mentions ${next[0]} instead of ${old[0]}.`,
      );
      topics.delete(label);
    }
    block.clear();
  }
  for (const line of diff.lines) {
    if (line.kind === "context") {
      flush();
      continue;
    }
    const text = line.text.trim();
    if (!text) continue;
    const label = topic(text, fr);
    if (label) topics.add(label);
    const m = measure(text);
    if (!m || !label) continue;
    const entry = block.get(m.key) ?? {
      old: [],
      next: [],
      label,
    };
    entry[line.kind === "added" ? "next" : "old"].push(m.amount);
    block.set(m.key, entry);
  }
  flush();
  const result = [...facts].slice(0, 2);
  if (topics.size && result.length < 2) {
    const list = new Intl.ListFormat(locale).format([...topics].slice(0, 3));
    result.push(
      (fr
        ? !diff.removedCount
          ? "Ajout d’un passage sur "
          : !diff.addedCount
            ? "Retrait d’un passage sur "
            : "Les modifications concernent "
        : !diff.removedCount
          ? "New wording about "
          : !diff.addedCount
            ? "Wording removed about "
            : "Updated wording about ") +
        list +
        ".",
    );
  }
  if (result.length) return result.join(" ");
  return fr
    ? (!diff.removedCount
        ? "Du texte a été ajouté."
        : !diff.addedCount
          ? "Du texte a été retiré."
          : "Le texte a été remanié.") +
        " Les passages ne permettent pas de préciser ce que cela change pour vous."
    : (!diff.removedCount
        ? "Text was added."
        : !diff.addedCount
          ? "Text was removed."
          : "The wording changed.") + " The effect on you is unclear.";
}
export function changeSummaries(diff: DeterministicDiffResult) {
  return { fr: changeSummary(diff, "fr"), en: changeSummary(diff, "en") };
}
