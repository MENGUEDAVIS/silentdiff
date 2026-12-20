import type { DeterministicDiffResult } from "./diff";
import {
  countries,
  exactArea,
  matchesCountry,
  mentionedAreas,
} from "./reading-scope";

type Comparison = Pick<DeterministicDiffResult, "lines">;
const otherReach =
  /\b(?:worldwide|global(?:ly)?|international|all members|regardless|everyone|examp(?:le|les)|exemples?|globale?|monde entier|globaux|toutes les régions|tout le monde|sans distinction|all countries|all users|everywhere|internationally|including|for example|such as|outside|except|excluding|elsewhere|mondial|partout|tous les (?:pays|utilisateurs)|notamment|par exemple|y compris|hors|sauf|ailleurs)\b|\be\.g\./iu;
const audience =
  /^(?:for (?:users|residents|customers) (?:in|of)|(?:users|residents|customers) (?:in|of)|if you (?:live|reside) in|pour les (?:utilisateurs|résidents|clients) (?:en|au|aux|du|de)|(?:utilisateurs|résidents|clients) (?:en|au|aux|du|de)|si vous (?:habitez|résidez) (?:en|au|aux))\s+/iu;
function heading(value: string) {
  const label = value
    .trim()
    .replace(/^#{1,6}\s+/u, "")
    .replace(/:$/u, "")
    .trim();
  if (!label || label.length > 100) return;
  return exactArea(
    label.replace(audience, "").replace(/^(?:the |l['’])/iu, ""),
  );
}

// An address, a data destination or an example is not a territorial restriction.
// Use only explicit labels and the first clause after an unchanged heading.
// A change to the heading itself might alter who is covered.
export function changeAreas(diff: Comparison): readonly string[] {
  let area: string | undefined;
  let previous: string | undefined;
  let oldHeading: string | undefined;
  let newHeading: string | undefined;
  for (const line of diff.lines) {
    if (line.kind === "context") {
      oldHeading = newHeading =
        previous && otherReach.test(previous) ? undefined : heading(line.text);
      previous = line.text;
      continue;
    }
    const text = line.text.trim();
    if (
      !text ||
      otherReach.test(text) ||
      /[.!?;]\s+\S/u.test(text) ||
      heading(text)
    )
      return [];
    const prefix = /^(.{1,100}?)(?:\s*:\s*|\s+[–—-]\s+|,\s+)(.+)$/u.exec(
      text,
    )?.[1];
    const explicit =
      prefix && (audience.test(prefix) || !text.startsWith(prefix + ","))
        ? heading(prefix)
        : undefined;
    if (previous && otherReach.test(previous)) return [];
    const inherited = line.kind === "added" ? newHeading : oldHeading;
    if (line.kind === "added") newHeading = undefined;
    else oldHeading = undefined;
    const current = explicit ?? inherited;
    if (
      !current ||
      current === "GE" ||
      (area && current !== area) ||
      (inherited && inherited !== current) ||
      mentionedAreas(text).some((code) => code !== current)
    )
      return [];
    area = current;
  }
  return area ? [area] : [];
}

export function classifyChangeAreas(
  areas: readonly string[] | undefined,
  country?: string,
) {
  const area = areas?.[0];
  if (
    !country ||
    !countries.includes(country) ||
    !area ||
    areas.length !== 1 ||
    !(
      countries.includes(area) || ["EU", "EEA", "US-CA", "CA-QC"].includes(area)
    )
  )
    return "general";
  return matchesCountry(areas, country) ? "local" : "other";
}
export function changeTerritory(diff: Comparison, country?: string) {
  return classifyChangeAreas(changeAreas(diff), country);
}
