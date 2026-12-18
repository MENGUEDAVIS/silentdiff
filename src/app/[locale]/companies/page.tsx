import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CompanyLogo } from "@/components/CompanyLogo";
import { PrimaryNav } from "@/components/PrimaryNav";
import { PublicFooter } from "@/components/LegalLinks";
import { ResponsiveNavigation } from "@/components/ResponsiveNavigation";
import { RadarLogo } from "@/components/RadarLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { requestSession } from "@/application/request-session";
import { cataloguePath, catalogueRegion } from "@/domain/discovery";
import { publicMetadata } from "@/app/public-metadata";
import { loadConfig } from "@/config";
import { publicCatalogue } from "@/application/popular-catalogue";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { isLocale, MESSAGES } from "@/i18n/messages";

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ region?: string | string[] }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const isFr = locale === "fr";
  const title = isFr
    ? "Catalogue public des entreprises"
    : "Public Companies Catalogue";
  const description = isFr
    ? "Parcourez les entreprises vérifiées sur SilentDiff et suivez leurs conditions d'utilisation, politiques de confidentialité et tarifs."
    : "Browse verified public companies on SilentDiff and follow their official terms of service, privacy policies, and pricing.";

  return publicMetadata({ locale, path: "/companies", title, description });
}

export default async function CompaniesCataloguePage({
  params,
  searchParams,
}: PageProps) {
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
  const names = new Intl.DisplayNames([locale], { type: "region" });
  const regions = new Set(
    companies.flatMap((company) => company.documents.map((doc) => doc.region)),
  );
  const countries = new Set(
    [...regions].filter((code) => /^[A-Z]{2}$/.test(code)),
  );
  const options = [...countries]
    .map((code) => ({ code, label: names.of(code) ?? code }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));
  const region = catalogueRegion((await searchParams).region);
  const selected = regions.has(region) ? region : "";
  const shown = selected
    ? companies
        .map((company) => ({
          ...company,
          documents: company.documents.filter((doc) => doc.region === selected),
        }))
        .filter((company) => company.documents.length)
    : companies;

  return (
    <div lang={locale}>
      <header className="site-header">
        <div className="container header-inner">
          <Link href={`/${locale}`} className="brand">
            <RadarLogo />
            <span>SilentDiff</span>
          </Link>
          <ResponsiveNavigation locale={locale}>
            <PrimaryNav
              locale={locale}
              beforeYouAgree={config.flags.enableBeforeYouAgree}
            />
            <div className="header-actions">
              <a
                href={`/${otherLocale}/companies${selected ? `?region=${encodeURIComponent(selected)}` : ""}`}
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

        <form
          method="get"
          style={{
            display: "flex",
            gap: 12,
            alignItems: "center",
            flexWrap: "wrap",
            marginBottom: 20,
          }}
        >
          <label htmlFor="region">
            {isFr ? "Pays du document" : "Document region"}
          </label>
          <select
            id="region"
            name="region"
            className="domain-input"
            style={{ maxWidth: 260 }}
            defaultValue={selected}
          >
            <option value="">
              {isFr ? "Tous les documents" : "All documents"}
            </option>
            <option value="Global">
              {isFr ? "Portée mondiale" : "Global"}
            </option>
            {regions.has("Other regions") && (
              <option value="Other regions">
                {isFr ? "Autres régions" : "Other regions"}
              </option>
            )}
            {options.map(({ code, label }) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
          <button className="btn-pill btn-outline" type="submit">
            {isFr ? "Filtrer" : "Filter"}
          </button>
        </form>
        <div style={{ borderTop: "1px solid var(--border-default)" }}>
          {config.flags.enableBeforeYouAgree && !selected ? (
            <div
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
              <div>
                <strong>Atelier Lumen</strong>
                <div
                  className="mono"
                  style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}
                >
                  atelier-lumen.example
                  {" · "}
                  {isFr ? "Exemple fictif" : "Fictional example"}
                </div>
              </div>
              <Link
                href={`/${locale}/before-you-agree/atelier-lumen`}
                className="btn-pill btn-outline"
                style={{ padding: "7px 14px", fontSize: "0.8125rem" }}
              >
                {isFr ? "Voir les conditions" : "Review terms"}
              </Link>
            </div>
          ) : null}
          {shown.map((company) => (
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
                <CompanyLogo icon={company} name={company.name} size={28} />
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
                {company.documents.map((d, index) => (
                  <span key={d.id}>
                    {index > 0 && " · "}
                    <bdi lang={d.locale}>{d.title}</bdi>
                    {!selected &&
                      countries.has(d.region) &&
                      !d.title.endsWith(`(${d.region})`) &&
                      ` (${names.of(d.region)})`}
                  </span>
                ))}
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {config.flags.enableBeforeYouAgree ? (
                  <Link
                    href={`/${locale}/before-you-agree/${company.slug}`}
                    className="btn-pill btn-outline"
                    style={{ padding: "7px 14px", fontSize: "0.8125rem" }}
                  >
                    {isFr ? "Voir les conditions" : "Review terms"}
                  </Link>
                ) : null}
                <Link
                  href={destination(
                    cataloguePath(
                      locale,
                      company.domain,
                      company.documents.map((document) => document.category),
                      [],
                      selected,
                    ),
                  )}
                  className="btn-pill btn-outline"
                  style={{ padding: "7px 14px", fontSize: "0.8125rem" }}
                >
                  {isFr ? "Suivre ces sources" : "Follow sources"}
                </Link>
              </div>
            </div>
          ))}
        </div>
      </main>
      <PublicFooter locale={locale} />
    </div>
  );
}
