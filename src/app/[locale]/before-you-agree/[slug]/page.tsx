import { cookies } from "next/headers";
import { readingProfiles } from "@/application/reading-profile";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  BeforeYouAgreeSheet,
  OfferChooser,
} from "@/components/BeforeYouAgreeSheet";
import { PrimaryNav } from "@/components/PrimaryNav";
import { PublicFooter } from "@/components/LegalLinks";
import { RadarLogo } from "@/components/RadarLogo";
import { ResponsiveNavigation } from "@/components/ResponsiveNavigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { PublisherReading } from "@/components/PublisherReading";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { unavailableReadingUrls } from "@/application/reading-access";
import {
  knownPublisher,
  parseWatchSelection,
  readingChoicePath,
} from "@/application/before-you-agree";
import { atelierReport } from "@/application/before-you-agree-corpus";
import { requestSession } from "@/application/request-session";
import { listUserSubscriptions } from "@/application/runtime-state";
import { publicMetadata } from "@/app/public-metadata";
import { loadConfig } from "@/config";
import {
  isOfferId,
  isQuestionId,
  isReadingIntent,
} from "@/domain/before-you-agree";
import { beforeYouAgreeCopy } from "@/i18n/before-you-agree";
import { isLocale, MESSAGES } from "@/i18n/messages";

interface PageProps {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<{
    offer?: string;
    intent?: string;
    question?: string;
    watch?: string;
    feedback?: string;
    document?: string;
  }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
  searchParams,
}: PageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const copy = beforeYouAgreeCopy(locale);
  if (slug !== "atelier-lumen") {
    return {
      title: copy.metaTitle,
      robots: { index: false, follow: false },
    };
  }
  const query = await searchParams;
  const metadata = publicMetadata({
    locale,
    path: "/before-you-agree/atelier-lumen",
    title: `${copy.metaTitle} · Atelier Lumen`,
    description: copy.metaDescription,
  });
  if (Object.keys(query).length > 0) {
    return { ...metadata, robots: { index: false, follow: true } };
  }
  return metadata;
}

export default async function BeforeYouAgreeSheetPage({
  params,
  searchParams,
}: PageProps) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const config = loadConfig();
  if (!config.flags.enableBeforeYouAgree) notFound();
  const query = await searchParams;
  const session = await requestSession(config);
  const msg = MESSAGES[locale];
  const other = locale === "fr" ? "en" : "fr";
  const publisher = knownPublisher(slug);
  if (!publisher && slug !== "atelier-lumen") notFound();
  const selected = publisher?.documents.find(
    (doc) => doc.reference === query.document,
  );
  const offer = query.offer && isOfferId(query.offer) ? query.offer : null;
  const intent =
    query.intent && isReadingIntent(query.intent) ? query.intent : null;
  const question =
    query.question && isQuestionId(query.question) ? query.question : null;
  const watch = parseWatchSelection(query.watch).join(",");
  const selection = new URLSearchParams();
  if (offer) selection.set("offer", offer);
  if (intent) selection.set("intent", intent);
  if (question) selection.set("question", question);
  if (watch) selection.set("watch", watch);
  const languageUrl = publisher
    ? readingChoicePath(other, { ...publisher, document: selected?.reference })
    : "/" +
      other +
      "/before-you-agree/atelier-lumen" +
      (selection.size ? "?" + selection : "");
  const header = (
    <header className="site-header">
      <div className="container header-inner">
        <Link href={`/${locale}`} className="brand">
          <RadarLogo />
          <span>SilentDiff</span>
        </Link>
        <ResponsiveNavigation locale={locale}>
          <PrimaryNav locale={locale} beforeYouAgree />
          <div className="header-actions">
            <a href={languageUrl} className="btn-pill btn-outline mono">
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
              {session
                ? locale === "fr"
                  ? "Mon espace"
                  : "Dashboard"
                : msg.nav.startFree}
            </Link>
          </div>
        </ResponsiveNavigation>
      </div>
    </header>
  );
  if (!publisher) {
    const watched =
      config.demoMode && session?.role === "user"
        ? listUserSubscriptions(session.userId)
            .filter(
              (item) =>
                (item.status === "active" || item.status === "expiring") &&
                item.monitoringStatus === "active",
            )
            .map((item) => item.sourceUrl)
        : [];
    return (
      <div lang={locale} className="bya-page">
        {header}
        <main className="container public-inner-page">
          {offer ? (
            <BeforeYouAgreeSheet
              locale={locale}
              report={atelierReport(locale, offer)}
              intent={intent}
              question={question}
              signedIn={session?.role === "user"}
              watchedUrls={watched}
              watch={watch}
              demo={config.demoMode}
              feedback={
                query.feedback === "stored" || query.feedback === "rejected"
                  ? query.feedback
                  : undefined
              }
            />
          ) : (
            <OfferChooser locale={locale} />
          )}
        </main>
        <PublicFooter locale={locale} />
      </div>
    );
  }
  const preferences =
    session?.role === "user"
      ? await readingProfiles(
          config,
          (await cookies()).get("sd_bya")?.value,
        ).get(session.userId)
      : undefined;
  const paused = await unavailableReadingUrls(
    config.demoMode ? null : getRuntimePostgresRepository(),
    publisher.documents.map((doc) => doc.url),
  );
  const documents = publisher.documents.map((doc) => ({
    ...doc,
    paused: paused.has(doc.url),
  }));
  return (
    <div lang={locale} className="bya-page">
      {header}
      <PublisherReading
        profile={preferences}
        locale={locale}
        publisher={{ ...publisher, documents }}
        selectedUrl={selected?.url ?? null}
      />
      <PublicFooter locale={locale} />
    </div>
  );
}
