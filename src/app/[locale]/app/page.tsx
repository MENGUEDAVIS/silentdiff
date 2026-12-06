import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import { listSubscriptionsForUser } from "@/application/subscriptions-store";
import { RadarLogo } from "@/components/RadarLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { loadConfig } from "@/config";
import { isLocale } from "@/i18n/messages";

export const metadata = {
  robots: { index: false, follow: false },
};

interface AppPageProps {
  params: Promise<{ locale: string }>;
}

export default async function AuthenticatedWorkspacePage({ params }: AppPageProps) {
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

  if (!session) {
    redirect(`/${safeLocale}/login`);
  }

  const subscriptions = listSubscriptionsForUser(session.userId);

  return (
    <div className="app-shell" lang={safeLocale}>
      <aside className="app-sidebar" aria-label="Workspace navigation">
        <Link href={`/${safeLocale}/app`} className="brand" style={{ padding: "0 8px" }}>
          <RadarLogo />
          <span>SilentDiff</span>
        </Link>

        <nav className="app-nav">
          <Link href={`/${safeLocale}/app`} aria-current="page">
            {isFr ? "Vue d'ensemble" : "Overview"}
          </Link>
          <a href="#companies">{isFr ? "Entreprises suivies" : "Followed companies"}</a>
          <a href="#documents">{isFr ? "Documents surveillés" : "Monitored documents"}</a>
          <a href="#changes">{isFr ? "Changements récents" : "Recent changes"}</a>
          <a href="#settings">{isFr ? "Paramètres & Context.dev" : "Settings & Context.dev"}</a>
        </nav>

        <div style={{ marginTop: "auto", paddingTop: 14, borderTop: "1px solid var(--border-hairline)", fontSize: "0.8125rem", color: "var(--text-muted)" }}>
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
          <strong>{isFr ? "Vue d'ensemble de votre espace" : "Workspace Overview"}</strong>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <ThemeToggle locale={safeLocale} />
            <Link href={`/${safeLocale}`} className="btn-pill btn-accent" style={{ padding: "7px 14px", fontSize: "0.8125rem" }}>
              {isFr ? "+ Suivre une entreprise" : "+ Follow a company"}
            </Link>
          </div>
        </header>

        <main className="app-content">
          <div className="kpi-strip">
            <div className="kpi-cell">
              <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                {isFr ? "Suivis actifs" : "Active monitors"}
              </div>
              <div style={{ fontSize: "1.5rem", fontWeight: 700 }}>{subscriptions.length}</div>
            </div>
            <div className="kpi-cell">
              <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                {isFr ? "Changements récents" : "Recent changes"}
              </div>
              <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--accent-text)" }}>1</div>
            </div>
            <div className="kpi-cell">
              <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                {isFr ? "Expire bientôt" : "Expiring soon"}
              </div>
              <div style={{ fontSize: "1.5rem", fontWeight: 700 }}>1</div>
            </div>
            <div className="kpi-cell">
              <div style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                {isFr ? "Mode" : "Mode"}
              </div>
              <div style={{ fontSize: "1rem", fontWeight: 600, marginTop: 6 }}>
                {config.demoMode ? (isFr ? "Simulation locale" : "Local simulation") : "Live"}
              </div>
            </div>
          </div>

          <h2 id="changes" style={{ fontSize: "1.125rem", margin: "0 0 12px" }}>
            {isFr ? "Changements récents et sources suivies" : "Recent changes & followed sources"}
          </h2>

          <div id="documents" style={{ borderTop: "1px solid var(--border-default)" }}>
            {subscriptions.map((sub) => (
              <div
                key={sub.id}
                style={{
                  padding: "18px 0",
                  borderBottom: "1px solid var(--border-hairline)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 14,
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <strong>
                    {sub.companyName}, {sub.documentTitle}
                  </strong>{" "}
                  {sub.isSimulated && <span className="badge badge-blue">Simulation</span>}
                  <div style={{ fontSize: "0.8125rem", color: "var(--text-muted)" }}>
                    {sub.sourceUrl} · {isFr ? "Fin le" : "Ends"} {sub.expiresAt}
                  </div>
                </div>
                <Link
                  href={`/${safeLocale}/app/changes/northstar-pricing-v2`}
                  className="btn-pill btn-outline"
                  style={{ padding: "6px 14px", fontSize: "0.8125rem" }}
                >
                  {isFr ? "Inspecter le diff →" : "Inspect change & diff →"}
                </Link>
              </div>
            ))}
          </div>

          <section id="settings" style={{ marginTop: 32, paddingTop: 24, borderTop: "1px solid var(--border-default)" }}>
            <h2 style={{ fontSize: "1.125rem", margin: "0 0 8px" }}>
              {isFr ? "Connecter Context.dev & Clés IA (BYOK)" : "Connect Context.dev & AI Keys (BYOK)"}
            </h2>
            <p style={{ color: "var(--text-secondary)", fontSize: "0.9375rem", margin: "0 0 14px" }}>
              {isFr
                ? "Connectez votre compte Context.dev pour créer vos propres moniteurs ou configurez vos clés IA (Claude, OpenAI, Gemini, Grok ou AWS Bedrock) en auto-hébergement."
                : "Connect your Context.dev account to run monitors under your own quota, or configure your AI provider (Claude, OpenAI, Gemini, Grok, or AWS Bedrock) when self-hosting."}
            </p>
            <Link href={`/${safeLocale}/docs`} className="btn-pill btn-outline">
              {isFr ? "Voir la configuration BYOK →" : "Open BYOK configuration guide →"}
            </Link>
          </section>
        </main>
      </div>
    </div>
  );
}
