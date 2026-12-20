import { hashSingleUseToken } from "@/application/tokens";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";

function reply(fr: boolean, state: "confirm" | "done" | "invalid") {
  const title =
    state === "invalid"
      ? fr
        ? "Lien invalide ou déjà utilisé"
        : "Invalid or previously used link"
      : state === "confirm"
        ? fr
          ? "Arrêter les conseils hebdomadaires ?"
          : "Stop weekly tips?"
        : fr
          ? "Vous êtes désabonné des conseils hebdomadaires."
          : "You’ve unsubscribed from weekly tips.";
  return new Response(
    `<!doctype html><html lang="${fr ? "fr" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} | SilentDiff</title></head>
 <body style="font:1rem/1.6 system-ui;color:#0b111a;background:#f8fafc;margin:0"><main style="max-width:32rem;margin:8vh auto;padding:24px">
 <strong>SilentDiff</strong><h1 style="font-size:1.4rem">${title}</h1>
 <p>${fr ? "Vos alertes de suivi restent inchangées." : "Your monitoring alerts stay unchanged."}</p>
 ${state === "confirm" ? `<form method="post"><button style="background:#1649d4;color:white;padding:12px 20px;font:inherit;border:0;border-radius:24px;cursor:pointer" type="submit" name="List-Unsubscribe" value="One-Click">${fr ? "Confirmer le désabonnement" : "Confirm unsubscribe"}</button></form>` : ""}
 <p><a href="/${fr ? "fr" : "en"}/app?tab=profile">${fr ? "Mes préférences" : "My settings"}</a></p></main></body></html>`,
    {
      status: state === "invalid" ? 400 : 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex, nofollow",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      },
    },
  );
}
function params(request: Request) {
  const query = new URL(request.url).searchParams;
  const token = query.get("token");
  return {
    fr: query.get("locale") === "fr",
    token: token && /^[A-Za-z0-9_-]{43}$/u.test(token) ? token : null,
  };
}
export function GET(request: Request) {
  const { fr, token } = params(request);
  return reply(fr, token ? "confirm" : "invalid");
}
export async function POST(request: Request) {
  const { fr, token } = params(request);
  const form = await request.formData().catch(() => null);
  if (
    !token ||
    form?.get("List-Unsubscribe") !== "One-Click" ||
    loadConfig().demoMode
  )
    return reply(fr, "invalid");
  const ok =
    await getRuntimePostgresRepository().readingProfiles.weeklyTips.unsubscribe(
      hashSingleUseToken(token),
    );
  return reply(fr, ok ? "done" : "invalid");
}
