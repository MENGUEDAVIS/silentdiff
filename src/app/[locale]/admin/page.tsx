import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import { RadarLogo } from "@/components/RadarLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { loadConfig } from "@/config";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import { isLocale } from "@/i18n/messages";

export const metadata = {
  robots: { index: false, follow: false },
};

interface AdminPageProps {
  params: Promise<{ locale: string }>;
}

export default async function InstanceAdminPage({ params }: AdminPageProps) {
  const { locale } = await params;
  const safeLocale = isLocale(locale) ? locale : "en";
  const isFr = safeLocale === "fr";
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const config = loadConfig();
  const session = verifySessionToken(
    rawToken,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );

  // Strict RBAC: must be authenticated AND have role === "instance_admin"
  if (!session || session.role !== "instance_admin") {
    redirect(`/${safeLocale}/login`);
  }

  return (
    <div className="app-shell" lang={safeLocale}>
      <aside className="app-sidebar" aria-label="Admin navigation">
        <Link href={`/${safeLocale}/admin`} className="brand" style={{ padding: "0 8px" }}>
          <RadarLogo />
          <span>Control Center</span>
        </Link>

        <nav className="app-nav">
          <Link href={`/${safeLocale}/admin`} aria-current="page">
            {isFr ? "Opérations & Crédits" : "Operations & Credits"}
          </Link>
          <a href="#monitors">{isFr ? "Moniteurs globaux" : "Global monitors"}</a>
          <a href="#sources">{isFr ? "Registre des sources" : "Source registry"}</a>
          <a href="#providers">{isFr ? "Context.dev & Bedrock" : "Context.dev & Bedrock"}</a>
          <Link href={`/${safeLocale}/app`}>
            {isFr ? "← Vue utilisateur" : "← User workspace"}
          </Link>
        </nav>

        <div style={{ marginTop: "auto", paddingTop: 14, borderTop: "1px solid var(--border-hairline)", fontSize: "0.8125rem", color: "var(--text-muted)" }}>
          <span className="badge badge-warn" style={{ marginBottom: 6 }}>instance_admin</span>
          <div style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: 6 }}>
            {session.email}
          </div>
          <form method="post" action="/api/auth/logout">
            <button type="submit" className="btn-pill btn-outline" style={{ padding: "5px 12px", fontSize: "0.75rem" }}>
              {isFr ? "Déconnexion" : "Sign out"}
            </button>
          </form>
        </div>
      </aside>

      <div>
        <header className="app-topbar">
          <strong>{isFr ? "SilentDiff Control Center (Administration)" : "SilentDiff Control Center (Admin)"}</strong>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <ThemeToggle locale={safeLocale} />
            <span className={`badge ${config.flags.enableGlobalKillSwitch ? "badge-err" : "badge-ok"}`}>
              {config.flags.enableGlobalKillSwitch
                ? isFr ? "Kill switch ACTIF" : "Kill switch ACTIVE"
                : isFr ? "Surveillance opérationnelle" : "Monitoring operational"}
            </span>
          </div>
        </header>

        <main className="app-content">
          <div className="kpi-strip">
            <div className="kpi-cell">
              <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                {isFr ? "Plafond mensuel Context.dev" : "Monthly Credit Cap"}
              </div>
              <div className="mono" style={{ fontSize: "1.375rem", fontWeight: 700 }}>
                {config.contextDevMonthlyCreditCap.toLocaleString()}
              </div>
            </div>
            <div className="kpi-cell">
              <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                {isFr ? "Plafond moniteurs actifs" : "Active Monitor Cap"}
              </div>
              <div className="mono" style={{ fontSize: "1.375rem", fontWeight: 700 }}>
                {config.contextDevMaxActiveMonitors}
              </div>
            </div>
            <div className="kpi-cell">
              <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                {isFr ? "Fournisseur IA actif" : "Active AI Provider"}
              </div>
              <div className="mono" style={{ fontSize: "1.125rem", fontWeight: 700, marginTop: 4, color: "var(--accent-text)" }}>
                {config.aiProvider}
              </div>
            </div>
            <div className="kpi-cell">
              <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                {isFr ? "Sources catalogue" : "Catalogue Companies"}
              </div>
              <div className="mono" style={{ fontSize: "1.375rem", fontWeight: 700 }}>
                {PUBLIC_CATALOGUE_COMPANIES.length}
              </div>
            </div>
          </div>

          <section id="providers" style={{ marginBottom: 32 }}>
            <h2 style={{ fontSize: "1.125rem", margin: "0 0 10px" }}>
              {isFr ? "Connexions fournisseurs & garde-fous de coûts" : "Provider connections & cost guardrails"}
            </h2>
            <div style={{ borderTop: "1px solid var(--border-default)" }}>
              <div style={{ padding: "14px 0", borderBottom: "1px solid var(--border-hairline)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <strong>Context.dev Monitoring API</strong>
                  <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                    {isFr
                      ? "Alertes de seuils configurées à 50 %, 80 % et 95 %. Fail-closed si budget inconnu."
                      : "Threshold alerts configured at 50%, 80%, and 95%. Fails closed on unknown budget state."}
                  </div>
                </div>
                <span className={`badge ${config.contextDevApiKey ? "badge-ok" : "badge-warn"}`}>
                  {config.contextDevApiKey ? "API Key configured" : "Not configured"}
                </span>
              </div>

              <div style={{ padding: "14px 0", borderBottom: "1px solid var(--border-hairline)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <strong>AI Explanation Layer ({config.aiProvider})</strong>
                  <div className="mono" style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                    model: {config.aiModel ?? "default"} · region: {config.awsRegion ?? "n/a"}
                  </div>
                </div>
                <span className={`badge ${config.awsBearerTokenBedrock || config.anthropicApiKey || config.openaiApiKey ? "badge-ok" : "badge-blue"}`}>
                  {config.aiProvider === "disabled" ? "Disabled" : "Ready"}
                </span>
              </div>
            </div>
          </section>

          <section id="sources">
            <h2 style={{ fontSize: "1.125rem", margin: "0 0 10px" }}>
              {isFr ? "Registre global des sources vérifiées" : "Global verified source registry"}
            </h2>
            <div style={{ borderTop: "1px solid var(--border-default)" }}>
              {PUBLIC_CATALOGUE_COMPANIES.map((c) => (
                <div
                  key={c.slug}
                  style={{
                    padding: "12px 0",
                    borderBottom: "1px solid var(--border-hairline)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <div>
                    <strong>{c.name}</strong>{" "}
                    <span className="mono" style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                      ({c.domain})
                    </span>
                  </div>
                  <span className="badge badge-ok">{c.documents.length} verified URLs</span>
                </div>
              ))}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
