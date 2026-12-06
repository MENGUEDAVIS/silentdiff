import Link from "next/link";
import { RadarLogo } from "@/components/RadarLogo";
import { isLocale } from "@/i18n/messages";

export const metadata = {
  robots: { index: false, follow: false },
};

interface LoginPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string }>;
}

function getLoginErrorMessage(error: string | undefined, isFr: boolean): string | null {
  if (!error) return null;
  switch (error) {
    case "context_oauth_not_configured":
      return isFr
        ? "Sign in with Context.dev n'est pas encore configuré sur cette instance. Enregistrez une OAuth App sur context.dev/dashboard/oauth-apps puis renseignez CONTEXT_OAUTH_CLIENT_ID et CONTEXT_OAUTH_CLIENT_SECRET dans .env."
        : "Sign in with Context.dev is not configured on this instance yet. Register an OAuth App at context.dev/dashboard/oauth-apps and set CONTEXT_OAUTH_CLIENT_ID and CONTEXT_OAUTH_CLIENT_SECRET in .env.";
    case "oauth_state_mismatch":
      return isFr
        ? "Vérification OAuth refusée (state invalide). Réessayez la connexion."
        : "OAuth verification failed (state mismatch). Please try signing in again.";
    case "oauth_denied":
      return isFr
        ? "Autorisation Context.dev annulée."
        : "Context.dev authorization was cancelled.";
    case "oauth_token_exchange_failed":
    case "oauth_invalid_profile":
    case "oauth_invalid":
      return isFr
        ? "Impossible de finaliser la connexion avec Context.dev. Vérifiez les identifiants OAuth."
        : "Could not complete Context.dev sign-in. Verify your OAuth client credentials.";
    case "invalid_email":
      return isFr
        ? "Veuillez saisir une adresse email valide."
        : "Please enter a valid email address.";
    default:
      return isFr
        ? "Une erreur d'authentification s'est produite."
        : "An authentication error occurred.";
  }
}

export default async function LoginPage({ params, searchParams }: LoginPageProps) {
  const { locale } = await params;
  const { error } = await searchParams;
  const safeLocale = isLocale(locale) ? locale : "en";
  const isFr = safeLocale === "fr";
  const errorMessage = getLoginErrorMessage(error, isFr);

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
      }}
    >
      <section
        style={{
          position: "relative",
          overflow: "hidden",
          background: "var(--bg-surface)",
          borderRight: "1px solid var(--border-hairline)",
          padding: "56px 40px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div className="radar-backdrop" aria-hidden="true">
          <div className="radar-ring r1" />
          <div className="radar-ring r2" />
          <div className="radar-beam" />
        </div>

        <Link href={`/${safeLocale}`} className="brand" style={{ position: "relative", zIndex: 1 }}>
          <RadarLogo />
          <span>SilentDiff</span>
        </Link>

        <div style={{ position: "relative", zIndex: 1, maxWidth: 420, margin: "40px 0" }}>
          <span className="eyebrow">
            <span className="signal-dot" aria-hidden="true" />
            {isFr ? "Veille documentaire vérifiée" : "Verified document radar"}
          </span>
          <h2 style={{ fontSize: "2rem", letterSpacing: "-0.03em", lineHeight: 1.15, margin: "0 0 14px" }}>
            {isFr
              ? "Ne ratez plus jamais une hausse tarifaire ou un changement de conditions."
              : "Never miss a quiet price hike or policy rewrite again."}
          </h2>
          <p style={{ color: "var(--text-secondary)", margin: 0 }}>
            {isFr
              ? "Vos entreprises suivies, vos diff exacts et vos alertes bilingues sont centralisés dans votre espace privé."
              : "Your followed companies, exact diffs, and bilingual alerts live in one private workspace."}
          </p>
        </div>

        <div style={{ position: "relative", zIndex: 1, fontSize: "0.8125rem", color: "var(--text-muted)" }}>
          {isFr
            ? "Gratuit · 30 jours renouvelables · Open source Apache-2.0"
            : "Free · 30-day renewable monitoring · Open source Apache-2.0"}
        </div>
      </section>

      <section
        style={{
          padding: "56px 32px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div style={{ width: "100%", maxWidth: 400 }}>
          <h1 style={{ margin: "0 0 8px", fontSize: "1.75rem", letterSpacing: "-0.025em" }}>
            {isFr ? "Connexion ou création de compte" : "Sign in or create an account"}
          </h1>
          <p style={{ color: "var(--text-secondary)", margin: "0 0 24px", fontSize: "0.9375rem" }}>
            {isFr
              ? "Connectez-vous avec votre compte Context.dev ou saisissez votre email pour accéder à votre espace."
              : "Sign in with Context.dev or enter your email address to access your workspace."}
          </p>

          {errorMessage ? (
            <div
              role="alert"
              style={{
                padding: "12px 14px",
                marginBottom: 16,
                borderRadius: 10,
                background: "var(--err-bg)",
                color: "var(--err-text)",
                fontSize: "0.8125rem",
                lineHeight: 1.45,
                border: "1px solid currentColor",
              }}
            >
              {errorMessage}
            </div>
          ) : null}

          <a
            href={`/api/auth/context/start?locale=${safeLocale}`}
            className="btn-pill btn-outline"
            style={{ width: "100%", padding: "12px 18px", marginBottom: 8, gap: 10 }}
          >
            <img
              src="/logos/context-dev.svg"
              alt="Context.dev"
              width={26}
              height={18}
              className="logo-invert-dark"
              style={{ objectFit: "contain", display: "block" }}
            />
            <span>{isFr ? "Continuer avec Context.dev" : "Sign in with Context.dev"}</span>
          </a>
          <p style={{ color: "var(--text-muted)", fontSize: "0.75rem", margin: "0 0 16px", textAlign: "center" }}>
            {isFr
              ? "OAuth 2.0 + PKCE : connecte votre espace Context.dev sans créer de clé API manuellement."
              : "OAuth 2.0 + PKCE: connects your Context.dev workspace without manually creating an API key."}
          </p>

          <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "16px 0", color: "var(--text-muted)", fontSize: "0.75rem" }}>
            <span style={{ flex: 1, height: 1, background: "var(--border-hairline)" }} />
            <span>{isFr ? "ou par email" : "or with email"}</span>
            <span style={{ flex: 1, height: 1, background: "var(--border-hairline)" }} />
          </div>

          <form method="post" action="/api/auth/request-link">
            <input type="hidden" name="locale" value={safeLocale} />
            <label htmlFor="login-email" style={{ display: "block", fontWeight: 600, marginBottom: 6, fontSize: "0.875rem" }}>
              {isFr ? "Adresse email" : "Email address"}
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              required
              placeholder="you@example.com"
              className="domain-input"
              style={{ marginBottom: 12 }}
            />
            <button type="submit" className="btn-pill btn-accent" style={{ width: "100%", padding: "12px 18px" }}>
              {isFr ? "Continuer par email →" : "Continue with email →"}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
