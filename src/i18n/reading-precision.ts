import type { PrecisionField } from "@/application/reading-precision";
import { countries } from "@/domain/reading-scope";
import { scopeCopy } from "./reading-scope";
import type { Locale } from "./messages";

export const precisionCopy = {
  fr: {
    device: "Quel téléphone utilisez-vous ?",
    country: "Dans quel pays utilisez-vous ce service ?",
    plan: "Quelle offre utilisez-vous ?",
    account: "Quel type de compte utilisez-vous ?",
    why: "Les règles diffèrent selon votre situation. Cette précision sert uniquement à cette lecture.",
    skip: "Présenter les différents cas",
    submit: "Voir la réponse",
    recent: "Reprendre une lecture",
    temporary:
      "Vos cinq dernières lectures sur ce navigateur restent accessibles tant que la session de lecture est disponible.",
    pending: "À préciser",
    watched: "Choisir un service suivi",
  },
  en: {
    device: "Which phone do you use?",
    country: "In which country do you use this service?",
    plan: "Which plan do you use?",
    account: "What kind of account do you use?",
    why: "The terms differ depending on your situation. This detail applies only to this reading.",
    skip: "Show the different cases",
    submit: "See the answer",
    recent: "Resume a reading",
    temporary:
      "Your last five readings in this browser are available while the reading session lasts.",
    pending: "Needs detail",
    watched: "Choose a watched service",
  },
};
export function countryOptions(locale: Locale) {
  const labels = new Intl.DisplayNames([locale], { type: "region" });
  return countries
    .map((value) => ({ value, label: labels.of(value) ?? value }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));
}
export function precisionOptions(field: PrecisionField, locale: Locale) {
  const profiles = scopeCopy[locale].profiles;
  const options =
    field === "country"
      ? countryOptions(locale)
      : (field === "device"
          ? ["Android", "iPhone"]
          : field === "account"
            ? locale === "en"
              ? ["Personal account", "Business account"]
              : [profiles.consumer, profiles.business]
            : [profiles.free, profiles.paid]
        ).map((label, i) => ({ value: field + String(i), label }));
  return [...options, { value: "skip", label: precisionCopy[locale].skip }];
}
