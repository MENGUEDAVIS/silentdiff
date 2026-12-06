import Link from "next/link";
import { RadarLogo } from "@/components/RadarLogo";
import { loadConfig } from "@/config";
import { isLocale } from "@/i18n/messages";

export const metadata = {
  robots: { index: false, follow: false },
};

interface LoginPageProps {
  params: Promise<{ locale: string }>;
}

export default async function LoginPage({ params }: LoginPageProps) {
  const { locale } = await params;
  const safeLocale = isLocale(locale) ? locale : "en";
  const isFr = safeLocale === "fr";
  const config = loadConfig();

  return (
    <main className="container" style={{ maxWidth: 460, padding: "64px 24px" }}>
      <Link href={`/${safeLocale}`} className="brand" style={{ marginBottom: 28 }}>
        <RadarLogo />
        <span>SilentDiff</span>
      </Link>

      <h1 style={{ margin: "0 0 8px", fontSize: "1.75rem" }}>
        {isFr ? "Accéder à votre espace" : "Sign in to your workspace"}
      </h1>
      <p style={{ color: "var(--text-secondary)", margin: "0 0 24px" }}>
        {isFr
          ? "Connectez-vous par lien email sans mot de passe pour activer vos suivis et consulter vos alertes."
          : "Sign in with a passwordless email link to activate your monitors and review your alerts."}
      </p>

      <form method="post" action="/api/auth/request-link">
        <label htmlFor="login-email" style={{ display: "block", fontWeight: 600, marginBottom: 6 }}>
          {isFr ? "Adresse email" : "Email address"}
        </label>
        <input
          id="login-email"
          name="email"
          type="email"
          required
          placeholder="you@example.com"
          className="domain-input"
          style={{ marginBottom: 14 }}
        />
        <button type="submit" className="btn-pill btn-accent" style={{ width: "100%", padding: "12px 18px" }}>
          {isFr ? "Envoyer le lien de connexion" : "Send sign-in link"}
        </button>
      </form>

      {config.demoMode && (
        <div style={{ marginTop: 24, paddingTop: 20, borderTop: "1px solid var(--border-hairline)" }}>
          <p style={{ fontSize: "0.8125rem", color: "var(--text-secondary)", margin: "0 0 10px" }}>
            {isFr
              ? "Mode démo local actif : ouvrez une session de test signée sans clé externe."
              : "Local demo mode active: open a signed test session with zero external credentials."}
          </p>
          <form method="post" action="/api/auth/demo-login">
            <input type="hidden" name="locale" value={safeLocale} />
            <button type="submit" className="btn-pill btn-ink" style={{ width: "100%", padding: "12px 18px" }}>
              {isFr ? "Ouvrir l'espace démo authentifié →" : "Open authenticated demo workspace →"}
            </button>
          </form>
        </div>
      )}
    </main>
  );
}
