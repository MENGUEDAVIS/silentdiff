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
        aria-label={msg.nav.github}
        title={msg.nav.github}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 44,
          minHeight: 44,
        }}
      >
        <img
          src="/logos/github.svg"
          width={23}
          height={23}
          className="logo-invert-dark"
          alt=""
        />
      </a>
    </nav>
  );
}
