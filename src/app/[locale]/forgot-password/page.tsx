import type { Metadata } from "next";
import Link from "next/link";
import { RadarLogo } from "@/components/RadarLogo";
import { isLocale } from "@/i18n/messages";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "fr" ? "Mot de passe oublié" : "Forgot password",
    referrer: "no-referrer",
    robots: { index: false, follow: false },
  };
}

interface ForgotPasswordPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ sent?: string }>;
}

export default async function ForgotPasswordPage({
  params,
  searchParams,
}: ForgotPasswordPageProps) {
  const { locale } = await params;
  const { sent } = await searchParams;
  const safeLocale = isLocale(locale) ? locale : "en";
  const isFr = safeLocale === "fr";
  const wasSent = sent === "1";

  return (
    <main className="auth-shell">
      <section className="auth-intro">
        <div className="radar-backdrop" aria-hidden="true">
          <div className="radar-ring r1" />
          <div className="radar-ring r2" />
          <div className="radar-beam" />
        </div>

        <Link
          href={`/${safeLocale}`}
          className="brand"
          style={{ position: "relative", zIndex: 1 }}
        >
          <RadarLogo />
          <span>SilentDiff</span>
        </Link>

        <div
          style={{
            position: "relative",
            zIndex: 1,
            maxWidth: 420,
            margin: "40px 0",
          }}
        >
          <span className="eyebrow">
            <span className="signal-dot" aria-hidden="true" />
            {isFr ? "Récupération de compte" : "Account recovery"}
          </span>
          <h2
            style={{
              fontSize: "2rem",
              letterSpacing: "-0.03em",
              lineHeight: 1.15,
              margin: "0 0 14px",
            }}
          >
            {isFr
              ? "Retrouvez l'accès à votre veille documentaire."
              : "Regain access to your document monitoring workspace."}
          </h2>
          <p style={{ color: "var(--text-secondary)", margin: 0 }}>
            {isFr
              ? "Nous envoyons un lien de réinitialisation à usage unique valable 1 heure."
              : "We send a single-use password reset link valid for 1 hour."}
          </p>
        </div>

        <div
          style={{
            position: "relative",
            zIndex: 1,
            fontSize: "0.8125rem",
            color: "var(--text-muted)",
          }}
        >
          {isFr ? "Gardez ce lien pour vous." : "Keep the link private."}
        </div>
      </section>

      <section className="auth-form">
        <div style={{ width: "100%", maxWidth: 400 }}>
          <h1
            style={{
              margin: "0 0 8px",
              fontSize: "1.75rem",
              letterSpacing: "-0.025em",
            }}
          >
            {isFr ? "Mot de passe oublié" : "Forgot your password?"}
          </h1>
          <p
            style={{
              color: "var(--text-secondary)",
              margin: "0 0 24px",
              fontSize: "0.9375rem",
            }}
          >
            {isFr
              ? "Utilisez l’adresse de votre inscription. Si votre compte a été transféré sans mot de passe, ce lien vous permet d’en choisir un et de confirmer votre adresse."
              : "Use the email you registered with. If your account was transferred without a password, this link lets you set one and confirm your email."}
          </p>

          {wasSent ? (
            <div
              role="status"
              style={{
                padding: "12px 14px",
                marginBottom: 20,
                borderRadius: 10,
                background: "var(--bg-surface)",
                color: "var(--text-primary)",
                fontSize: "0.875rem",
                lineHeight: 1.5,
                border: "1px solid var(--border-hairline)",
              }}
            >
              {isFr
                ? "Si un compte actif correspond à cette adresse, cherchez un message de SilentDiff, y compris dans les indésirables. Le lien est valable une heure. Attendez au moins une minute avant de réessayer."
                : "If this address matches an active account, look for a message from SilentDiff, including in spam. The link lasts one hour. Wait at least a minute before trying again."}{" "}
              <Link href={`/${safeLocale}/privacy#rights`}>
                {isFr
                  ? "Toujours rien ? Nous contacter"
                  : "Still waiting? Contact us"}
              </Link>
            </div>
          ) : null}

          <form method="post" action="/api/auth/forgot-password">
            <input type="hidden" name="locale" value={safeLocale} />

            <label
              htmlFor="forgot-email"
              style={{
                display: "block",
                fontWeight: 600,
                marginBottom: 6,
                fontSize: "0.875rem",
              }}
            >
              {isFr ? "Adresse email" : "Email address"}
            </label>
            <input
              id="forgot-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              className="domain-input"
              style={{ marginBottom: 16 }}
            />

            <button
              type="submit"
              className="btn-pill btn-accent"
              style={{ width: "100%", padding: "12px 18px" }}
            >
              {isFr ? "Envoyer le lien de réinitialisation" : "Send reset link"}
            </button>
          </form>

          <p
            style={{
              marginTop: 20,
              fontSize: "0.875rem",
              color: "var(--text-secondary)",
              textAlign: "center",
            }}
          >
            <a href={`/${safeLocale}/login`} style={{ fontWeight: 600 }}>
              {isFr ? "Retour à la connexion" : "Back to sign in"}
            </a>
          </p>
        </div>
      </section>
    </main>
  );
}
