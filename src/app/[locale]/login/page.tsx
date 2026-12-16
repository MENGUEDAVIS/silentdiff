import { authDestination } from "@/application/auth-destination";
import { loadConfig } from "@/config";
import type { Metadata } from "next";
import Link from "next/link";
import { RadarLogo } from "@/components/RadarLogo";
import { GoogleButton } from "@/components/GoogleButton";
import { LegalLinks } from "@/components/LegalLinks";
import { googleMessage } from "@/i18n/google-auth";
import { isLocale } from "@/i18n/messages";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "fr" ? "Connexion" : "Sign in",
    referrer: "strict-origin",
    robots: { index: false, follow: false },
  };
}

interface LoginPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    error?: string;
    mode?: string;
    verified?: string;
    reset?: string;
    info?: string;
    next?: string;
  }>;
}

function getLoginErrorMessage(
  error: string | undefined,
  isFr: boolean,
): string | null {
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
    case "oauth_account_unavailable":
      return isFr
        ? "Ce compte ne peut pas être associé. Si vous avez déjà un compte, connectez-vous avec votre mot de passe et confirmez votre adresse."
        : "Could not link this account. If you already have one, sign in with your password and verify your email.";
    case "oauth_token_exchange_failed":
    case "oauth_invalid_profile":
    case "oauth_invalid":
      return isFr
        ? "Impossible de finaliser la connexion avec Context.dev. Vérifiez les identifiants OAuth."
        : "Could not complete Context.dev sign-in. Verify your OAuth client credentials.";
    case "invalid_credentials":
      return isFr
        ? "Email ou mot de passe incorrect."
        : "Invalid email or password.";
    case "email_already_registered":
      return isFr
        ? "Cette adresse a déjà un compte. Si vous n’avez plus accès à votre ancien mot de passe, demandez un lien."
        : "An account already uses this email. If you cannot use your previous password, request a link.";
    case "password_too_long":
      return isFr
        ? "Le mot de passe ne peut pas dépasser 128 caractères."
        : "Your password cannot exceed 128 characters.";
    case "password_too_short":
      return isFr
        ? "Le mot de passe doit contenir au moins 8 caractères."
        : "Password must be at least 8 characters long.";
    case "signups_disabled":
      return isFr
        ? "Les nouvelles inscriptions sont temporairement désactivées par l'administrateur."
        : "New signups are temporarily paused by the instance administrator.";
    case "invalid_token":
      return isFr
        ? "Le lien de vérification est invalide, expiré ou a déjà été utilisé."
        : "This verification link is invalid, expired, or has already been used.";
    default:
      return isFr
        ? "Une erreur d'authentification s'est produite."
        : "An authentication error occurred.";
  }
}

export default async function LoginPage({
  params,
  searchParams,
}: LoginPageProps) {
  const { locale } = await params;
  const { error, mode, verified, reset, info, next } = await searchParams;
  const safeLocale = isLocale(locale) ? locale : "en";
  const isFr = safeLocale === "fr";
  const isRegister = mode === "register";
  const errorMessage =
    googleMessage(error, safeLocale) ?? getLoginErrorMessage(error, isFr);
  const safeNext = authDestination(next, safeLocale);
  const suffix = safeNext ? `&next=${encodeURIComponent(safeNext)}` : "";
  const config = loadConfig();
  const oauthEnabled =
    !config.demoMode &&
    Boolean(config.contextOAuthClientId && config.contextOAuthClientSecret);
  const infoMessage =
    info === "account_deleted"
      ? isFr
        ? "Votre compte SilentDiff a été supprimé. Vos sessions sont fermées."
        : "Your SilentDiff account has been deleted. All your sessions have ended."
      : info === "sign_in_to_verify"
        ? isFr
          ? "Connectez-vous d'abord à votre compte pour finaliser la vérification de votre adresse email."
          : "Sign in to your account first to complete your email address verification."
        : null;
  const statusMessage =
    verified === "1"
      ? isFr
        ? "Votre adresse email a été vérifiée. Vous pouvez maintenant vous connecter."
        : "Your email address has been verified. You can now sign in."
      : reset === "1"
        ? isFr
          ? "Votre mot de passe a été mis à jour. Connectez-vous avec votre nouveau mot de passe."
          : "Your password has been updated. Sign in with your new password."
        : null;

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
            {isFr ? "Veille documentaire vérifiée" : "Verified document radar"}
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
              ? "Repérez ce qui change dans un tarif ou un contrat."
              : "See what changed in a price list or agreement."}
          </h2>
          <p style={{ color: "var(--text-secondary)", margin: 0 }}>
            {isFr
              ? "Ajoutez vos propres entreprises et URLs à suivre, consultez les diffs exacts et recevez des alertes claires par email."
              : "Add your own companies and URLs to watch, inspect exact diffs, and receive clear email alerts."}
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
            ? "Gratuit · 30 jours renouvelables · Open source Apache-2.0"
            : "Free · 30-day renewable monitoring · Open source Apache-2.0"}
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
            {isRegister
              ? isFr
                ? "Créer un compte"
                : "Create an account"
              : isFr
                ? "Connexion utilisateur"
                : "Sign in to SilentDiff"}
          </h1>
          <p
            style={{
              color: "var(--text-secondary)",
              margin: "0 0 24px",
              fontSize: "0.9375rem",
            }}
          >
            {isRegister || config.googleOAuth || oauthEnabled ? (
              <>
                {!isRegister &&
                  (isFr
                    ? "Votre première connexion via un autre service peut créer un compte. "
                    : "Your first sign-in through another service may create an account. ")}
                {isFr
                  ? "En créant un compte sur le service hébergé, vous acceptez les "
                  : "By creating an account on the hosted service, you agree to the "}
                <Link href={`/${safeLocale}/terms`}>
                  {isFr ? "conditions générales d’utilisation" : "terms of use"}
                </Link>
                .{" "}
                <Link href={`/${safeLocale}/privacy`}>
                  {isFr
                    ? "Comment nous utilisons vos données"
                    : "How we use your data"}
                </Link>
              </>
            ) : isFr ? (
              "Accédez à votre espace de veille documentaire personnel."
            ) : (
              "Access your personal document monitoring workspace."
            )}
          </p>

          {statusMessage ? (
            <div
              role="status"
              style={{
                padding: "12px 14px",
                marginBottom: 16,
                borderRadius: 10,
                background: "var(--bg-surface)",
                color: "var(--text-primary)",
                fontSize: "0.8125rem",
                lineHeight: 1.45,
                border: "1px solid var(--border-hairline)",
              }}
            >
              {statusMessage}
            </div>
          ) : null}

          {infoMessage ? (
            <div
              role="status"
              style={{
                padding: "12px 14px",
                marginBottom: 16,
                borderRadius: 10,
                background: "var(--accent-soft)",
                color: "var(--accent-text)",
                fontSize: "0.8125rem",
                lineHeight: 1.45,
                border: "1px solid var(--accent-border)",
              }}
            >
              {infoMessage}
            </div>
          ) : null}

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
              {[
                "invalid_credentials",
                "email_already_registered",
                "google_link_required",
              ].includes(error ?? "") && (
                <>
                  {" "}
                  <Link
                    href={`/${safeLocale}/forgot-password`}
                    style={{ textDecoration: "underline" }}
                  >
                    {isFr
                      ? "Créer ou réinitialiser mon mot de passe"
                      : "Set or reset my password"}
                  </Link>
                </>
              )}
            </div>
          ) : null}

          {config.demoMode && (
            <form
              method="post"
              action="/api/auth/demo-login"
              style={{ marginBottom: 14 }}
            >
              <input type="hidden" name="locale" value={safeLocale} />
              {safeNext && <input type="hidden" name="next" value={safeNext} />}
              <p className="notice-inline">
                {isFr
                  ? "Le compte de démonstration est partagé. Utilisez uniquement des adresses publiques. Les suivis et e-mails sont simulés."
                  : "This demo account is shared. Use public URLs only. Monitoring and emails are simulated."}
              </p>
              <button className="btn-pill btn-outline" type="submit">
                {isFr ? "Essayer la démo" : "Try the demo"}
              </button>
            </form>
          )}
          {config.googleOAuth && (
            <GoogleButton
              locale={safeLocale}
              mode={isRegister ? "register" : "login"}
              next={safeNext}
            />
          )}
          {oauthEnabled && (
            <>
              <a
                href={`/api/auth/context/start?locale=${safeLocale}${suffix}`}
                className="btn-pill btn-outline"
                style={{
                  width: "100%",
                  padding: "12px 18px",
                  marginBottom: 8,
                  gap: 10,
                }}
              >
                <img
                  src="/logos/context-dev.svg"
                  alt="Context.dev"
                  width={26}
                  height={18}
                  className="logo-invert-dark"
                  style={{ objectFit: "contain", display: "block" }}
                />
                <span>
                  {isFr
                    ? "Continuer avec Context.dev"
                    : "Sign in with Context.dev"}
                </span>
              </a>
              <p
                style={{
                  color: "var(--text-muted)",
                  fontSize: "0.75rem",
                  margin: "0 0 16px",
                  textAlign: "center",
                }}
              >
                {isFr
                  ? "Context.dev confirme votre identité. Les suivis utilisent les crédits de cette instance SilentDiff."
                  : "Context.dev confirms your identity. Monitoring uses this SilentDiff instance’s credits."}
              </p>
            </>
          )}
          {(oauthEnabled || config.googleOAuth) && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                margin: "16px 0",
                color: "var(--text-muted)",
                fontSize: "0.75rem",
              }}
            >
              <span
                style={{
                  flex: 1,
                  height: 1,
                  background: "var(--border-hairline)",
                }}
              />
              <span>
                {isFr
                  ? "ou par email et mot de passe"
                  : "or with email & password"}
              </span>
              <span
                style={{
                  flex: 1,
                  height: 1,
                  background: "var(--border-hairline)",
                }}
              />
            </div>
          )}
          <form method="post" action="/api/auth/request-link">
            <input type="hidden" name="locale" value={safeLocale} />
            <input
              type="hidden"
              name="mode"
              value={isRegister ? "register" : "login"}
            />
            {safeNext ? (
              <input type="hidden" name="next" value={safeNext} />
            ) : null}

            {isRegister ? (
              <>
                <label
                  htmlFor="login-name"
                  style={{
                    display: "block",
                    fontWeight: 600,
                    marginBottom: 6,
                    fontSize: "0.875rem",
                  }}
                >
                  {isFr ? "Nom d'affichage" : "Display name"}
                </label>
                <input
                  id="login-name"
                  name="displayName"
                  type="text"
                  required
                  placeholder={isFr ? "Votre nom" : "Your name"}
                  className="domain-input"
                  style={{ marginBottom: 12 }}
                />
              </>
            ) : null}

            <label
              htmlFor="login-email"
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
              id="login-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              className="domain-input"
              style={{ marginBottom: 12 }}
            />

            <label
              htmlFor="login-password"
              style={{
                display: "block",
                fontWeight: 600,
                marginBottom: 6,
                fontSize: "0.875rem",
              }}
            >
              {isFr ? "Mot de passe" : "Password"}
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              required
              minLength={8}
              maxLength={isRegister ? 128 : undefined}
              autoComplete={isRegister ? "new-password" : "current-password"}
              placeholder="••••••••"
              className="domain-input"
              style={{ marginBottom: 16 }}
            />

            <button
              type="submit"
              className="btn-pill btn-accent"
              style={{ width: "100%", padding: "12px 18px" }}
            >
              {isRegister
                ? isFr
                  ? "Créer mon compte →"
                  : "Create account →"
                : isFr
                  ? "Se connecter →"
                  : "Sign in →"}
            </button>
          </form>

          {!isRegister ? (
            <p
              style={{
                marginTop: 14,
                fontSize: "0.8125rem",
                textAlign: "center",
              }}
            >
              <Link
                href={`/${safeLocale}/forgot-password`}
                style={{ color: "var(--text-secondary)" }}
              >
                {isFr ? "Mot de passe oublié ?" : "Forgot your password?"}
              </Link>
            </p>
          ) : null}

          <p
            style={{
              marginTop: 18,
              fontSize: "0.875rem",
              color: "var(--text-secondary)",
              textAlign: "center",
            }}
          >
            {isRegister ? (
              <>
                {isFr ? "Déjà inscrit ?" : "Already have an account?"}{" "}
                <Link
                  href={`/${safeLocale}/login${suffix.replace("&", "?")}`}
                  style={{ fontWeight: 600 }}
                >
                  {isFr ? "Se connecter" : "Sign in"}
                </Link>
              </>
            ) : (
              <>
                {isFr ? "Pas encore de compte ?" : "New to SilentDiff?"}{" "}
                <Link
                  href={`/${safeLocale}/login?mode=register${suffix}`}
                  style={{ fontWeight: 600 }}
                >
                  {isFr ? "Créer un compte" : "Create an account"}
                </Link>
              </>
            )}
          </p>
          <LegalLinks locale={safeLocale} />
        </div>
      </section>
    </main>
  );
}
