import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EditorialShowcase } from "@/components/EditorialShowcase";
import { HeroTicker } from "@/components/HeroTicker";
import { RadarDiscovery } from "@/components/RadarDiscovery";
import { RadarLogo } from "@/components/RadarLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { loadPublicConfig } from "@/config";
import { isLocale, MESSAGES } from "@/i18n/messages";

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateStaticParams() {
  return [{ locale: "en" }, { locale: "fr" }];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const msg = MESSAGES[locale];
  const { appBaseUrl } = loadPublicConfig();
  const canonical = `${appBaseUrl}/${locale}`;

  return {
    title: msg.seo.title,
    description: msg.seo.description,
    alternates: {
      canonical,
      languages: {
        en: `${appBaseUrl}/en`,
        fr: `${appBaseUrl}/fr`,
        "x-default": `${appBaseUrl}/en`,
      },
    },
    openGraph: {
      title: msg.seo.title,
      description: msg.seo.description,
      url: canonical,
      siteName: "SilentDiff",
      locale: locale === "fr" ? "fr_FR" : "en_US",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: msg.seo.title,
      description: msg.seo.description,
    },
  };
}

export default async function LocalizedHomePage({ params }: PageProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const msg = MESSAGES[locale];
  const otherLocale = locale === "en" ? "fr" : "en";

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
            <Link href={`/${otherLocale}`} className="btn-pill btn-outline mono">
              {otherLocale.toUpperCase()}
            </Link>
            <ThemeToggle locale={locale} />
            <Link href={`/${locale}/login`} className="btn-pill btn-outline">
              {msg.nav.login}
            </Link>
            <Link href={`/${locale}/login`} className="btn-pill btn-ink">
              {msg.nav.startFree}
            </Link>
          </div>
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
                  Suivez les entreprises dont vous dépendez. Recevez une alerte lorsque leurs{" "}
                  <HeroTicker locale="fr" /> évoluent.
                </>
              ) : (
                <>
                  Follow the companies you rely on. Get notified when their{" "}
                  <HeroTicker locale="en" /> change.
                </>
              )}
            </p>
            <RadarDiscovery locale={locale} />
          </div>
        </section>

        <section className="section">
          <div className="container">
            <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", color: "var(--accent-text)", marginBottom: 8 }}>
              {locale === "fr"
                ? "Comment SilentDiff lit entre les lignes"
                : "How SilentDiff reads between the lines"}
            </div>
            <h2 style={{ margin: 0, fontSize: "1.875rem", letterSpacing: "-0.025em" }}>
              {locale === "fr"
                ? "Un contexte clair directement sur les mots modifiés."
                : "Clear context directly on the words that changed."}
            </h2>
            <EditorialShowcase locale={locale} />
          </div>
        </section>

        <section className="section section-surface" id="how-it-works">
          <div className="container">
            <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", color: "var(--accent-text)", marginBottom: 8 }}>
              {msg.features.kicker}
            </div>
            <h2 style={{ margin: 0, fontSize: "1.875rem", letterSpacing: "-0.025em" }}>
              {msg.features.title}
            </h2>
            <div className="cols-3">
              {msg.features.items.map((item) => (
                <div key={item.title}>
                  <h3 style={{ margin: "0 0 8px", fontSize: "1.0625rem" }}>{item.title}</h3>
                  <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: "0.9375rem" }}>
                    {item.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="section" id="developers">
          <div className="container byok-band">
            <div>
              <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", color: "var(--accent-text)", marginBottom: 8 }}>
                {msg.developers.kicker}
              </div>
              <h2 style={{ margin: "0 0 12px", fontSize: "1.875rem", letterSpacing: "-0.025em" }}>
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
              <pre className="mono">{`# Web monitoring
CONTEXT_DEV_API_KEY=ctx_live_...

# Bring Your Own AI Key (Claude, OpenAI, Gemini, Grok, or AWS Bedrock)
AI_PROVIDER=anthropic # anthropic | openai | gemini | grok | bedrock
ANTHROPIC_API_KEY=sk-ant-...

# Email alerts (Resend or SMTP)
EMAIL_PROVIDER=resend
RESEND_API_KEY=re_...

$ docker compose up -d`}</pre>
            </div>
          </div>
        </section>
      </main>

      <footer className="section section-surface" style={{ padding: "32px 0", fontSize: "0.875rem", color: "var(--text-secondary)" }}>
        <div className="container">{msg.footer.disclaimer}</div>
      </footer>
    </div>
  );
}
