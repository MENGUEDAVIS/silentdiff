import type { Locale } from "@/i18n/messages";

export function googleMessage(code: string | undefined, locale: Locale) {
  const fr = locale === "fr";
  switch (code) {
    case "google_cancelled":
      return fr
        ? "Connexion Google annulée. Vous pouvez réessayer ou choisir une autre méthode."
        : "Google sign-in cancelled. Try again or choose another method.";
    case "google_unavailable":
      return fr
        ? "La connexion Google est indisponible pour le moment."
        : "Google sign-in is currently unavailable.";
    case "google_invalid":
      return fr
        ? "Cette demande de connexion Google a expiré ou a déjà été utilisée. Relancez la connexion."
        : "This Google sign-in request is invalid or has expired. Start again.";
    case "google_link_required":
      return fr
        ? "Vous avez déjà un compte. Connectez-vous comme d’habitude, puis associez Google dans Profil et paramètres."
        : "You already have an account. Sign in as usual, then link Google in Profile & Settings.";
    case "google_sign_in_again":
      return fr
        ? "Reconnectez-vous avant d’associer Google à votre profil."
        : "Sign in again before linking Google to your profile.";
    case "google_account_unavailable":
      return fr
        ? "Impossible d’associer ce compte. Choisissez le compte Google dont l’adresse correspond à votre profil vérifié."
        : "This account cannot be linked. Choose the Google account that matches your verified email.";
    case "google_failed":
      return fr
        ? "Google n’a pas pu confirmer votre identité. Réessayez avec une adresse vérifiée."
        : "We couldn’t confirm your Google identity. Try again with a verified email.";
    default:
      return null;
  }
}
