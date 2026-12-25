import type { Locale } from "@/i18n/messages";
import { publicMetadata } from "@/app/public-metadata";
import { beforeYouAgreeEnabled } from "@/config";
import { observatoryPath, regionalId } from "@/domain/observatory-path";
import { observatoryRows } from "@/application/observatory";
import { cameroon } from "@/data/cameroon";
import { PrimaryNav } from "./PrimaryNav";
import { ResponsiveNavigation } from "./ResponsiveNavigation";
import { ThemeToggle } from "./ThemeToggle";
import { RadarLogo } from "./RadarLogo";
import { PublicFooter } from "./LegalLinks";
import { ObservationList } from "./ObservationList";
import { SuggestionForm } from "./SuggestionForm";
import styles from "./Observatory.module.css";

export function observatoryMetadata(locale: Locale) {
  return publicMetadata({
    locale,
    path: "/cameroon",
    title:
      locale === "fr"
        ? "Observatoire des services numériques au Cameroun"
        : "Cameroon digital services observatory",
    description:
      locale === "fr"
        ? "Retrouvez les conditions des services au Cameroun, les changements confirmés et les démarches pour Orange Money et MTN MoMo."
        : "Check terms for services in Cameroon, confirmed changes and practical steps for Orange Money and MTN MoMo.",
  });
}

export async function ObservatoryPage({
  locale,
  alert,
}: {
  locale: Locale;
  alert: unknown;
}) {
  const fr = locale === "fr";
  const other = fr ? "en" : "fr";
  const reading = beforeYouAgreeEnabled();
  const { signedIn, rows, available } = await observatoryRows(locale);
  const selected = regionalId(alert);
  const requested = cameroon.find((s) => s.id === selected);
  const register = `/${locale}/login?mode=register&next=${encodeURIComponent(observatoryPath(locale, selected))}`;
  return (
    <>
      <header className="site-header">
        <div className="container header-inner">
          <a className="brand" href={`/${locale}`}>
            <RadarLogo />
            <span>SilentDiff</span>
          </a>
          <ResponsiveNavigation locale={locale}>
            <PrimaryNav locale={locale} beforeYouAgree={reading} />
            <div className="header-actions">
              <a
                className="btn-pill btn-outline mono"
                href={observatoryPath(other, selected)}
                hrefLang={other}
              >
                {other.toUpperCase()}
              </a>
              <ThemeToggle locale={locale} />
              <a
                className="btn-pill btn-ink"
                href={signedIn ? `/${locale}/app` : register}
              >
                {signedIn
                  ? fr
                    ? "Mon espace"
                    : "Dashboard"
                  : fr
                    ? "Créer un compte gratuit"
                    : "Create a free account"}
              </a>
            </div>
          </ResponsiveNavigation>
        </div>
      </header>
      <main className={`container ${styles.page}`}>
        <div className={styles.intro}>
          <div>
            {requested && (
              <div className={styles.actions}>
                <a href={`#document-${requested.id}`}>
                  {fr
                    ? "Retrouver mon choix d’alerte"
                    : "Return to my alert preference"}{" "}
                  · {requested.name} ↓
                </a>
              </div>
            )}
            <strong className={styles.label}>
              {fr ? "Observatoire · Cameroun" : "Observatory · Cameroon"}
            </strong>
            <h1>
              {fr ? (
                <>
                  Savez-vous vraiment ce que vous <span>acceptez ?</span>
                </>
              ) : (
                <>
                  Do you know what you’re <span>agreeing to?</span>
                </>
              )}
            </h1>
            <p>
              {fr
                ? "Consultez les conditions et les politiques de confidentialité de vos services au Cameroun. Retrouvez les changements confirmés document par document."
                : "Read the terms and privacy policies of services you use in Cameroon. Check each document for confirmed changes."}
            </p>
          </div>
          {reading && (
            <aside className={styles.guide}>
              <strong>Orange Money · MTN MoMo</strong>
              <h2>
                {fr
                  ? "Un débit que vous ne reconnaissez pas ?"
                  : "Don’t recognise a debit?"}
              </h2>
              <a href={`/${locale}/before-you-agree/compare`}>
                {fr ? "Voir les démarches" : "See what to do"} →
              </a>
            </aside>
          )}
        </div>
        <ObservationList
          locale={locale}
          rows={rows}
          signedIn={signedIn}
          available={available}
          reading={reading}
          selected={selected}
        />
        {!signedIn && (
          <div className={styles.actions}>
            <a href={register} className="btn-pill btn-ink">
              {fr ? "Créer un compte gratuit" : "Create a free account"}
            </a>
            <a
              href={`/${locale}/login?next=${encodeURIComponent(observatoryPath(locale, selected))}`}
            >
              {fr ? "Se connecter" : "Sign in"}
            </a>
          </div>
        )}
        <section className={styles.section} id="suggestion">
          <h2>
            {fr
              ? "Proposer une entreprise ou une correction"
              : "Suggest a company or a correction"}
          </h2>
          <SuggestionForm locale={locale} />
        </section>
      </main>
      <PublicFooter locale={locale} />
    </>
  );
}
