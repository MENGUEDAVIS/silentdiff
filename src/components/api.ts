import { z } from "zod";
import type { Locale } from "@/i18n/messages";

export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly domain?: string,
  ) {
    super(code);
  }
}

export async function requestApi<T>(
  url: string,
  schema: z.ZodType<T>,
  method: "GET" | "POST" | "PATCH" | "DELETE" = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(url, {
    method,
    headers:
      body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(90_000),
  });
  const data: unknown = await response.json();
  if (!response.ok) {
    const problem = z
      .object({
        domain: z.string().optional(),
        error: z.string().optional(),
        delivery: z.string().optional(),
      })
      .safeParse(data);
    throw new ApiError(
      problem.data?.error ?? problem.data?.delivery ?? "UNKNOWN",
      problem.data?.domain,
    );
  }
  return schema.parse(data);
}

export function problemMessage(error: unknown, locale: Locale) {
  const fr = locale === "fr";
  switch (error instanceof ApiError ? error.code : error) {
    case "UNAUTHORIZED":
      return fr
        ? "Votre session a expiré. Reconnectez-vous."
        : "Your session expired. Sign in again.";
    case "FORBIDDEN":
      return fr
        ? "Ce compte n’a pas accès à cette action."
        : "This account cannot perform this action.";
    case "INVALID_DOMAIN":
      return fr
        ? "Saisissez un domaine comme stripe.com ou une entreprise du catalogue."
        : "Enter a domain such as stripe.com or a company in the catalogue.";
    case "URL_FRAGMENT_ROUTE":
      return fr
        ? "Cette page dépend d’une navigation après le signe #. Collez un lien public qui ouvre directement le document."
        : "This page relies on navigation after the # sign. Paste a public link that opens the document directly.";
    case "INVALID_URL":
      return fr
        ? "Saisissez l’adresse HTTPS d’une page publique."
        : "Enter a public HTTPS page URL.";
    case "SOURCE_ALREADY_EXISTS":
      return fr
        ? "Cette adresse est déjà enregistrée."
        : "This URL is already registered.";
    case "INVALID_SOURCE":
      return fr
        ? "Vérifiez le domaine et l’adresse HTTPS de la page publique."
        : "Check the domain and the HTTPS URL of the public page.";
    case "INVALID_INPUT":
      return fr
        ? "Vérifiez les informations saisies."
        : "Check the details you entered.";
    case "EMAIL_VERIFICATION_REQUIRED":
      return fr
        ? "Confirmez votre adresse e-mail avant d’activer un suivi."
        : "Verify your email before starting a monitor.";
    case "limited":
      return fr
        ? "Attendez une minute avant de demander un autre lien."
        : "Wait one minute before requesting another link.";
    case "unavailable":
      return fr
        ? "L’envoi du lien a échoué. Réessayez plus tard."
        : "We could not send the link. Try again later.";
    case "INVALID_CURRENT_PASSWORD":
      return fr
        ? "Le mot de passe actuel est incorrect."
        : "Your current password is incorrect.";
    case "PASSWORD_TOO_SHORT":
      return fr
        ? "Le mot de passe doit contenir entre 8 et 128 caractères."
        : "Use 8 to 128 characters for your password.";
    case "RATE_LIMITED":
      return fr
        ? "Limite horaire de recherche atteinte. Réessayez plus tard."
        : "Hourly search limit reached. Try again later.";
    case "SUBSCRIPTION_LIMIT":
      return fr
        ? "Limite de suivis atteinte. Mettez un autre suivi en pause avant de réessayer."
        : "Monitor limit reached. Pause another monitor before retrying.";
    case "KILL_SWITCH_ACTIVE":
    case "MONITOR_INACTIVE":
      return fr
        ? "La surveillance est suspendue pour cette page."
        : "Monitoring is paused for this page.";
    case "BUDGET_EXCEEDED":
      return fr
        ? "Le plafond de crédits ou de suivis de cette instance est atteint."
        : "This instance has reached its credit or monitor limit.";
    case "MONITOR_CONFIRMATION_PENDING":
      return fr
        ? "La création de ce suivi est en cours de vérification. Réessayez plus tard."
        : "This monitor is awaiting confirmation. Try again later.";
    case "ALERT_TEST_LIMIT":
      return fr
        ? "Attendez dix minutes après votre dernier essai."
        : "Please wait ten minutes after your last request.";
    case "ALERT_TEST_FAILED":
      return fr
        ? "Envoi du test non confirmé. Vérifiez votre boîte avant de réessayer."
        : "We couldn't confirm the test. Check your inbox before trying again.";
    case "INCOMPLETE_CAPTURE":
    case "CHECK_FAILED":
      return fr
        ? "Vérification impossible. La dernière version fiable est conservée."
        : "Check failed. The last reliable version was kept.";
    case "INITIAL_BASELINE_UNAVAILABLE":
      return fr
        ? "La première version de la page est incomplète. Le suivi n’a pas démarré."
        : "The initial capture was incomplete. Monitoring could not start.";
    case "DISCOVERY_CANDIDATE_NOT_FOUND":
      return fr
        ? "Cette sélection a expiré. Relancez la recherche."
        : "This selection expired. Please search again.";
    case "CONTEXT_DEV_NOT_CONFIGURED":
    case "PROVIDER_UNAVAILABLE":
    case "DISCOVERY_FAILED":
      return fr
        ? "Le service de recherche et de suivi est indisponible. Réessayez plus tard."
        : "The search and monitoring service is unavailable. Try again later.";
    case "SOURCE_UNAVAILABLE":
      return fr
        ? "Le site est inaccessible pour le moment. Réessayez plus tard."
        : "The site is currently unreachable. Try again later.";
    case "MONITOR_ACTIVATION_FAILED":
      return fr
        ? "Impossible d’activer ce suivi. Vérifiez l’adresse ou réessayez plus tard."
        : "Could not activate this monitor. Check the URL or try again later.";
    case "ACTIVE_MONITORS_EXCEED_LIMIT":
      return fr
        ? "Le plafond choisi est inférieur au nombre de suivis actifs."
        : "The new limit is below the active monitor count.";
    case "MONITOR_SYNC_PENDING":
      return fr
        ? "La demande a été enregistrée. Certains suivis attendent encore la confirmation du fournisseur."
        : "Request saved. Some monitors are still awaiting provider confirmation.";
    default:
      return fr
        ? "Impossible de confirmer l’opération. Vérifiez votre connexion et l’état du suivi avant de réessayer."
        : "The action could not be confirmed. Check your connection and monitor status before retrying.";
  }
}
