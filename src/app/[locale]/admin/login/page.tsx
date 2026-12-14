import type { Metadata } from "next";
import { RadarLogo } from "@/components/RadarLogo";
import { isLocale } from "@/i18n/messages";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title:
      locale === "fr" ? "Connexion Administrateur" : "Administrator Sign In",
    robots: { index: false, follow: false },
  };
}

interface AdminLoginProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function AdminLoginPage({
  params,
  searchParams,
}: AdminLoginProps) {
  const { locale } = await params;
  const { error } = await searchParams;
  const safeLocale = isLocale(locale) ? locale : "en";
  const isFr = safeLocale === "fr";

  return (
    <main className="container admin-login-page" style={{ maxWidth: 440 }}>
      <div className="brand" style={{ marginBottom: 24 }}>
        <RadarLogo />
        <span>SilentDiff Control Center</span>
      </div>
      <h1 style={{ margin: "0 0 8px", fontSize: "1.5rem" }}>
        {isFr ? "Connexion Administrateur" : "Instance Administrator Sign In"}
      </h1>
      <p
        style={{
          color: "var(--text-secondary)",
          fontSize: "0.875rem",
          margin: "0 0 24px",
        }}
      >
        {isFr
          ? "Accès réservé à la table des administrateurs. Séparé des comptes utilisateurs standards."
          : "Restricted to the dedicated admins table. Strictly isolated from standard user accounts."}
      </p>

      {error ? (
        <div
          role="alert"
          style={{
            padding: "12px 14px",
            marginBottom: 16,
            borderRadius: 10,
            background: "var(--err-bg)",
            color: "var(--err-text)",
            fontSize: "0.8125rem",
            border: "1px solid currentColor",
          }}
        >
          {isFr
            ? "Email ou mot de passe administrateur invalide."
            : "Invalid administrator email or password."}
        </div>
      ) : null}

      <form method="post" action="/api/auth/admin-login">
        <input type="hidden" name="locale" value={safeLocale} />
        <label
          htmlFor="admin-email"
          style={{
            display: "block",
            fontWeight: 600,
            fontSize: "0.875rem",
            marginBottom: 6,
          }}
        >
          {isFr ? "Email administrateur" : "Administrator email"}
        </label>
        <input
          id="admin-email"
          name="email"
          type="email"
          required
          autoComplete="username"
          placeholder="admin@example.com"
          className="domain-input"
          style={{ marginBottom: 14 }}
        />

        <label
          htmlFor="admin-password"
          style={{
            display: "block",
            fontWeight: 600,
            fontSize: "0.875rem",
            marginBottom: 6,
          }}
        >
          {isFr ? "Mot de passe" : "Password"}
        </label>
        <input
          id="admin-password"
          name="password"
          type="password"
          required
          autoComplete="current-password"
          placeholder="••••••••••••"
          className="domain-input"
          style={{ marginBottom: 18 }}
        />

        <button
          type="submit"
          className="btn-pill btn-ink"
          style={{ width: "100%", padding: "12px 18px" }}
        >
          {isFr ? "Ouvrir le Control Center →" : "Sign in to Control Center →"}
        </button>
      </form>
    </main>
  );
}
