import { regionLabel } from "./before-you-agree-sheet";
import type { Locale } from "./messages";

export function areaName(code: string, locale: Locale) {
  return code === "EU" || code === "EEA" || code === "US-CA" || code === "CA-QC"
    ? scopeCopy[locale].areas[code]
    : regionLabel(locale, code);
}

export const scopeCopy = {
  fr: {
    other: "Autres passages sur ce sujet",
    title: "Ce qui change selon votre situation",
    intro:
      "Vous pouvez comparer deux pays ou préciser votre type de compte. Vos choix restent sur cette page.",
    country: "Pays ou territoire",
    compare: "Comparer avec",
    any: "Tous les pays",
    none: "Choisir un autre pays",
    profile: "Votre situation",
    all: "Toutes les situations",
    profiles: {
      business: "Professionnels",
      consumer: "Particuliers",
      minor: "Mineurs",
      paid: "Abonnement payant",
      free: "Offre gratuite",
      store: "App Store ou Google Play",
      admin: "Administrateurs",
      ai: "Utilisation de l’IA",
    },
    areas: {
      EU: "Union européenne",
      EEA: "Espace économique européen",
      "US-CA": "Californie",
      "CA-QC": "Québec",
    },
    missing:
      "Aucun passage spécifique repéré pour ce choix. Les documents lus peuvent être incomplets. Des droits locaux peuvent aussi s’appliquer.",
    neutral:
      "Les extraits citent ces situations. Vérifiez à qui la règle s’applique et les exceptions prévues.",
    more: "Afficher les autres passages",
    archive: "Copie conservée",
    next: "Poser une autre question sur ces pages",
    hint: "Par exemple, et si je résilie mon abonnement ?",
    ask: "Poser ma question",
    agree:
      "J’autorise l’analyse des mêmes pages. Ma question et le texte intégral des pages publiques peuvent être transmis à Amazon Bedrock.",
    specific:
      "Des passages concernent des situations particulières. Vérifiez ci-dessous lesquels correspondent à votre cas.",
  },
  en: {
    other: "Other passages on this topic",
    title: "What changes in your situation",
    intro:
      "Compare two countries or choose your account type. Your choices stay on this page.",
    country: "Country or territory",
    compare: "Compare with",
    any: "All countries",
    none: "Choose another country",
    profile: "Your situation",
    all: "All situations",
    profiles: {
      business: "Business",
      consumer: "Personal",
      minor: "Minors",
      paid: "Paid plan",
      free: "Free plan",
      store: "App Store or Google Play",
      admin: "Administrators",
      ai: "Using AI",
    },
    areas: {
      EU: "European Union",
      EEA: "European Economic Area",
      "US-CA": "California",
      "CA-QC": "Quebec",
    },
    missing:
      "No specific passage found for this choice. The pages reviewed may be incomplete. Local rights may still apply.",
    neutral:
      "These passages mention the situations shown. Check who the rule covers and any exceptions.",
    more: "Show other passages",
    archive: "Saved copy",
    next: "Ask another question about these pages",
    hint: "For example, what if I cancel my subscription?",
    ask: "Ask my question",
    agree:
      "I agree to another analysis of the same pages. My question and the full text of the public pages may be sent to Amazon Bedrock.",
    specific:
      "Some passages cover specific situations. Check which ones match your circumstances below.",
  },
} as const;
