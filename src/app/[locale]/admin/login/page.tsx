import { RadarLogo } from "@/components/RadarLogo";
import { isLocale } from "@/i18n/messages";

export const metadata = {
  robots: { index: false, follow: false },
};

interface AdminLoginProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function AdminLoginPage({ params, searchParams }: AdminLoginProps) {
  const { locale } = await params;
  const { error } = await searchParams;
  const safeLocale = isLocale(locale) ? locale : "en";
  const isFr = safeLocale === "fr";

  return (
    <main className="container" style={{ maxWidth: 440, padding: "80px 24px" }}>
      <div className="brand" style={{ marginBottom: 24 }}>
        <RadarLogo />
        <span>SilentDiff Control Center</span>
      </div>
      <h1 style={{ margin: "0 0 8px", fontSize: "1.5rem" }}>
        {isFr ? "Accès administrateur d'instance" : "Instance Administrator Sign In"}
      </h1>
      <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem", margin: "0 0 24px" }}>
        {isFr
          ? "Route privée réservée à l'opérateur de l'instance. Non exposée dans la navigation publique."
          : "Private operator route. Never exposed in public navigation."}
      </p>

      {error === "invalid_key" ? (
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
            ? "Clé d'opérateur invalide. Vérifiez ADMIN_ACCESS_KEY."
            : "Invalid operator access key. Check ADMIN_ACCESS_KEY."}
        </div>
      ) : null}

      <form method="post" action="/api/auth/demo-login">
        <input type="hidden" name="locale" value={safeLocale} />
        <input type="hidden" name="role" value="instance_admin" />
        <label htmlFor="admin-secret" style={{ display: "block", fontWeight: 600, fontSize: "0.875rem", marginBottom: 6 }}>
          {isFr ? "Clé d'opérateur (ADMIN_ACCESS_KEY)" : "Operator Access Key (ADMIN_ACCESS_KEY)"}
        </label>
        <input
          id="admin-secret"
          name="adminKey"
          type="password"
          required
          placeholder="••••••••••••"
          className="domain-input"
          style={{ marginBottom: 14 }}
        />
        <button type="submit" className="btn-pill btn-ink" style={{ width: "100%", padding: "12px 18px" }}>
          {isFr ? "Ouvrir le Control Center →" : "Sign in to Control Center →"}
        </button>
      </form>
    </main>
  );
}
