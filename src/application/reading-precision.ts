import { z } from "zod";
import { requestedScope } from "@/domain/reading-scope";
import type { StoredReadingPage } from "./supplied-reading";

export const precisionAction = z.strictObject({
  action: z.literal("clarify"),
  field: z.enum(["device", "account", "plan", "country"]),
  evidence: z.tuple([z.string().min(12).max(480), z.string().min(12).max(480)]),
});
export type PrecisionField = z.infer<typeof precisionAction>["field"];
export interface ReadingPrecision {
  readonly researchRoot?: string;
  readonly searchBudget?: { used: number };
  field: PrecisionField;
  sources: readonly string[];
}
const branches = {
  device: [/\bandroid\b/iu, /\b(?:iphone|ios|ipad)\b/iu],
  account: [
    /\b(?:(?:business|commercial) (?:accounts?|users?|customers?)|comptes? (?:professionnels?|entreprises?)|professionnels?)\b/iu,
    /\b(?:consumers?|(?:personal|individual) (?:accounts?|users?|customers?)|particuliers?|comptes? personnels?)\b/iu,
  ],
  plan: [/\b(?:free|gratuit\w*)\b/iu, /\b(?:paid|payant\w*|premium)\b/iu],
} as const;

export function verifyPrecision(
  decision: z.infer<typeof precisionAction>,
  prompt: string,
  pages: readonly StoredReadingPage[],
): ReadingPrecision | undefined {
  const { field, evidence } = decision;
  const [a, b] = evidence;
  if (
    a === b ||
    /\b(?:compare|comparer|différences?|differences?|versus|vs)\b/iu.test(
      prompt,
    )
  )
    return;
  const sources: string[] = [];
  for (const quote of evidence) {
    const page = pages.find(
      (p) =>
        p.quality === "complete_capture" && p.normalizedText.includes(quote),
    );
    if (!page) return;
    sources.push(page.canonicalUrl);
  }
  if (field === "country") {
    const regions = evidence.map((quote) => requestedScope(quote).areas);
    if (
      requestedScope(prompt).areas.length ||
      !regions.every((r) => r.length) ||
      new Set(regions.flat()).size < 2
    )
      return;
  } else {
    const [first, second] = branches[field];
    if (first.test(prompt) || second.test(prompt)) return;
    if (
      !(first.test(a) && second.test(b)) &&
      !(first.test(b) && second.test(a))
    )
      return;
  }
  return { field, sources: [...new Set(sources)] };
}
