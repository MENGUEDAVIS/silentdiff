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
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
      }}
    >
      {/* Left Animated Radar Visual Panel */}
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

      {/* Right Authentication Form */}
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
              ? "Utilisez votre compte Context.dev ou recevez un lien de confirmation directement par email."
              : "Use your Context.dev account or receive a single-use sign-in link by email."}
          </p>

          {/* Sign in with Context.dev (OAuth ready, no Firebase required) */}
          <a
            href={`/${safeLocale}/docs#context-oauth`}
            className="btn-pill btn-outline"
            style={{ width: "100%", padding: "12px 18px", marginBottom: 16, gap: 10 }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="5" fill="#1D5BFF" />
              <circle cx="9.5" cy="14.5" r="3" fill="#ffffff" />
            </svg>
            <span>{isFr ? "Continuer avec Context.dev" : "Sign in with Context.dev"}</span>
          </a>

          <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "16px 0", color: "var(--text-muted)", fontSize: "0.75rem" }}>
            <span style={{ flex: 1, height: 1, background: "var(--border-hairline)" }} />
            <span>{isFr ? "ou par email" : "or with email"}</span>
            <span style={{ flex: 1, height: 1, background: "var(--border-hairline)" }} />
          </div>

          <form method="post" action="/api/auth/request-link">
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
              {isFr ? "Recevoir mon lien de connexion →" : "Send sign-in link →"}
            </button>
          </form>

          {config.demoMode && (
            <div style={{ marginTop: 24, paddingTop: 20, borderTop: "1px solid var(--border-hairline)", display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase" }}>
                {isFr ? "Accès rapide local (Mode démo)" : "Local quick access (Demo mode)"}
              </div>
              <form method="post" action="/api/auth/demo-login">
                <input type="hidden" name="locale" value={safeLocale} />
                <input type="hidden" name="role" value="user" />
                <button type="submit" className="btn-pill btn-ink" style={{ width: "100%", padding: "11px 16px" }}>
                  {isFr ? "Ouvrir l'espace utilisateur (/app) →" : "Open user workspace (/app) →"}
                </button>
              </form>
              <form method="post" action="/api/auth/demo-login">
                <input type="hidden" name="locale" value={safeLocale} />
                <input type="hidden" name="role" value="instance_admin" />
                <button type="submit" className="btn-pill btn-outline" style={{ width: "100%", padding: "11px 16px" }}>
                  {isFr ? "Ouvrir le Control Center Admin (/admin) →" : "Open Admin Control Center (/admin) →"}
                </button>
              </form>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
