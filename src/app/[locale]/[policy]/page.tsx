import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LegalLinks } from "@/components/LegalLinks";
import { RadarLogo } from "@/components/RadarLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { loadPublicConfig } from "@/config";
import { HOSTED_SERVICE, LEGAL_PAGES, LEGAL_TITLES } from "@/i18n/legal";
import { legalEN } from "@/i18n/legal.en";
import { legalFR } from "@/i18n/legal.fr";
import { isLocale } from "@/i18n/messages";

type Props = { params: Promise<{ locale: string; policy: string }> };

async function getDocument(params: Props["params"]) {
  const { locale, policy } = await params;
  const page = LEGAL_PAGES.find((name) => name === policy);
  if (!isLocale(locale) || !page) notFound();
  return {
    locale,
    page,
    title: LEGAL_TITLES[locale][page],
    ...(locale === "fr" ? legalFR : legalEN)[page],
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, page, title, intro } = await getDocument(params);
  const { appBaseUrl } = loadPublicConfig();
  const en = `${appBaseUrl}/en/${page}`;
  const fr = `${appBaseUrl}/fr/${page}`;
  return {
    title,
    description: intro,
    alternates: {
      canonical: locale === "fr" ? fr : en,
      languages: { fr, en, "x-default": en },
    },
  };
}

export default async function LegalPage({ params }: Props) {
  const { locale, page, title, intro, sections } = await getDocument(params);
  const fr = locale === "fr";
  const other = fr ? "en" : "fr";
  const contents = fr ? "Sommaire" : "On this page";
  const { domain, operator, contact, revision } = HOSTED_SERVICE;
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(revision));
  const email = <a href={`mailto:${contact}`}>{contact}</a>;
  const links = (
    <ol>
      {sections.map((section) => (
        <li key={section.id}>
          <a href={`#${section.id}`}>{section.title}</a>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="legal-page" lang={locale} id="top">
      <header className="site-header">
        <div className="container header-inner">
          <Link href={`/${locale}`} className="brand">
            <RadarLogo /> SilentDiff
          </Link>
          <LegalLinks locale={locale} current={page} />
          <div className="legal-actions">
            <a
              href={`/${other}/${page}`}
              hrefLang={other}
              lang={other}
              className="btn-pill btn-outline"
              aria-label={fr ? "English" : "Français"}
            >
              {other.toUpperCase()}
            </a>
            <ThemeToggle locale={locale} />
          </div>
        </div>
      </header>
      <main className="container legal-main">
        <header className="legal-intro">
          <p className="legal-meta">
            <span>{domain}</span>{" "}
            <time dateTime={revision}>
              {fr ? "Version du " : "Version dated "}
              {date}
            </time>
          </p>
          <h1>{title}</h1>
          <p>{intro}</p>
        </header>
        <nav className="legal-contents" aria-label={contents}>
          <div>
            <strong>{contents}</strong>
            {links}
          </div>
          <details>
            <summary>{contents}</summary>
            {links}
          </details>
          <address>
            {operator}
            <br />
            {email}
          </address>
        </nav>
        <article aria-label={title}>
          {sections.map((section) => (
            <section key={section.id} id={section.id} tabIndex={-1}>
              <h2>{section.title}</h2>
              {section.paragraphs.map((text) => (
                <p key={text}>{text}</p>
              ))}
              {section.details && (
                <dl>
                  {section.details.map(([label, text]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{text}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {section.links && (
                <ul className="legal-references">
                  {section.links.map(([label, href]) => (
                    <li key={href}>
                      <a href={href} rel="noreferrer">
                        {label}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
          <footer>
            <address>
              {operator}
              <br />
              {email}
            </address>
            <a href="#top">{fr ? "Haut de page" : "Back to top"} ↑</a>
          </footer>
        </article>
      </main>
    </div>
  );
}
