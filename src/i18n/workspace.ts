import type { Locale } from "@/i18n/messages";
import type { DocumentCategory } from "@/domain/discovery";

export function displayDate(value: string | null, locale: Locale) {
  if (!value || !Number.isFinite(Date.parse(value)))
    return locale === "fr" ? "Jamais" : "Never";
  return (
    new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-GB", {
      timeZone: "UTC",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value)) + " UTC"
  );
}

export function categoryName(category: DocumentCategory, locale: Locale) {
  const fr = locale === "fr";
  return {
    pricing: fr ? "Tarifs" : "Pricing",
    privacy: fr ? "Confidentialité" : "Privacy",
    tos: fr ? "Conditions générales" : "Terms of service",
    api: "API",
    licenses: fr ? "Licences" : "Licenses",
    other: fr ? "Autre" : "Other",
  }[category];
}

export function statusName(
  status: "active" | "expiring" | "paused" | "expired" | "cancelled",
  locale: Locale,
) {
  return locale === "fr"
    ? {
        active: "Actif",
        expiring: "Expire bientôt",
        paused: "En pause",
        expired: "Expiré",
        cancelled: "Annulé",
      }[status]
    : {
        active: "Active",
        expiring: "Expiring soon",
        paused: "Paused",
        expired: "Expired",
        cancelled: "Cancelled",
      }[status];
}
