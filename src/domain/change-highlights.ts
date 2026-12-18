import { z } from "zod";
import type { DeterministicDiffResult, DiffLine } from "@/domain/diff";

export const AlertReviewSchema = z.object({
  potentialImpact: z.enum(["low", "medium", "high", "unknown"]),
  recommendedReview: z.string().trim().min(1).max(400),
});
export type AlertReview = z.infer<typeof AlertReviewSchema>;

// Favor concrete obligations, amounts and deadlines when space is limited.
// These weights only order extracts. They never assign a severity to a change.
const signals = [
  [
    6,
    /\b(?:liabilit|liable|responsabilit|arbitrat|arbitrage|indemn|résili|terminat|jurisdiction|juridiction)/iu,
  ],
  [
    5,
    /[$€£¥]\s*\d|\d\s*(?:%|[$€£¥]|USD|EUR|GBP|FCFA)|\b\d+\s*(?:days?|months?|years?|jours?|mois|ans?)\b/iu,
  ],
  [5, /\b(?:refund|rembourse|cancel[ls]|annulation)/iu],
  [
    4,
    /\b(?:pric(?:e|ing)|fees?\b|tarif|prix|renew|renouvel|payments?\b|paiement)/iu,
  ],
  [
    2,
    /\b(?:retention|rétention|conserv|stored|retain|erase|delet|effac|supprim)/iu,
  ],
  [
    2,
    /\b(?:consent|sharing|share|partag|transfer|transm|third[ -]part|tiers|privacy|personal data|données|licen[cs]e|biom[ée]tri)/iu,
  ],
] as const;

function excerpt(text: string, focus: number, max: number) {
  if (text.length <= max) return text;
  let start = Math.min(
    Math.max(0, focus - Math.floor(max / 3)),
    text.length - max,
  );
  let end = start + max;
  const nextSpace = text.indexOf(" ", start);
  const previousSpace = text.lastIndexOf(" ", end);
  if (
    start &&
    text[start - 1] !== " " &&
    nextSpace >= start &&
    nextSpace < Math.min(start + 24, focus)
  )
    start = nextSpace + 1;
  if (end < text.length && previousSpace > Math.max(end - 24, focus))
    end = previousSpace;
  if (start && /[\uDC00-\uDFFF]/.test(text.charAt(start))) start--;
  if (/[\uD800-\uDBFF]/.test(text.charAt(end - 1))) end--;
  return (
    (start ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "")
  );
}

// For rewritten paragraphs with a shared opening, show the actual edit.
// The source lines keep their own numbers and are never presented as pairs.
function editOffset(text: string, neighbor: DiffLine | undefined) {
  if (!neighbor || neighbor.kind === "context") return;
  const other = neighbor.text.trim();
  let i = 0;
  while (i < text.length && text[i] === other[i]) i++;
  if (i >= 24 || text.slice(-24) === other.slice(-24)) return i;
}

export function selectChangeExcerpts(
  diff: DeterministicDiffResult,
  limit: number,
  width: number,
) {
  const ranked = diff.lines
    .flatMap((line, index) => {
      if (line.kind === "context") return [];
      const text = line.text.trim();
      if (!text) return [];
      const neighbor =
        diff.lines[line.kind === "added" ? index - 1 : index + 1];
      const offset =
        neighbor?.kind === line.kind ? undefined : editOffset(text, neighbor);
      let score = 0,
        focus = 0;
      for (const [weight, signal] of signals) {
        const match = signal.exec(text);
        if (match) {
          if (!score) focus = match.index;
          score += weight;
        }
      }
      return [
        {
          index,
          kind: line.kind,
          number: line.oldLineNumber ?? line.newLineNumber,
          text: excerpt(text, offset ?? focus, width),
          score,
        },
      ];
    })
    .sort((a, b) => b.score - a.score);

  // Reserve space for both sides, even when a rewrite starts with many removals.
  const selected = new Map<string, (typeof ranked)[number]>();
  const best = ranked[0];
  const opposite = ranked.find(
    (row) => row.kind !== best?.kind && row.text !== best?.text,
  );
  for (const row of [best, opposite, ...ranked]) {
    if (selected.size >= limit) break;
    if (row && !selected.has(row.text)) selected.set(row.text, row);
  }
  return [...selected.values()].sort((a, b) => a.index - b.index);
}
