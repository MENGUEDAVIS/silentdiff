import { sources, type LegalSource } from "../data/legal-library";
import { legalIntent } from "./legal-topics";
import { requestedScope } from "./reading-scope";

function tokens(value: string) {
  return (
    " " +
    value
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim() +
    " "
  );
}
export function mentions(text: string, terms: readonly string[] = []) {
  const value = tokens(text);
  return terms.some((term) => value.includes(tokens(term)));
}
export function legalSource(url: string) {
  return sources.find((s) => s.url === url);
}
// Variants cannot opt a page into sharing. They still inherit restrictions.
export function sourceScope(raw: string) {
  const exact = legalSource(raw);
  if (exact) return exact;
  const url = new URL(raw);
  const key = (u: URL) =>
    u.hostname.replace(/^www\./u, "") +
    u.pathname.toLowerCase().replace(/\/+$/u, "");
  return sources.find((s) => key(new URL(s.url)) === key(url));
}
export function followUpProduct(prior: string, current: string) {
  const aliases = sources.flatMap((s) => s.aliases ?? []);
  if (
    mentions(current, [
      "plateforme",
      "platform",
      "API",
      "compte personnel",
      "personal account",
      "pro",
      "plus",
      ...aliases.map((alias) => alias.split(" ")[0] ?? alias),
    ])
  )
    return;
  const priorAlias = aliases.find(
    (alias) =>
      mentions(prior, [alias]) &&
      !mentions(
        prior,
        sources.find((s) => s.aliases?.includes(alias))?.exclude,
      ),
  );
  if (
    priorAlias &&
    mentions(current, ["app", "application", "mobile"]) &&
    mentions(priorAlias, ["API", "platform"])
  )
    return priorAlias.replace(/(?:API|platform)$/iu, "App");
  return priorAlias;
}
// The catalogue topic helps discover pages. A document already selected for
// reading may cover additional topics, under the same product and area rules.
export function applicableSource(
  s: LegalSource,
  prompt: string,
  mode: "discover" | "read" = "discover",
) {
  const intent = legalIntent(prompt);
  const { areas, profiles } = requestedScope(prompt);
  return (
    (s.intent === intent || (mode === "read" && !intent)) &&
    (!s.include || mentions(prompt, s.include)) &&
    !mentions(prompt, s.exclude) &&
    (!s.explicitRegion || !!areas.length) &&
    (!s.region || areas.every((a) => a === s.region)) &&
    !(s.business && profiles.includes("consumer"))
  );
}
export function suggestedLegalSource(raw: string, prompt: string) {
  const url = new URL(raw);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    return;
  return sources.find(
    (s) =>
      (url.hostname === s.domain || url.hostname === "www." + s.domain) &&
      applicableSource(s, prompt),
  );
}
