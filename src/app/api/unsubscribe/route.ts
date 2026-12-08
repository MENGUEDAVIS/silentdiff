import { z } from "zod";
import { getUserAuthStore } from "@/application/user-auth-store";

const UnsubscribeQuerySchema = z.object({
  token: z.string().trim().min(1),
  locale: z.enum(["en", "fr"]).default("en"),
});

function renderHtmlPage(params: {
  readonly locale: "en" | "fr";
  readonly ok: boolean;
}): string {
  const isFr = params.locale === "fr";
  const title = params.ok
    ? isFr
      ? "Désabonnement confirmé"
      : "Unsubscribed from email alerts"
    : isFr
      ? "Lien de désabonnement invalide ou expiré"
      : "Invalid or expired unsubscribe link";

  const body = params.ok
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
    <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${params.ok ? "#1d5bff" : "#b91c1c"};">SilentDiff</p>
    <h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;">${title}</h1>
    <p style="margin:0 0 24px;line-height:1.6;color:#334155;">${body}</p>
    <div style="display:flex;gap:12px;flex-wrap:wrap;">
      <a href="/${params.locale}" style="display:inline-block;padding:10px 18px;border-radius:9999px;background:#1d5bff;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;">${homeLabel}</a>
      <a href="/${params.locale}/login" style="display:inline-block;padding:10px 18px;border-radius:9999px;border:1px solid #cbd5e1;color:#0b111a;text-decoration:none;font-weight:600;font-size:14px;">${loginLabel}</a>
    </div>
  </main>
</body>
</html>`;
}

/**
 * One-click unsubscribe endpoint that disables email alerts without requiring login.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawLocale = url.searchParams.get("locale");
  const safeLocale: "en" | "fr" = rawLocale === "fr" ? "fr" : "en";

  const parsed = UnsubscribeQuerySchema.safeParse({
    token: url.searchParams.get("token") ?? "",
    locale: safeLocale,
  });

  if (!parsed.success) {
    return new Response(renderHtmlPage({ locale: safeLocale, ok: false }), {
      status: 400,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const authStore = getUserAuthStore();
  const consumed = await authStore.consumeToken({
    rawToken: parsed.data.token,
    expectedPurpose: "unsubscribe",
  });

  if (!consumed) {
    return new Response(
      renderHtmlPage({ locale: parsed.data.locale, ok: false }),
      {
        status: 400,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const updated = await authStore.disableUserEmailAlerts(consumed.userId);
  const ok = updated !== null;

  return new Response(renderHtmlPage({ locale: parsed.data.locale, ok }), {
    status: ok ? 200 : 400,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
