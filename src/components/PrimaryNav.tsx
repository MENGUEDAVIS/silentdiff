import Link from "next/link";
import type { Locale } from "@/i18n/messages";
import { MESSAGES } from "@/i18n/messages";

export function PrimaryNav({
  locale,
  beforeYouAgree,
}: {
  locale: Locale;
  beforeYouAgree: boolean;
}) {
  const msg = MESSAGES[locale];
  return (
    <nav
      className={beforeYouAgree ? "nav-links nav-links-reading" : "nav-links"}
      aria-label={locale === "fr" ? "Navigation principale" : "Primary"}
    >
      <Link href={`/${locale}/companies`}>{msg.nav.explore}</Link>
      {beforeYouAgree ? (
        <Link href={`/${locale}/before-you-agree`}>
          {msg.nav.beforeYouAgree}
        </Link>
      ) : null}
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
  );
}
