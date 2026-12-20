import type { LiveQuestion } from "./reading-questions";

// ISO 3166-1 alpha-2. The interface language is only used to label choices.
export const countries =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(
    " ",
  );
const eu = new Set(
  "AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK".split(
    " ",
  ),
);
export function matchesCountry(areas: readonly string[], code: string) {
  return areas.some(
    (area) =>
      area === code ||
      area.startsWith(code + "-") ||
      (area === "EU" && eu.has(code)) ||
      (area === "EEA" && (eu.has(code) || ["NO", "IS", "LI"].includes(code))),
  );
}
export function appliesToCountry(code: string, area: string) {
  return code === area || (!code.includes("-") && matchesCountry([code], area));
}
export const profiles = [
  "business",
  "consumer",
  "minor",
  "paid",
  "free",
  "store",
  "admin",
  "ai",
] as const;
export type Profile = (typeof profiles)[number];
const cases: Record<Profile, RegExp> = {
  business:
    /\b(?:business (?:users?|customers?|accounts?|plans?)|enterprise (?:plans?|customers?)|professionnels?|comptes? (?:pro|professionnels?)|entreprises?)\b/iu,
  consumer:
    /\b(?:consumers?|personal accounts?|particuliers?|consommateurs?|comptes? personnels?)\b/iu,
  minor:
    /\b(?:minors?|children|under (?:1[0-9]|[0-9])|mineurs?|enfants?|moins de \d+ ans)\b/iu,
  paid: /\b(?:paid (?:users?|plans?|subscriptions?|accounts?)|premium (?:accounts?|plans?)|abonnements? payants?|comptes? payants?|offres? payantes?)\b/iu,
  free: /\b(?:free (?:users?|plans?|accounts?)|offres? gratuites?|comptes? gratuits?)\b/iu,
  store: /\b(?:app store|google play)\b/iu,
  admin: /\b(?:administrators?|administrateurs?)\b/iu,
  ai: /\b(?:if you (?:use|enable)|si vous (?:utilisez|activez)).{0,50}\b(?:IA|AI)\b/iu,
};
function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[-’'\s]+/gu, " ");
}
const names = new Map<string, string>();
for (const locale of ["en", "fr"]) {
  const labels = new Intl.DisplayNames([locale], { type: "region" });
  for (const code of countries) names.set(fold(labels.of(code) ?? code), code);
}
for (const [name, code] of Object.entries({
  "european union": "EU",
  "union europeenne": "EU",
  "european economic area": "EEA",
  "espace economique europeen": "EEA",
  california: "US-CA",
  californie: "US-CA",
  quebec: "CA-QC",
  "ivory coast": "CI",
  usa: "US",
  canadian: "CA",
  canadians: "CA",
  canadien: "CA",
  canadiens: "CA",
  canadienne: "CA",
  canadiennes: "CA",
  cameroonian: "CM",
  cameroonians: "CM",
  camerounais: "CM",
  camerounaise: "CM",
  american: "US",
  americans: "US",
  americaine: "US",
  americaines: "US",
  americains: "US",
  americain: "US",
  british: "GB",
  britannique: "GB",
  britanniques: "GB",
  "united states of america": "US",
}))
  names.set(name, code);
const areaPattern = new RegExp(
  "(?<![a-z])(" +
    [...names.keys()]
      .sort((a, b) => b.length - a.length)
      .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("|") +
    ")(?![a-z])",
  "g",
);
// Alert routing needs a whole label, not a country mentioned in passing.
export function exactArea(label: string) {
  const name = names.get(fold(label.trim()));
  if (name) return name;
  if (/^(?:EU|UE|EEE|EEA|UK|US|U\.S(?:\.A)?)$/u.test(label))
    return mentionedAreas(label)[0];
}
export function mentionedAreas(text: string) {
  const result = new Set<string>();
  for (const match of fold(text).matchAll(areaPattern)) {
    const code = names.get(match[0]);
    if (code) result.add(code);
  }
  for (const match of text.matchAll(
    /\b(?:EU|UE|EEE|EEA|UK|US|U\.S(?:\.A)?)\b/g,
  )) {
    const raw = match[0];
    if (
      raw === "U.S" &&
      /^\. (?:Virgin Islands|Outlying Islands)\b/iu.test(
        text.slice(match.index + raw.length),
      )
    )
      continue;
    result.add(
      raw === "UE"
        ? "EU"
        : raw === "EEE"
          ? "EEA"
          : raw === "UK"
            ? "GB"
            : raw.startsWith("U.")
              ? "US"
              : raw,
    );
  }
  return [...result];
}

export interface Scope {
  areas: string[];
  profiles: Profile[];
}
export function detectScope(text: string): Scope {
  return {
    areas: mentionedAreas(text),
    profiles: profiles.filter((k) => cases[k].test(text)),
  };
}
// An AI assistant named in a question is the topic. It is not proof that
// the visitor has enabled the feature or is using a particular account.
export function requestedScope(prompt?: string) {
  const { areas, profiles } = detectScope(prompt ?? "");
  return { areas, profiles: profiles.filter((profile) => profile !== "ai") };
}
export interface Particular extends Scope {
  url: string;
  title: string;
  excerpt: string;
  heading: string;
  start: number;
  topics: LiveQuestion[];
}

export function scopeSections(text: string) {
  const sections: {
    start: number;
    text: string;
    heading: string;
    scope: Scope;
  }[] = [];
  let inherited: { heading: string; scope: Scope } | undefined;
  let general = "";
  let cursor = 0;
  for (const line of text.matchAll(/[^\n]+/gu)) {
    const body = line[0].trim();
    const scope = detectScope(body);
    const scoped = !!(scope.areas.length || scope.profiles.length);
    const heading =
      body.length <= 130 &&
      (body.endsWith(":") ||
        (body.endsWith(".") &&
          names.has(
            fold(
              body
                .slice(0, -1)
                .replace(
                  /^(?:for (?:users|residents|customers) (?:in|of)|pour les (?:utilisateurs|résidents|clients) (?:en|au|aux|du|de)) /iu,
                  "",
                ),
            ),
          )) ||
        ((!/[.!?]$/u.test(body) || /U\.S\.$/u.test(body)) &&
          !/\d+ (?:days|jours)|\b(?:we |nous |vous |you |must |shall |may |can |doivent |peuvent |refunds?|remboursements?|automatically|automatiquement)\b/iu.test(
            body,
          )));
    if (heading && scoped) {
      if (!scope.areas.length && inherited?.scope.areas.length) {
        scope.areas = inherited.scope.areas;
        inherited = {
          heading: inherited.heading.split("\n")[0] + "\n" + body,
          scope,
        };
      } else inherited = { heading: body, scope };
    } else if (
      heading &&
      /^(?:#{1,5} |\d+\.|general |all users|worldwide|tous les|conditions g[eé]n[eé]rales)/iu.test(
        body,
      )
    )
      inherited = undefined;
    if (!scoped && !inherited) continue;
    // Keep a standalone exception together with the sentence it qualifies.
    if (
      scoped &&
      !heading &&
      /^(?:except|unless|only |this (?:does not|only)|sauf |uniquement|cette (?:offre|règle))/iu.test(
        body,
      )
    ) {
      const from = text.lastIndexOf("\n", line.index - 2) + 1;
      if (from >= cursor && from < line.index) {
        const previous = text.slice(from, line.index).trim();
        if (previous) {
          sections.push({
            start: from,
            text: text.slice(from, line.index) + body,
            heading: inherited?.heading ?? "",
            scope,
          });
          general +=
            text.slice(cursor, from) +
            " ".repeat(line.index + line[0].length - from);
          cursor = line.index + line[0].length;
          continue;
        }
      }
    }
    const start = line.index + line[0].indexOf(body);
    const end = start + body.length;
    general += text.slice(cursor, start) + " ".repeat(body.length);
    cursor = end;
    if (heading && scoped) continue;
    sections.push({
      start,
      text: body,
      heading: inherited?.heading ?? "",
      scope: {
        areas: [
          ...new Set([...(inherited?.scope.areas ?? []), ...scope.areas]),
        ],
        profiles: [
          ...new Set([...(inherited?.scope.profiles ?? []), ...scope.profiles]),
        ],
      },
    });
  }
  return { general: general + text.slice(cursor), sections };
}
