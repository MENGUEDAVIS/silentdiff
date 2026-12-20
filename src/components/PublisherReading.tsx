import type { ReadingProfile } from "@/domain/reading-profile";
import Link from "next/link";
import type { knownPublisher } from "@/application/before-you-agree";
import { CompanyLogo } from "@/components/CompanyLogo";
import { readingEntry } from "@/i18n/before-you-agree-entry";
import { ReadingForm } from "@/components/ReadingForm";
import { catalogueIcon } from "@/data/popular-sources";
import { cataloguePath } from "@/domain/discovery";
import { beforeYouAgreeCopy } from "@/i18n/before-you-agree";
import { regionLabel, sheetCopy } from "@/i18n/before-you-agree-sheet";
import type { Locale } from "@/i18n/messages";

export function PublisherReading({
  locale,
  profile,
  publisher,
  selectedUrl,
}: {
  locale: Locale;
  profile?: ReadingProfile;
  publisher: NonNullable<ReturnType<typeof knownPublisher>>;
  selectedUrl: string | null;
}) {
  const copy = beforeYouAgreeCopy(locale);
  const labels = sheetCopy(locale);
  const languages = new Intl.DisplayNames([locale], { type: "language" });
  const active = publisher.documents.filter((doc) => !doc.paused);
  const merchant = publisher.slug === "salesforce" && !selectedUrl;
  const preferred = merchant
    ? active.find((doc) => doc.locale === locale && doc.category === "privacy")
    : undefined;
  const documents = [...publisher.documents].sort(
    (a, b) => Number(b.locale === locale) - Number(a.locale === locale),
  );
  const primary = preferred
    ? documents.filter((doc) => doc.locale === locale)
    : documents;
  const others = documents.filter((doc) => !primary.includes(doc));
  function renderDocument(doc: (typeof documents)[number]) {
    return (
      <div key={doc.url} className="bya-doc">
        <label>
          <input
            type="checkbox"
            name="link"
            value={doc.url}
            disabled={doc.paused}
            defaultChecked={
              !doc.paused &&
              (selectedUrl
                ? selectedUrl === doc.url
                : preferred
                  ? preferred.url === doc.url
                  : active.length === 1)
            }
          />
          <span>
            <strong>{doc.title}</strong>
            <small>
              {regionLabel(locale, doc.region)}
              {doc.locale ? ` · ${languages.of(doc.locale)}` : ""}
              {doc.paused ? ` · ${copy.qualities.paused}` : ""}
            </small>
          </span>
        </label>
        <a
          href={doc.url}
          rel="noopener noreferrer"
          aria-label={`${copy.openOriginal} · ${doc.title}`}
        >
          {copy.openOriginal} ↗
        </a>
      </div>
    );
  }
  const regions = new Set(active.map((doc) => doc.region));
  const categories = active.map((doc) => doc.category);
  return (
    <main className="container public-inner-page bya-sheet bya-reader">
      <header>
        <Link className="bya-back" href={`/${locale}/before-you-agree`}>
          {copy.back}
        </Link>
        <h1>
          <CompanyLogo icon={catalogueIcon(publisher.domain)} size={44} />
          {publisher.name}
        </h1>
        <p className="mono">{publisher.domain}</p>
        {publisher.relatedSlug ? (
          <p>
            {copy.relatedPrivacy}{" "}
            <Link href={`/${locale}/before-you-agree/${publisher.relatedSlug}`}>
              Meta
            </Link>
          </p>
        ) : null}
        {active.length ? (
          <>
            <p>{preferred ? labels.merchantHint : labels.selectLead}</p>
            {!preferred && regions.size > 1 ? (
              <p>{labels.multiRegion}</p>
            ) : null}
            <small>{labels.limits}</small>
          </>
        ) : null}
      </header>
      <section>
        {publisher.documents.length ? (
          <ReadingForm
            profile={profile}
            kind="catalogue"
            locale={locale}
            key={selectedUrl ?? publisher.slug}
            messaging={publisher.domain === "whatsapp.com"}
            initialPrompt={
              preferred ? readingEntry[locale].merchant : undefined
            }
            unavailable={!active.length}
          >
            <input type="hidden" name="publisher" value={publisher.slug} />
            <fieldset className="bya-docs">
              <legend>{labels.documents}</legend>
              <p>
                {active.length ? labels.chooseDocuments : labels.unavailable}
              </p>
              {primary.map(renderDocument)}
              {others.length > 0 && (
                <details className="bya-additional">
                  <summary>
                    {labels.otherLanguage} ({others.length})
                  </summary>
                  {others.map(renderDocument)}
                </details>
              )}
            </fieldset>
          </ReadingForm>
        ) : !publisher.relatedSlug ? (
          <p>{copy.knownWithoutCopy}</p>
        ) : null}
        {active.length ? (
          <aside className="bya-watch-later">
            <p>{labels.watchIntro}</p>
            <Link href={cataloguePath(locale, publisher.domain, categories)}>
              {labels.watchLater} →
            </Link>
          </aside>
        ) : null}
      </section>
    </main>
  );
}
