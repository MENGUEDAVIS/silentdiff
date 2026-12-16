import { applyAccountLink } from "@/application/account-mail";
import { loadConfig } from "@/config";

function renderHtmlPage(params: {
  readonly locale: "en" | "fr";
  readonly state: "confirm" | "done" | "invalid";
}): string {
  const isFr = params.locale === "fr";
  const confirm = params.state === "confirm";
  const title = confirm
    ? isFr
      ? "Désactiver les alertes par e-mail ?"
      : "Turn off email alerts?"
    : params.state === "done"
      ? isFr
        ? "Désabonnement confirmé"
        : "Unsubscribed from email alerts"
      : isFr
        ? "Lien de désabonnement invalide ou expiré"
        : "Invalid or expired unsubscribe link";

  const body = confirm
    ? isFr
      ? "Cette action coupe les alertes pour tous vos suivis. Vos comparaisons restent accessibles dans votre espace."
      : "This stops email alerts for all your watches. You can still read comparisons in your workspace."
    : params.state === "done"
      ? isFr
        ? "Vous ne recevrez plus d'alertes par email de SilentDiff. Vous pouvez réactiver vos notifications à tout moment depuis votre espace personnel."
        : "You will no longer receive SilentDiff email alerts. You can re-enable email notifications at any time from your workspace settings."
      : isFr
        ? "Ce lien de désabonnement a déjà été utilisé ou a expiré. Connectez-vous pour gérer vos préférences d'alerte."
        : "This unsubscribe link has already been used or has expired. Sign in to manage your alert preferences.";

  const homeLabel = isFr ? "Retour à l'accueil" : "Back to home";
  const loginLabel = isFr ? "Gérer mes préférences" : "Manage preferences";

  return `<!doctype html>
<html lang="${params.locale}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${title} | SilentDiff</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0b111a;margin:0;padding:48px 20px;">
  <main style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:32px;">
    <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${params.state === "invalid" ? "#b91c1c" : "#1d5bff"};">SilentDiff</p>
    <h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;">${title}</h1>
    <p style="margin:0 0 24px;line-height:1.6;color:#334155;">${body}</p>
    ${
      confirm
        ? `<form method="post" style="margin-bottom:18px">
      <button type="submit" name="List-Unsubscribe" value="One-Click" style="cursor:pointer;border:0;padding:12px 18px;border-radius:9999px;background:#1d5bff;color:white;font-weight:600">${isFr ? "Confirmer le désabonnement" : "Confirm unsubscribe"}</button>
    </form>`
        : ""
    }
    <div style="display:flex;gap:12px;flex-wrap:wrap;">
      <a href="/${params.locale}" style="display:inline-block;padding:10px 18px;border-radius:9999px;background:#1d5bff;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;">${homeLabel}</a>
      <a href="/${params.locale}/login" style="display:inline-block;padding:10px 18px;border-radius:9999px;border:1px solid #cbd5e1;color:#0b111a;text-decoration:none;font-weight:600;font-size:14px;">${loginLabel}</a>
    </div>
  </main>
</body>
</html>`;
}

function reply(locale: "en" | "fr", state: "confirm" | "done" | "invalid") {
  return new Response(renderHtmlPage({ locale, state }), {
    status: state === "invalid" ? 400 : 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    },
  });
}

function params(request: Request) {
  const { searchParams } = new URL(request.url);
  const locale = searchParams.get("locale") === "fr" ? "fr" : "en";
  const token = searchParams.get("token")?.trim();
  return {
    locale,
    token: token && token.length <= 256 ? token : null,
  } as const;
}

// Mail scanners can visit every GET link. Only a deliberate POST changes preferences.
export function GET(request: Request) {
  const { locale, token } = params(request);
  return reply(locale, token ? "confirm" : "invalid");
}

export async function POST(request: Request) {
  const { locale, token } = params(request);
  const confirmation = await request.formData().catch(() => null);
  if (!token || confirmation?.get("List-Unsubscribe") !== "One-Click")
    return reply(locale, "invalid");
  const ok = await applyAccountLink(loadConfig(), token, "unsubscribe");
  return reply(locale, ok ? "done" : "invalid");
}
