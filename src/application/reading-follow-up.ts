import { paymentIncident } from "@/domain/payment-incident";
import { followUpProduct } from "@/domain/legal-sources";
import { legalIntent, type LegalIntent } from "@/domain/legal-topics";
import { questionTopic } from "@/domain/reading-questions";
import { requestedScope } from "@/domain/reading-scope";
import { beforeYouAgreeCopy } from "@/i18n/before-you-agree";
import { scopeCopy } from "@/i18n/reading-scope";
import type { Locale } from "@/i18n/messages";
import type { StoredReading } from "./supplied-reading";

const subjects: Record<LegalIntent, Record<Locale, string>> = {
  reversal: {
    fr: "Transfert au mauvais numéro",
    en: "Money transfer to the wrong number",
  },
  appeal: {
    fr: "Contester la suspension du compte",
    en: "Appeal account suspension",
  },
  exitExport: {
    fr: "Récupérer les données en quittant le service",
    en: "Download data when leaving the service",
  },
  customerTraining: {
    fr: "Entraînement de l’IA avec les données des clients",
    en: "AI training on customer data",
  },
  resale: { fr: "Revendre un design", en: "Resell a design" },
};
function exportSubject(prior: string, locale: Locale) {
  const fr = locale === "fr";
  const event = /expir/iu.test(prior)
    ? fr
      ? "expiration du forfait"
      : "plan expiry"
    : /résili|abonnement|subscription|cancel/iu.test(prior)
      ? fr
        ? "résiliation de l’abonnement"
        : "subscription cancellation"
      : /supprim|suppression|delet/iu.test(prior)
        ? fr
          ? "suppression du compte"
          : "account deletion"
        : /ferm|clôtur|clos/iu.test(prior)
          ? fr
            ? "fermeture du compte"
            : "account closure"
          : undefined;
  if (!event) return subjects.exitExport[locale];
  return (fr ? "Récupération des données" : "Data export") + " · " + event;
}
export function followUp(
  previous: StoredReading | null | undefined,
  prompt: string | undefined,
  locale: Locale,
) {
  if (
    !prompt ||
    !previous?.question ||
    !/^(?:et\b|and\b|what about|how long|what is the deadline|quel(?:le)? (?:est (?:le|la) )?(?:délai|durée)|combien de temps|qu.en est.il)/iu.test(
      prompt,
    )
  )
    return prompt;
  const prior = previous.originalPrompt ?? previous.prompt ?? "";
  const priorIncident = paymentIncident(prior);
  const intent = legalIntent(prior);
  const old = requestedScope(prior),
    current = requestedScope(prompt);
  const parts = [prompt];
  if (
    questionTopic(prompt) === "custom" &&
    !legalIntent(prompt) &&
    !paymentIncident(prompt)
  ) {
    if (priorIncident)
      parts.push(
        priorIncident === "dispute"
          ? locale === "fr"
            ? "Débit inconnu"
            : "Unknown charge"
          : locale === "fr"
            ? "Paiement débité, service non reçu"
            : "Charged but not received",
      );
    const subject =
      intent === "exitExport"
        ? exportSubject(prior, locale)
        : intent
          ? subjects[intent][locale]
          : beforeYouAgreeCopy(locale).questions[previous.question];
    if (previous.question !== "custom" || intent) {
      if (subject) parts.push(subject);
      const product = followUpProduct(prior, prompt);
      if (product) parts.push(product);
      if (intent === "resale" && /editable|modifiabl/iu.test(prior))
        parts.push(locale === "fr" ? "modèle modifiable" : "editable template");
    }
  }
  const labels = scopeCopy[locale];
  if (!current.areas.length) {
    const names = new Intl.DisplayNames([locale], { type: "region" });
    for (const code of old.areas.slice(0, 2))
      parts.push(
        code === "US-CA" || code === "CA-QC" || code === "EU" || code === "EEA"
          ? labels.areas[code]
          : (names.of(code) ?? code),
      );
  }
  for (const profile of old.profiles) {
    const incompatible = {
      business: "consumer",
      consumer: "business",
      free: "paid",
      paid: "free",
      minor: null,
      admin: null,
      store: null,
      ai: null,
    } as const;
    const opposite = incompatible[profile];
    if (
      current.profiles.includes(profile) ||
      (opposite && current.profiles.includes(opposite))
    )
      continue;
    parts.push(
      locale === "en" && (profile === "consumer" || profile === "business")
        ? labels.profiles[profile] + " account"
        : labels.profiles[profile],
    );
  }
  return parts.join(" · ");
}
