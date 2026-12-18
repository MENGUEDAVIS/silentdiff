import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { z } from "zod";
import { SuppliedReading } from "@/components/SuppliedReading";
import { PrimaryNav } from "@/components/PrimaryNav";
import { PublicFooter } from "@/components/LegalLinks";
import { RadarLogo } from "@/components/RadarLogo";
import { ReadingForm } from "@/components/ReadingForm";
import { ResponsiveNavigation } from "@/components/ResponsiveNavigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { requestSession } from "@/application/request-session";
import { visibleReading } from "@/application/supplied-reading";
import { loadConfig } from "@/config";
import { beforeYouAgreeCopy } from "@/i18n/before-you-agree";
import { sheetCopy } from "@/i18n/before-you-agree-sheet";
import { isLocale, MESSAGES } from "@/i18n/messages";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safe = isLocale(locale) ? locale : "en";
  return {
    title: beforeYouAgreeCopy(safe).privateTitle,
    robots: { index: false, follow: false },
    referrer: "strict-origin",
  };
}

export default async function SuppliedLecturePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    status?: string | string[];
    reading?: string | string[];
  }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const config = loadConfig();
  if (!config.flags.enableBeforeYouAgree) notFound();
  const copy = beforeYouAgreeCopy(locale);
  const labels = sheetCopy(locale);
  const session = await requestSession(config);
  const other = locale === "fr" ? "en" : "fr";
  const query = await searchParams;
  const browser = z.uuid().safeParse((await cookies()).get("sd_bya")?.value);
  const readingId = z.uuid().safeParse(query.reading);
  const reading =
    browser.success && readingId.success
      ? await visibleReading(
          config,
          browser.data,
          readingId.data,
          session?.userId,
        )
      : null;
  const notice =
    query.reading !== undefined && !reading
      ? labels.expired
      : query.status === "limited"
        ? copy.readLimited
        : query.status === "unavailable"
          ? labels.unavailable
          : query.status === "invalid_question"
            ? labels.invalidQuestion
            : query.status === "invalid_url"
              ? labels.invalidLink
              : null;

  return (
    <div lang={locale} className="bya-page">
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
                href={`/${other}/before-you-agree/lecture${reading ? `?reading=${reading.id}` : ""}`}
                className="btn-pill btn-outline mono"
              >
                {other.toUpperCase()}
              </a>
              <ThemeToggle locale={locale} />
              <Link
                href={`/${locale}/${session ? (session.role === "instance_admin" ? "admin" : "app?tab=before-you-agree") : "login"}`}
                className="btn-pill btn-ink"
              >
                {session ? labels.workspace : MESSAGES[locale].nav.login}
              </Link>
            </div>
          </ResponsiveNavigation>
        </div>
      </header>
      <main className="container public-inner-page bya-sheet">
        {reading ? (
          <SuppliedReading locale={locale} reading={reading} />
        ) : (
          <div className="bya-reader">
            <header>
              <Link className="bya-back" href={`/${locale}/before-you-agree`}>
                {copy.back}
              </Link>
              <h1>{labels.directTitle}</h1>
              <p>{labels.directLead}</p>
              <small>{labels.limits}</small>
            </header>
            <section>
              {notice ? (
                <p className="bya-notice" role="status">
                  {notice}
                </p>
              ) : null}
              <ReadingForm locale={locale} kind="link">
                <label className="bya-url-label" htmlFor="lecture-link">
                  {labels.directLabel}
                </label>
                <input
                  id="lecture-link"
                  type="url"
                  inputMode="url"
                  name="link"
                  className="domain-input"
                  pattern="https://.+"
                  placeholder="https://…"
                  title={labels.invalidLink}
                  spellCheck={false}
                  autoComplete="off"
                  required
                />
              </ReadingForm>
            </section>
          </div>
        )}
      </main>
      <PublicFooter locale={locale} />
    </div>
  );
}
