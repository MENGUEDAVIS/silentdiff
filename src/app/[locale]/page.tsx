import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadPublicConfig } from "@/config";
import { isLocale, MESSAGES } from "@/i18n/messages";

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateStaticParams() {
  return [{ locale: "en" }, { locale: "fr" }];
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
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
            <svg width="28" height="28" viewBox="0 0 36 36" fill="none" aria-hidden="true">
              <path d="M18 3.5A14.5 14.5 0 1 1 5.8 10.2" stroke="#1D5BFF" strokeWidth="2.8" strokeLinecap="round" />
              <path d="M18 8.5A9.5 9.5 0 1 1 10.2 23.4" stroke="#3B82F6" strokeWidth="2.6" strokeLinecap="round" />
              <circle cx="18" cy="18" r="3.4" stroke="#1D5BFF" strokeWidth="2.6" />
              <line x1="20.4" y1="15.6" x2="27.2" y2="8.8" stroke="#1D5BFF" strokeWidth="2.6" strokeLinecap="round" />
              <circle cx="28.2" cy="7.8" r="2.6" fill="#1D5BFF" />
            </svg>
            <span>SilentDiff</span>
          </Link>

          <nav className="nav-links" aria-label="Primary">
            <Link href={`/${locale}#explore`}>{msg.nav.explore}</Link>
            <Link href={`/${locale}#how-it-works`}>{msg.nav.howItWorks}</Link>
            <Link href={`/${locale}#developers`}>{msg.nav.docs}</Link>
            <a href="https://github.com/MENGUEDAVIS/silentdiff" target="_blank" rel="noreferrer">
              {msg.nav.github}
            </a>
          </nav>

          <div className="header-actions">
            <Link href={`/${otherLocale}`} className="btn-pill btn-outline">
              {otherLocale.toUpperCase()}
            </Link>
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
          <div className="container">
            <span className="eyebrow">{msg.hero.eyebrow}</span>
            <h1>
              {msg.hero.titleStart}
              <span className="accent">{msg.hero.titleAccent}</span>
            </h1>
            <p>{msg.hero.subtitle}</p>

            <div className="radar-stage">
              <div className="radar-card">
                <label htmlFor="domain-input" style={{ display: "block", fontWeight: 600, marginBottom: 8 }}>
                  {msg.hero.domainLabel}
                </label>
                <input
                  id="domain-input"
                  type="text"
                  placeholder={msg.hero.domainPlaceholder}
                  style={{
                    width: "100%",
                    padding: "12px 14px",
                    borderRadius: 10,
                    border: "1.5px solid var(--border-default)",
                    fontSize: "1rem",
                    marginBottom: 16,
                  }}
                />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <span style={{ fontSize: "0.8125rem", color: "var(--text-secondary)" }}>
                    {msg.hero.freeNote}
                  </span>
                  <Link href={`/${locale}/login`} className="btn-pill btn-accent">
                    {msg.hero.discoverCta}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="how-it-works">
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

        <section className="section" id="developers" style={{ background: "var(--bg-surface)" }}>
          <div className="container">
            <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", color: "var(--accent-text)", marginBottom: 8 }}>
              {msg.developers.kicker}
            </div>
            <h2 style={{ margin: "0 0 12px", fontSize: "1.875rem", letterSpacing: "-0.025em" }}>
              {msg.developers.title}
            </h2>
            <p style={{ margin: "0 0 24px", maxWidth: 640, color: "var(--text-secondary)" }}>
              {msg.developers.body}
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <a href="https://github.com/MENGUEDAVIS/silentdiff" target="_blank" rel="noreferrer" className="btn-pill btn-ink">
                {msg.developers.githubCta}
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="section" style={{ padding: "32px 0", fontSize: "0.875rem", color: "var(--text-secondary)" }}>
        <div className="container">{msg.footer.disclaimer}</div>
      </footer>
    </div>
  );
}
