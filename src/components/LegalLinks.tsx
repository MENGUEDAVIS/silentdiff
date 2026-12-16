import Link from "next/link";
import { LEGAL_PAGES, LEGAL_TITLES, type LegalPage } from "@/i18n/legal";
import { MESSAGES, type Locale } from "@/i18n/messages";

export function LegalLinks({
  locale,
  current,
}: {
  locale: Locale;
  current?: LegalPage;
}) {
  return (
    <nav
      className="legal-links"
      aria-label={
        locale === "fr" ? "Informations légales" : "Legal information"
      }
    >
      {LEGAL_PAGES.map((page) => (
        <Link
          key={page}
          href={`/${locale}/${page}`}
          aria-current={page === current ? "page" : undefined}
        >
          {LEGAL_TITLES[locale][page]}
        </Link>
      ))}
    </nav>
  );
}

export function PublicFooter({ locale }: { locale: Locale }) {
  return (
    <footer className="public-footer">
      <div className="container">
        <p>{MESSAGES[locale].footer.disclaimer}</p>
        <LegalLinks locale={locale} />
      </div>
    </footer>
  );
}
