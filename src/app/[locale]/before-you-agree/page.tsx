import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrimaryNav } from "@/components/PrimaryNav";
import { PublicFooter } from "@/components/LegalLinks";
import { RadarLogo } from "@/components/RadarLogo";
import { ResponsiveNavigation } from "@/components/ResponsiveNavigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { ReadingProfile } from "@/domain/reading-profile";
import { cookies } from "next/headers";
import { readingProfiles } from "@/application/reading-profile";
import { requestSession } from "@/application/request-session";
import {
  knownPublisher,
  readingChoicePath,
  readingUrl,
  exactService,
  serviceName,
  resolveReadingQuery,
  type ReadingQuery,
} from "@/application/before-you-agree";
import { atelierReport } from "@/application/before-you-agree-corpus";
import { CompanyLogo } from "@/components/CompanyLogo";
import { ReadingForm } from "@/components/ReadingForm";
import { catalogueIcon } from "@/data/popular-sources";
import { MAX_URL_LENGTH } from "@/domain/url";
import { publicMetadata } from "@/app/public-metadata";
import { loadConfig } from "@/config";
import { beforeYouAgreeCopy, formatMoney } from "@/i18n/before-you-agree";
import { readingEntry } from "@/i18n/before-you-agree-entry";
import { sheetCopy } from "@/i18n/before-you-agree-sheet";
import { isLocale, MESSAGES, type Locale } from "@/i18n/messages";
import { ClausePreview, ReadingSearch } from "./ReadingTools";
import styles from "./entry.module.css";

interface PageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
  searchParams,
}: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const copy = beforeYouAgreeCopy(locale);
  const query = (await searchParams).q;
  const metadata = publicMetadata({
    locale,
    path: "/before-you-agree",
    title: copy.metaTitle,
    description: copy.metaDescription,
  });
  if (query !== undefined)
    return {
      ...metadata,
      referrer: "strict-origin",
      robots: { index: false, follow: false },
    };
  return metadata;
}

function ReadingExample({ locale }: { locale: Locale }) {
  const copy = beforeYouAgreeCopy(locale);
  const report = atelierReport(locale, "lumen-plus");
  const price = report.answers.find((item) => item.questionId === "price");
  const renewal = report.answers.find((item) => item.questionId === "renewal");
  const charge = price?.evidence.find(
    (item) => item.clauseId === "price.billed",
  );
  const recurring = renewal?.evidence.find(
    (item) => item.clauseId === "renewal.automatic",
  );
  const href = `/${locale}/before-you-agree/${report.slug}?offer=${report.offerId}`;
  if (
    !charge ||
    !recurring ||
    price?.value?.kind !== "price" ||
    price.presentation !== "conclusion" ||
    price.value.displayed.period !== "month" ||
    price.value.billed.period !== "year" ||
    price.value.billed.cadence !== "once" ||
    renewal?.value?.kind !== "renewal" ||
    renewal.presentation !== "conclusion"
  ) {
    return (
      <Link href={href}>
        {sheetCopy(locale).example} · {report.publisherName}
      </Link>
    );
  }
  const { displayed, billed } = price.value;
  return (
    <ClausePreview
      locale={locale}
      name={report.publisherName}
      cta={copy.exampleCta}
      example={sheetCopy(locale).example}
      href={href}
      price={{
        displayed: formatMoney(displayed.amount, displayed.currency, locale),
        billed: formatMoney(billed.amount, billed.currency, locale),
        document: charge.documentTitle,
        excerpt: charge.excerpt,
      }}
      renewal={{
        document: recurring.documentTitle,
        excerpt: recurring.excerpt,
      }}
    />
  );
}

function SearchResult({
  locale,
  result,
  raw,
  invalid,
  profile,
}: {
  profile?: ReadingProfile;
  locale: Locale;
  result: ReadingQuery;
  raw: string;
  invalid: boolean;
}) {
  const copy = beforeYouAgreeCopy(locale);
  const labels = sheetCopy(locale);
  const entry = readingEntry[locale];
  if (invalid || (result.kind === "unknown_name" && !serviceName(raw)))
    return (
      <p className={styles.result} role="status">
        {invalid ? (
          entry.invalidQuery
        ) : (
          <>
            {copy.unknownName} {entry.unknownHint}
          </>
        )}
      </p>
    );
  if (
    result.kind === "unknown_url" ||
    result.kind === "unknown_name" ||
    exactService(raw) ||
    readingUrl(raw)
  ) {
    const url =
      readingUrl(raw) ?? exactService(raw) ?? (serviceName(raw) ? raw : null);
    if (!url)
      return (
        <p className={styles.result} role="status">
          {labels.invalidLink}
        </p>
      );
    return (
      <section className={styles.result} aria-labelledby="read-offer">
        <h2 id="read-offer">{labels.directTitle}</h2>
        <p>{labels.limits}</p>
        <ReadingForm
          profile={profile}
          locale={locale}
          kind="link"
          initialService={url}
        />
      </section>
    );
  }
  if (result.kind !== "choices") return null;
  return (
    <section className={styles.result} aria-labelledby="bya-choices">
      <h2 id="bya-choices">{copy.choosePublisher}</h2>
      <ul>
        {result.choices.map((choice) => (
          <li key={choice.slug}>
            <Link href={readingChoicePath(locale, choice)}>
              <CompanyLogo icon={catalogueIcon(choice.domain)} size={20} />
              {choice.name}
              <span className="mono">{choice.domain}</span>
            </Link>
            {choice.relatedSlug ? <p>{copy.relatedPrivacy}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function BeforeYouAgreeIndex({
  params,
  searchParams,
}: PageProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const config = loadConfig();
  if (!config.flags.enableBeforeYouAgree) notFound();
  const copy = beforeYouAgreeCopy(locale);
  const msg = MESSAGES[locale];
  const session = await requestSession(config);
  const preferences =
    session?.role === "user"
      ? await readingProfiles(
          config,
          (await cookies()).get("sd_bya")?.value,
        ).get(session.userId)
      : undefined;
  const other = locale === "fr" ? "en" : "fr";
  const entry = readingEntry[locale];
  const query = (await searchParams).q;
  const invalid =
    query !== undefined &&
    (typeof query !== "string" ||
      query.length > MAX_URL_LENGTH ||
      !query.trim());
  const raw = !invalid && typeof query === "string" ? query.trim() : "";
  const result = resolveReadingQuery(raw);
  if (
    result.kind === "choices" &&
    result.choices.length === 1 &&
    result.choices[0] &&
    (result.choices[0].slug === "atelier-lumen" ||
      (!exactService(raw) && !readingUrl(raw)))
  ) {
    redirect(readingChoicePath(locale, result.choices[0]));
  }
  return (
    <div lang={locale} className={`bya-page ${styles.page}`}>
      <header className="site-header">
        <div className="container header-inner">
          <Link href={`/${locale}`} className="brand">
            <RadarLogo />
            <span>SilentDiff</span>
          </Link>
          <ResponsiveNavigation locale={locale}>
            <PrimaryNav locale={locale} beforeYouAgree />
            <div className="header-actions">
              <a
                href={`/${other}/before-you-agree`}
                className="btn-pill btn-outline mono"
              >
                {other.toUpperCase()}
              </a>
              <ThemeToggle locale={locale} />
              <Link
                href={
                  session
                    ? `/${locale}/${session.role === "instance_admin" ? "admin" : "app?tab=before-you-agree"}`
                    : `/${locale}/login`
                }
                className="btn-pill btn-ink"
              >
                {session ? sheetCopy(locale).workspace : msg.nav.startFree}
              </Link>
            </div>
          </ResponsiveNavigation>
        </div>
      </header>
      <main className={`container ${styles.hero}`} data-search={Boolean(query)}>
        <div className={styles.lead}>
          <h1>
            {copy.title[0]}{" "}
            <span>
              {copy.title[1]}
              <svg
                aria-hidden="true"
                viewBox="0 0 340 23"
                preserveAspectRatio="none"
                fill="none"
              >
                <path
                  d="M5 18Q135 -5 334 10Q285 8 244 18"
                  pathLength="1"
                  stroke="currentColor"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </h1>
          <p className={styles.intro}>{copy.intro}</p>
          <ReadingSearch
            profile={preferences}
            locale={locale}
            query={raw}
            key={raw}
            limit={MAX_URL_LENGTH}
            label={copy.searchLabel}
            placeholder={copy.searchPlaceholder}
            submit={copy.searchSubmit}
          >
            <SearchResult
              profile={preferences}
              locale={locale}
              raw={raw}
              invalid={invalid}
              result={result}
            />
          </ReadingSearch>
          <div className={styles.quick}>
            <span>{entry.try}</span>
            {["whatsapp.com", "netflix.com", "openai.com"].map((domain) => {
              const choice = knownPublisher(domain);
              return choice ? (
                <Link
                  key={domain}
                  href={readingChoicePath(locale, choice)}
                  prefetch={false}
                >
                  <CompanyLogo icon={catalogueIcon(domain)} size={18} />
                  {choice.name}
                </Link>
              ) : null;
            })}
          </div>
          <div className={styles.direct}>
            <span>{entry.access}</span>
            <Link href={`/${locale}/before-you-agree/lecture`}>
              {entry.direct}
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                aria-hidden="true"
                fill="none"
              >
                <path
                  d="M3 13 13 3M4 3h9v9"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </Link>
          </div>
        </div>
        {!query && (
          <aside className={styles.merchant}>
            <p>{entry.situation}</p>
            <blockquote>{entry.merchant}</blockquote>
            <Link
              className="btn-pill"
              prefetch={false}
              href={`/${locale}/before-you-agree/salesforce`}
            >
              {entry.exampleAction} <span aria-hidden="true">→</span>
            </Link>
            <small>{entry.exampleLead}</small>
          </aside>
        )}
        {!query && (
          <details className={styles.demo}>
            <summary>{entry.demo}</summary>
            <ReadingExample locale={locale} />
          </details>
        )}
      </main>
      <PublicFooter locale={locale} />
    </div>
  );
}
