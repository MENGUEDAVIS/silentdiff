import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ResponsiveNavigation } from "@/components/ResponsiveNavigation";
import { RadarLogo } from "@/components/RadarLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { requestSession } from "@/application/request-session";
import { cataloguePath } from "@/domain/discovery";
import { loadConfig, loadPublicConfig } from "@/config";
import { publicCatalogue } from "@/application/popular-catalogue";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { isLocale, MESSAGES } from "@/i18n/messages";

interface PageProps {
  params: Promise<{ locale: string }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const { appBaseUrl } = loadPublicConfig();
  const isFr = locale === "fr";
  const title = isFr
    ? "Catalogue public des entreprises"
    : "Public Companies Catalogue";
  const description = isFr
    ? "Parcourez les entreprises vérifiées sur SilentDiff et suivez leurs conditions d'utilisation, politiques de confidentialité et tarifs."
    : "Browse verified public companies on SilentDiff and follow their official terms of service, privacy policies, and pricing.";

  return {
    title,
    description,
    alternates: {
      canonical: `${appBaseUrl}/${locale}/companies`,
      languages: {
        en: `${appBaseUrl}/en/companies`,
        fr: `${appBaseUrl}/fr/companies`,
        "x-default": `${appBaseUrl}/en/companies`,
      },
    },
    openGraph: {
      title,
      description,
      url: `${appBaseUrl}/${locale}/companies`,
      siteName: "SilentDiff",
      locale: isFr ? "fr_FR" : "en_US",
      type: "website",
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function CompaniesCataloguePage({ params }: PageProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const msg = MESSAGES[locale];
  const config = loadConfig();
  const [session, companies] = await Promise.all([
    requestSession(config),
    publicCatalogue(config.demoMode ? null : getRuntimePostgresRepository()),
  ]);
  const destination = (next: string) =>
    session?.role === "user"
      ? next
      : `/${locale}/login?next=${encodeURIComponent(next)}`;
  const isFr = locale === "fr";
  const otherLocale = isFr ? "en" : "fr";

  return (
    <div lang={locale}>
      <header className="site-header">
        <div className="container header-inner">
          <Link href={`/${locale}`} className="brand">
            <RadarLogo />
            <span>SilentDiff</span>
          </Link>
          <ResponsiveNavigation locale={locale}>
            <nav className="nav-links" aria-label="Primary">
              <Link href={`/${locale}/companies`}>{msg.nav.explore}</Link>
              <Link href={`/${locale}#how-it-works`}>{msg.nav.howItWorks}</Link>
              <Link href={`/${locale}/docs`}>{msg.nav.docs}</Link>
              <a
                href="https://github.com/MENGUEDAVIS/silentdiff"
                target="_blank"
                rel="noreferrer"
              >
                {msg.nav.github}
              </a>
            </nav>
            <div className="header-actions">
              <a
                href={`/${otherLocale}/companies`}
                className="btn-pill btn-outline mono"
              >
                {otherLocale.toUpperCase()}
              </a>
              <ThemeToggle locale={locale} />
              <Link
                href={
                  session
                    ? `/${locale}/${session.role === "instance_admin" ? "admin" : "app"}`
                    : `/${locale}/login`
                }
                className="btn-pill btn-ink"
              >
                {session
                  ? isFr
                    ? "Mon espace"
                    : "Dashboard"
                  : msg.nav.startFree}
              </Link>
            </div>
          </ResponsiveNavigation>
        </div>
      </header>

      <main className="container public-inner-page">
        <div
          style={{
            fontSize: "0.75rem",
            fontWeight: 700,
            textTransform: "uppercase",
            color: "var(--accent-text)",
            marginBottom: 8,
          }}
        >
          {isFr ? "Catalogue public" : "Public catalogue"}
        </div>
        <h1
          style={{
            margin: "0 0 10px",
            fontSize: "2.125rem",
            letterSpacing: "-0.025em",
          }}
        >
          {isFr
            ? "Sites et applications du catalogue partagé"
            : "Sites and apps in the shared catalogue"}
        </h1>
        <p
          style={{
            margin: "0 0 28px",
            color: "var(--text-secondary)",
            maxWidth: 640,
          }}
        >
          {isFr
            ? "Sources publiques officielles vérifiées. Aucun partenariat officiel n'est impliqué avec les entreprises listées."
            : "Verified official public sources. Monitoring public documents does not imply any official partnership with listed companies."}
        </p>

        <div style={{ borderTop: "1px solid var(--border-default)" }}>
          {companies.map((company) => (
            <div
              key={company.slug}
              className="catalogue-row"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 20,
                padding: "20px 0",
                borderBottom: "1px solid var(--border-hairline)",
                flexWrap: "wrap",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  minWidth: 0,
                }}
              >
                {company.logoUrl === "/logo.png" ? (
                  <span aria-hidden="true" className="badge badge-blue">
                    {company.name.slice(0, 2).toUpperCase()}
                  </span>
                ) : (
                  <img
                    src={company.logoUrl}
                    alt={company.name}
                    width={28}
                    height={28}
                    style={{ objectFit: "contain" }}
                    className={
                      company.invertInDark ? "logo-invert-dark" : undefined
                    }
                  />
                )}
                <div>
                  <strong>{company.name}</strong>
                  <div
                    className="mono"
                    style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}
                  >
                    {company.domain}
                  </div>
                </div>
              </div>

              <div
                style={{
                  flex: "1 1 240px",
                  minWidth: 0,
                  fontSize: "0.875rem",
                  color: "var(--text-secondary)",
                }}
              >
                {company.documents.map((d) => d.title).join(", ")}
              </div>

              <Link
                href={destination(
                  cataloguePath(
                    locale,
                    company.domain,
                    company.documents.map((document) => document.category),
                  ),
                )}
                className="btn-pill btn-outline"
                style={{ padding: "7px 14px", fontSize: "0.8125rem" }}
              >
                {isFr ? "Suivre ces sources" : "Follow sources"}
              </Link>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
