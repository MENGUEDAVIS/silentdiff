import { observatoryPath } from "@/domain/observatory-path";
import { FootprintLink } from "@/components/FootprintLink";
import type { Metadata } from "next";
import { requestSession } from "@/application/request-session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SilentTips } from "@/components/SilentTips";
import { EditorialShowcase } from "@/components/EditorialShowcase";
import { PrimaryNav } from "@/components/PrimaryNav";
import { HeroTicker } from "@/components/HeroTicker";
import { PublicFooter } from "@/components/LegalLinks";
import { RadarDiscovery } from "@/components/RadarDiscovery";
import { ResponsiveNavigation } from "@/components/ResponsiveNavigation";
import { RadarLogo } from "@/components/RadarLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { publicMetadata } from "@/app/public-metadata";
import { loadConfig } from "@/config";
import { searchCatalogue } from "@/application/popular-catalogue";
import { savedCandidates } from "@/application/saved-candidates";
import { getRuntimePostgresRepository } from "@/db/runtime";
import {
  discoveryCategories,
  cataloguePath,
  catalogueRegion,
  directPath,
  catalogueSelection,
} from "@/domain/discovery";
import { authDestination } from "@/application/auth-destination";
import { isLocale, MESSAGES, type Locale } from "@/i18n/messages";
import { formatMoney } from "@/i18n/before-you-agree";
import { sheetCopy } from "@/i18n/before-you-agree-sheet";
import { atelierReport } from "@/application/before-you-agree-corpus";
import { ReadingProof } from "./before-you-agree/ReadingProof";
import { readingEntry } from "@/i18n/before-you-agree-entry";
import reading from "./before-you-agree/entry.module.css";

interface PageProps {
  searchParams: Promise<{
    company?: string;
    direct?: string;
    categories?: string;
    selected?: string;
    region?: string;
    verification?: string;
  }>;
  params: Promise<{ locale: string }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const { title, description } = MESSAGES[locale].seo;
  return publicMetadata({ locale, path: "", title, description });
}

function ReadingPromo({ locale }: { locale: Locale }) {
  const report = atelierReport(locale, "lumen-plus");
  const price = report.answers.find((answer) => answer.questionId === "price");
  const charge = price?.evidence.find(
    (item) => item.clauseId === "price.billed",
  );
  const entry = readingEntry[locale];
  const value =
    price?.presentation === "conclusion" && price.value?.kind === "price"
      ? price.value
      : null;
  const example =
    charge &&
    value &&
    value.displayed.period === "month" &&
    value.billed.period === "year" &&
    value.billed.cadence === "once" ? (
      <ReadingProof
        name={report.publisherName}
        label={sheetCopy(locale).example}
        display={entry.display}
        charge={entry.charge}
        monthly={formatMoney(
          value.displayed.amount,
          value.displayed.currency,
          locale,
        )}
        yearly={formatMoney(value.billed.amount, value.billed.currency, locale)}
        excerpt={charge.excerpt}
      />
    ) : null;
  return (
    <section className={reading.home} aria-labelledby="reading-promo">
      <div className="container">
        <div>
          <strong>{MESSAGES[locale].nav.beforeYouAgree}</strong>
          <h2 id="reading-promo">{entry.home}</h2>
          <p>{entry.homeLead}</p>
          <Link href={`/${locale}/before-you-agree`} className="btn-pill">
            {entry.homeAction}
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M4 12h16m-7-7 7 7-7 7"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </Link>
        </div>
        {example}
      </div>
    </section>
  );
}

export default async function LocalizedHomePage({
  params,
  searchParams,
}: PageProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const msg = MESSAGES[locale];
  const otherLocale = locale === "en" ? "fr" : "en";

  const config = loadConfig();
  const session = await requestSession(config, { checkAccount: true });
  const query = await searchParams;
  const categories = discoveryCategories(query.categories, 3);
  const selected = catalogueSelection(query.selected);
  const region = catalogueRegion(query.region);
  const direct = query.direct === "1";
  const domain =
    !direct && typeof query.company === "string"
      ? query.company.trim().toLowerCase()
      : "";
  const initialDomain =
    domain && authDestination(cataloguePath(locale, domain, categories), locale)
      ? domain
      : "";
  const repository =
    initialDomain && !config.demoMode ? getRuntimePostgresRepository() : null;
  const catalogue = initialDomain
    ? await searchCatalogue(repository, initialDomain, categories)
    : null;
  const initialResults =
    catalogue?.candidates.filter((doc) => !region || doc.region === region) ??
    [];
  if (catalogue && session?.role === "user" && selected.length && !region) {
    const saved = await savedCandidates(repository, initialDomain, categories);
    for (const doc of saved) {
      if (
        selected.includes(doc.id) &&
        !catalogue.paused.has(doc.officialUrl) &&
        !initialResults.some((other) => other.officialUrl === doc.officialUrl)
      )
        initialResults.push(doc);
    }
  }
  const resume = (language: "fr" | "en") =>
    direct
      ? directPath(language)
      : initialDomain
        ? cataloguePath(language, initialDomain, categories, selected, region)
        : `/${language}`;
  const login =
    direct || initialDomain
      ? `/${locale}/login?next=${encodeURIComponent(resume(locale))}`
      : `/${locale}/login`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "SilentDiff",
    applicationCategory: "WebApplication",
    operatingSystem: "Web",
    description: msg.seo.description,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  };

  return (
    <div lang={locale}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <header className="site-header">
        <div className="container header-inner">
          <Link href={`/${locale}`} className="brand">
            <RadarLogo />
            <span>SilentDiff</span>
          </Link>

          {/* Public navigation: strictly NO Dashboard link for unauthenticated visitors */}
          <ResponsiveNavigation locale={locale}>
            <PrimaryNav
              locale={locale}
              beforeYouAgree={config.flags.enableBeforeYouAgree}
            />

            <div className="header-actions">
              <a
                href={resume(otherLocale)}
                className="btn-pill btn-outline mono"
              >
                {otherLocale.toUpperCase()}
              </a>
              <ThemeToggle locale={locale} />
              {session ? (
                <Link
                  href={
                    session.role === "instance_admin"
                      ? `/${locale}/admin`
                      : `/${locale}/app`
                  }
                  className="btn-pill btn-accent"
                >
                  {session.role === "instance_admin"
                    ? locale === "fr"
                      ? "Administration →"
                      : "Control Center →"
                    : locale === "fr"
                      ? "Tableau de bord →"
                      : "Dashboard →"}
                </Link>
              ) : (
                <>
                  <Link href={login} className="btn-pill btn-outline">
                    {msg.nav.login}
                  </Link>
                  <Link href={login} className="btn-pill btn-ink">
                    {msg.nav.startFree}
                  </Link>
                </>
              )}
            </div>
          </ResponsiveNavigation>
        </div>
      </header>

      <main>
        <section className="hero" id="explore">
          <div className="radar-backdrop" aria-hidden="true">
            <div className="radar-ring r1" />
            <div className="radar-ring r2" />
            <div className="radar-ring r3" />
            <div className="radar-beam" />
          </div>
          <div className="container">
            <span className="eyebrow">
              <span className="signal-dot" aria-hidden="true" />
              {msg.hero.eyebrow}
            </span>
            <h1>
              {msg.hero.titleStart}
              <span className="accent">{msg.hero.titleAccent}</span>
            </h1>
            <p>
              {locale === "fr" ? (
                <>
                  Suivez les <HeroTicker locale="fr" /> des services que vous
                  utilisez. Comparez les versions dès qu’un changement est
                  détecté.
                </>
              ) : (
                <>
                  Track the <HeroTicker locale="en" /> of services you use.
                  Compare versions when a change is detected.
                </>
              )}
            </p>
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                gap: "0 16px",
                alignItems: "center",
                flexWrap: "wrap",
              }}
            >
              <FootprintLink locale={locale} />
              <a
                href={observatoryPath(locale)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  minHeight: 44,
                  fontWeight: 600,
                }}
              >
                {locale === "fr"
                  ? "Observatoire du Cameroun"
                  : "Cameroon observatory"}{" "}
                →
              </a>
            </div>
            <RadarDiscovery
              key={resume(locale)}
              locale={locale}
              demo={config.demoMode}
              role={session?.role}
              emailAlertsEnabled={
                session && "emailAlertsEnabled" in session
                  ? session.emailAlertsEnabled
                  : false
              }
              initialDomain={initialDomain || "stripe.com"}
              initialDirect={direct}
              initialCategories={categories}
              initialResults={initialResults}
              initialSelection={selected}
              initialRegion={region}
              verificationPending={Boolean(query.verification)}
            />
          </div>
        </section>

        {config.flags.enableBeforeYouAgree ? (
          <ReadingPromo locale={locale} />
        ) : null}

        <section className="section">
          <div className="container">
            <div
              style={{
                fontSize: "0.75rem",
                fontWeight: 700,
                textTransform: "uppercase",
                color: "var(--accent-text)",
                marginBottom: 8,
              }}
            >
              {locale === "fr"
                ? "Exemple de changement détecté"
                : "Sample change"}
            </div>
            <h2
              style={{
                margin: 0,
                fontSize: "1.875rem",
                letterSpacing: "-0.025em",
              }}
            >
              {locale === "fr"
                ? "Le prix passe de 9 à 19 $. Et les crédits inutilisés ?"
                : "The price went from $9 to $19. What happened to unused credits?"}
            </h2>
            <EditorialShowcase locale={locale} />
            <SilentTips
              locale={locale}
              readingEnabled={config.flags.enableBeforeYouAgree}
              workspace={session?.role === "user"}
            />
          </div>
        </section>

        <section className="section section-surface" id="how-it-works">
          <div className="container">
            <div
              style={{
                fontSize: "0.75rem",
                fontWeight: 700,
                textTransform: "uppercase",
                color: "var(--accent-text)",
                marginBottom: 8,
              }}
            >
              {msg.features.kicker}
            </div>
            <h2
              style={{
                margin: 0,
                fontSize: "1.875rem",
                letterSpacing: "-0.025em",
              }}
            >
              {msg.features.title}
            </h2>
            <div className="cols-3">
              {msg.features.items.map((item) => (
                <div key={item.title}>
                  <h3 style={{ margin: "0 0 8px", fontSize: "1.0625rem" }}>
                    {item.title}
                  </h3>
                  <p
                    style={{
                      margin: 0,
                      color: "var(--text-secondary)",
                      fontSize: "0.9375rem",
                    }}
                  >
                    {item.body}
                  </p>
                </div>
              ))}
            </div>

            {/* Dedicated Context.dev web intelligence infrastructure subsection */}
            <div className="context-infra-box" id="built-for-the-modern-web">
              <div>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 10,
                    marginBottom: 14,
                  }}
                >
                  <img
                    src="/logos/context-dev.svg"
                    alt="Context.dev"
                    width={28}
                    height={19}
                    className="logo-invert-dark"
                    style={{ objectFit: "contain", display: "block" }}
                  />
                  <span
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      color: "var(--accent-text)",
                    }}
                  >
                    {locale === "fr"
                      ? "Infrastructure d'intelligence web"
                      : "Web intelligence infrastructure"}
                  </span>
                </div>

                <h3
                  style={{
                    margin: "0 0 12px",
                    fontSize: "1.5rem",
                    letterSpacing: "-0.02em",
                  }}
                >
                  {locale === "fr"
                    ? "Conçu pour le web moderne"
                    : "Built for the modern web"}
                </h3>

                {locale === "fr" ? (
                  <>
                    <p
                      style={{
                        margin: "0 0 12px",
                        color: "var(--text-secondary)",
                        fontSize: "0.9375rem",
                      }}
                    >
                      Les sites web ne sont plus de simples documents statiques.
                      Les tarifs, les politiques et les documentations
                      techniques peuvent dépendre de JavaScript, d&apos;API
                      dynamiques et de composants interactifs.
                    </p>
                    <p
                      style={{
                        margin: "0 0 12px",
                        color: "var(--text-secondary)",
                        fontSize: "0.9375rem",
                      }}
                    >
                      Les captures traditionnelles ne conservent pas toujours
                      l&apos;intégralité des informations visibles par les
                      utilisateurs.
                    </p>
                    <p
                      style={{
                        margin: "0 0 12px",
                        color: "var(--text-secondary)",
                        fontSize: "0.9375rem",
                      }}
                    >
                      SilentDiff utilise Context.dev comme infrastructure
                      d&apos;intelligence web pour découvrir les sources
                      officielles, récupérer leurs contenus et surveiller
                      régulièrement les documents publics.
                    </p>
                    <p
                      style={{
                        margin: "0 0 16px",
                        color: "var(--text-secondary)",
                        fontSize: "0.9375rem",
                      }}
                    >
                      En associant extraction web, surveillance programmée,
                      comparaison déterministe et explications fondées sur des
                      preuves, SilentDiff vous aide à comprendre ce qui a
                      réellement changé.
                    </p>
                  </>
                ) : (
                  <>
                    <p
                      style={{
                        margin: "0 0 12px",
                        color: "var(--text-secondary)",
                        fontSize: "0.9375rem",
                      }}
                    >
                      Websites are no longer static documents. Pricing tables,
                      policies, and technical documentation can depend on
                      JavaScript, dynamic APIs, and interactive components.
                    </p>
                    <p
                      style={{
                        margin: "0 0 12px",
                        color: "var(--text-secondary)",
                        fontSize: "0.9375rem",
                      }}
                    >
                      Traditional snapshots may not always capture the complete
                      information users see.
                    </p>
                    <p
                      style={{
                        margin: "0 0 12px",
                        color: "var(--text-secondary)",
                        fontSize: "0.9375rem",
                      }}
                    >
                      SilentDiff uses Context.dev as its web intelligence
                      infrastructure to discover official sources, retrieve web
                      content, and continuously monitor public documents.
                    </p>
                    <p
                      style={{
                        margin: "0 0 16px",
                        color: "var(--text-secondary)",
                        fontSize: "0.9375rem",
                      }}
                    >
                      By combining reliable web extraction, scheduled
                      monitoring, deterministic comparisons, and
                      evidence-grounded explanations, SilentDiff helps you
                      understand what changed without relying on assumptions.
                    </p>
                  </>
                )}

                <div
                  style={{
                    display: "flex",
                    gap: 10,
                    flexWrap: "wrap",
                    alignItems: "center",
                    marginBottom: 14,
                  }}
                >
                  <a
                    href="https://www.context.dev/"
                    target="_blank"
                    rel="noreferrer"
                    className="btn-pill btn-ink"
                  >
                    {locale === "fr"
                      ? "Découvrir Context.dev ↗"
                      : "Explore Context.dev ↗"}
                  </a>
                  <a
                    href="https://docs.context.dev/"
                    target="_blank"
                    rel="noreferrer"
                    className="btn-pill btn-outline"
                  >
                    {locale === "fr"
                      ? "Documentation Context.dev ↗"
                      : "Context.dev Docs ↗"}
                  </a>
                </div>

                <p
                  style={{
                    margin: 0,
                    fontSize: "0.8125rem",
                    color: "var(--text-muted)",
                  }}
                >
                  {locale === "fr"
                    ? "Context.dev nous fournit des crédits API dans le cadre de son programme ambassadeur."
                    : "Context.dev provides our API credits through its ambassador program."}
                </p>
              </div>

              <div
                style={{
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-hairline)",
                  borderRadius: 14,
                  padding: 22,
                }}
              >
                <div
                  style={{ fontWeight: 700, fontSize: "1rem", marginBottom: 4 }}
                >
                  {locale === "fr"
                    ? "Pourquoi Context.dev ?"
                    : "Why Context.dev?"}
                </div>
                <ul className="context-infra-list">
                  {(locale === "fr"
                    ? [
                        "Découverte des documents officiels des entreprises.",
                        "Extraction de contenus web dynamiques.",
                        "Surveillance programmée de plusieurs sources.",
                        "Mutualisation des vérifications pour limiter les coûts.",
                        "Intégration dans des architectures événementielles.",
                      ]
                    : [
                        "Discover relevant official documents from company websites.",
                        "Retrieve dynamically rendered web content.",
                        "Monitor multiple sources on a defined schedule.",
                        "Reduce unnecessary requests through shared monitoring.",
                        "Integrate web intelligence into event-driven applications.",
                      ]
                  ).map((point) => (
                    <li key={point}>
                      <span className="context-infra-check" aria-hidden="true">
                        ✓
                      </span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>

                <p
                  style={{
                    margin: "16px 0 0",
                    paddingTop: 14,
                    borderTop: "1px solid var(--border-hairline)",
                    fontSize: "0.8125rem",
                    color: "var(--text-secondary)",
                    lineHeight: 1.55,
                  }}
                >
                  {locale === "fr"
                    ? "SilentDiff conserve les versions observées, vérifie les modifications, explique leurs conséquences potentielles et informe les utilisateurs."
                    : "SilentDiff remains responsible for preserving observed document versions, validating changes, explaining their potential impact, and notifying users."}
                </p>

                <div
                  style={{
                    marginTop: 14,
                    paddingTop: 14,
                    borderTop: "1px solid var(--border-hairline)",
                    fontSize: "0.8125rem",
                    color: "var(--text-secondary)",
                    lineHeight: 1.55,
                  }}
                >
                  <strong
                    style={{
                      color: "var(--text-primary)",
                      display: "block",
                      marginBottom: 4,
                    }}
                  >
                    {locale === "fr"
                      ? "Où intervient l'IA dans SilentDiff ?"
                      : "Where does AI come in?"}
                  </strong>
                  {locale === "fr"
                    ? "SilentDiff compare d’abord les textes ligne par ligne. Si les résumés sont activés, le modèle reçoit le titre, l’URL, la langue et des extraits modifiés. Son interprétation peut être incomplète. Vous pouvez vérifier les passages dans la comparaison."
                    : "SilentDiff first compares the texts line by line. When summaries are enabled, the model receives the title, URL, language and selected changes. It can miss details. You can check the passages in the comparison."}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="developers">
          <div className="container byok-band">
            <div>
              <div
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  color: "var(--accent-text)",
                  marginBottom: 8,
                }}
              >
                {msg.developers.kicker}
              </div>
              <h2
                style={{
                  margin: "0 0 12px",
                  fontSize: "1.875rem",
                  letterSpacing: "-0.025em",
                }}
              >
                {msg.developers.title}
              </h2>
              <p style={{ margin: "0 0 24px", color: "var(--text-secondary)" }}>
                {msg.developers.body}
              </p>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <Link href={`/${locale}/docs`} className="btn-pill btn-ink">
                  {msg.developers.docsCta}
                </Link>
                <a
                  href="https://github.com/MENGUEDAVIS/silentdiff"
                  target="_blank"
                  rel="noreferrer"
                  className="btn-pill btn-outline"
                >
                  {msg.developers.githubCta} ↗
                </a>
              </div>
            </div>

            <div className="byok-terminal">
              <pre
                className="mono"
                tabIndex={0}
                aria-label={
                  locale === "fr"
                    ? "Exemple de configuration"
                    : "Configuration example"
                }
              >{`SILENTDIFF_DEMO_MODE=false
CONTEXT_DEV_API_KEY=<key>

# ${locale === "fr" ? "Résumé facultatif" : "Optional summaries"}
ENABLE_AI_EXPLAINER=true
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=<key>

EMAIL_PROVIDER=resend
RESEND_API_KEY=<key>
EMAIL_FROM=alerts@example.org`}</pre>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter locale={locale} />
    </div>
  );
}
