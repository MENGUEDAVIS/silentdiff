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
    title: locale === "fr" ? "Nouveau mot de passe" : "Reset password",
    referrer: "no-referrer",
    robots: { index: false, follow: false },
  };
}

interface ResetPasswordPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ token?: string; error?: string }>;
}

function getResetErrorMessage(
  error: string | undefined,
  isFr: boolean,
): string | null {
  if (!error) return null;
  switch (error) {
    case "invalid_token":
      return isFr
        ? "Ce lien de réinitialisation est invalide, expiré ou a déjà été utilisé."
        : "This password reset link is invalid, expired, or has already been used.";
    case "password_too_long":
      return isFr
        ? "Le mot de passe ne peut pas dépasser 128 caractères."
        : "Your password cannot exceed 128 characters.";
    case "password_too_short":
      return isFr
        ? "Le nouveau mot de passe doit contenir au moins 8 caractères."
        : "Your new password must be at least 8 characters long.";
    case "password_mismatch":
      return isFr
        ? "Les deux mots de passe ne correspondent pas."
        : "The two passwords do not match.";
    default:
      return isFr
        ? "Impossible de réinitialiser le mot de passe. Demandez un nouveau lien."
        : "Could not reset your password. Please request a new reset link.";
  }
}

export default async function ResetPasswordPage({
  params,
  searchParams,
}: ResetPasswordPageProps) {
  const { locale } = await params;
  const { token, error } = await searchParams;
  const safeLocale = isLocale(locale) ? locale : "en";
  const isFr = safeLocale === "fr";
  const trimmedToken = typeof token === "string" ? token.trim() : "";
  const errorMessage = getResetErrorMessage(error, isFr);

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
            {isFr ? "Sécurité du compte" : "Account security"}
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
              ? "Choisissez un nouveau mot de passe."
              : "Choose a new password."}
          </h2>
          <p style={{ color: "var(--text-secondary)", margin: 0 }}>
            {isFr
              ? "Utilisez entre 8 et 128 caractères. Choisissez un mot de passe que vous n’utilisez sur aucun autre site."
              : "Use 8 to 128 characters. Choose a password you don’t use on any other site."}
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
          {isFr
            ? "Ce lien ne fonctionne qu’une fois."
            : "You can use this link only once."}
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
            {isFr ? "Nouveau mot de passe" : "Set a new password"}
          </h1>
          <p
            style={{
              color: "var(--text-secondary)",
              margin: "0 0 24px",
              fontSize: "0.9375rem",
            }}
          >
            {isFr
              ? "Ce changement confirme votre adresse e-mail et déconnecte vos autres appareils. Vous gardez vos suivis et vos préférences d’alerte."
              : "This confirms your email and signs out your other devices. Your watches and alert settings stay the same."}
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

          {trimmedToken.length === 0 ? (
            <div
              style={{
                padding: "14px 16px",
                borderRadius: 10,
                background: "var(--bg-surface)",
                border: "1px solid var(--border-hairline)",
                fontSize: "0.875rem",
                lineHeight: 1.5,
              }}
            >
              <p style={{ margin: "0 0 12px" }}>
                {isFr
                  ? "Demandez un nouveau lien si vous n’arrivez plus à utiliser celui reçu par e-mail."
                  : "Request a new link if the one in your email no longer works."}
              </p>
              <Link
                href={`/${safeLocale}/forgot-password`}
                style={{ fontWeight: 600 }}
              >
                {isFr ? "Demander un nouveau lien" : "Request a new reset link"}
              </Link>
            </div>
          ) : (
            <form method="post" action="/api/auth/reset-password">
              <input type="hidden" name="locale" value={safeLocale} />
              <input type="hidden" name="token" value={trimmedToken} />

              <label
                htmlFor="reset-password"
                style={{
                  display: "block",
                  fontWeight: 600,
                  marginBottom: 6,
                  fontSize: "0.875rem",
                }}
              >
                {isFr ? "Nouveau mot de passe" : "New password"}
              </label>
              <input
                id="reset-password"
                name="password"
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                placeholder="••••••••"
                className="domain-input"
                style={{ marginBottom: 12 }}
              />

              <label
                htmlFor="reset-confirm-password"
                style={{
                  display: "block",
                  fontWeight: 600,
                  marginBottom: 6,
                  fontSize: "0.875rem",
                }}
              >
                {isFr ? "Confirmer le mot de passe" : "Confirm password"}
              </label>
              <input
                id="reset-confirm-password"
                name="confirmPassword"
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                placeholder="••••••••"
                className="domain-input"
                style={{ marginBottom: 16 }}
              />

              <button
                type="submit"
                className="btn-pill btn-accent"
                style={{ width: "100%", padding: "12px 18px" }}
              >
                {isFr ? "Mettre à jour le mot de passe" : "Update password"}
              </button>
            </form>
          )}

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
