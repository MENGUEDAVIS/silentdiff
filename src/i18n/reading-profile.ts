import type { ReadingProfile } from "@/domain/reading-profile";
import type { Locale } from "./messages";
export const profileCopy = {
  fr: {
    title: "Mes préférences de lecture",
    lead: "Le pays est coché par défaut à chaque lecture. Vous pouvez le décocher. Votre activité reste privée tant que vous ne la cochez pas.",
    country: "Pays d’utilisation",
    activity: "Votre activité",
    none: "Ne pas préciser",
    roles: {
      consumer: "Particulier",
      entrepreneur: "Entrepreneur",
      creator: "Créateur de contenu",
      developer: "Développeur",
      parent: "Parent",
      business: "Petite entreprise",
    },
    concerns: "Vos questions fréquentes",
    services: "Services que vous utilisez",
    hint: "Jusqu’à 20 domaines séparés par des virgules. Les ajouter ici n’active aucun suivi.",
    save: "Enregistrer mes préférences",
    saving: "Enregistrement…",
    clear: "Effacer mes préférences",
    saved: "Préférences enregistrées.",
    cleared: "Préférences effacées.",
    invalid:
      "Vérifiez les domaines. Saisissez par exemple canva.com, sans chemin ni paramètre.",
    use: "Adapter la réponse à ma situation",
    privacy:
      "Si vous cochez cette option, Amazon Bedrock pourra recevoir ces précisions avec votre question. Vos autres services et préférences restent privés.",
    choose: "Choisir parmi mes services",
    stale:
      "Vos préférences ont changé. Actualisez la page ou décochez la personnalisation.",
    demo: "Démo partagée. Utilisez des exemples fictifs. Les préférences disparaissent au redémarrage.",
  },
  en: {
    title: "My reading preferences",
    lead: "Your country is selected by default. You can clear it for any reading. Your activity stays private unless you select it for that question.",
    country: "Country of use",
    activity: "Your activity",
    none: "Prefer not to say",
    roles: {
      consumer: "Individual",
      entrepreneur: "Entrepreneur",
      creator: "Content creator",
      developer: "Developer",
      parent: "Parent",
      business: "Small business",
    },
    concerns: "Your frequent questions",
    services: "Services you use",
    hint: "Enter up to 20 domains separated by commas. Adding a service here does not start monitoring.",
    save: "Save preferences",
    saving: "Saving…",
    clear: "Clear preferences",
    saved: "Preferences saved.",
    cleared: "Preferences cleared.",
    invalid:
      "Check the domains. Enter a domain like canva.com without paths or query parameters.",
    use: "Tailor the answer to my situation",
    privacy:
      "If selected, Amazon Bedrock may receive these details with your question. Your other services and preferences stay private.",
    choose: "Choose from my services",
    stale:
      "Your preferences changed. Refresh this page or turn off personalization.",
    demo: "Shared demo. Use fictional details. Preferences disappear on restart.",
  },
};
export function profileLabels(p: ReadingProfile, locale: Locale) {
  return {
    country: p.country
      ? new Intl.DisplayNames([locale], { type: "region" }).of(p.country)
      : undefined,
    activity: p.activity ? profileCopy[locale].roles[p.activity] : undefined,
  };
}
