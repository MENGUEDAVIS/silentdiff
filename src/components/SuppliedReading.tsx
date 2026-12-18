import Link from "next/link";
import { ClauseEvidence } from "@/components/ClauseEvidence";
import {
  groupedFindings,
  type StoredReading,
} from "@/application/supplied-reading";
import { beforeYouAgreeCopy, suppliedLead } from "@/i18n/before-you-agree";
import { regionLabel, sheetCopy } from "@/i18n/before-you-agree-sheet";
import { displayDate } from "@/i18n/workspace";
import type { Locale } from "@/i18n/messages";

export function SuppliedReading({
  locale,
  reading,
}: {
  locale: Locale;
  reading: StoredReading;
}) {
  const copy = beforeYouAgreeCopy(locale);
  const labels = sheetCopy(locale);
  const answer =
    reading.explanation?.language === locale ? reading.explanation : undefined;
  const readable = reading.pages.find(
    (page) => page.quality === "complete_capture",
  );
  return (
    <article>
      <header className="bya-masthead">
        <Link href={`/${locale}/before-you-agree`} className="bya-back">
          {copy.back}
        </Link>
        <div className="bya-title-row">
          <h1 dir="auto">{readable?.title ?? copy.privateTitle}</h1>
          <Link
            className="btn-pill btn-accent"
            href={`/${locale}/before-you-agree/lecture`}
          >
            {labels.another} →
          </Link>
        </div>
        <p>{copy.suppliedDisclaimer}</p>
        {!readable ? (
          <p className="bya-notice" role="status">
            {copy.readEmpty}
          </p>
        ) : null}
      </header>
      <div className="bya-layout">
        <aside className="bya-publishers bya-reading-sources">
          <h2>{copy.sources}</h2>
          {reading.pages.map((page) => (
            <div key={page.versionId}>
              <strong dir="auto">{page.title}</strong>
              <p>
                {
                  copy.qualities[
                    page.quality === "complete_capture" ||
                    page.quality === "partial_capture" ||
                    page.quality === "source_unavailable" ||
                    page.quality === "access_restricted"
                      ? page.quality
                      : "source_unavailable"
                  ]
                }
                {page.region ? ` · ${regionLabel(locale, page.region)}` : ""}
                <br />
                <time dateTime={page.observedAt}>
                  {displayDate(page.observedAt, locale)}
                </time>
              </p>
              <a href={page.canonicalUrl} rel="noopener noreferrer">
                {copy.openOriginal} ↗
              </a>
            </div>
          ))}
        </aside>
        {readable ? (
          <div className="bya-reading">
            {groupedFindings(reading).map(({ region, findings }, i) => (
              <section key={region}>
                {region ? (
                  <h2 className="bya-region">{regionLabel(locale, region)}</h2>
                ) : null}
                {!findings.length ? <p>{copy.readEmpty}</p> : null}
                {findings
                  .filter(
                    (item) =>
                      !reading.question || reading.question === item.questionId,
                  )
                  .map((item) => {
                    const title =
                      reading.prompt ??
                      copy.questions[item.questionId] ??
                      item.questionId;
                    const citation = (answer?.evidence ?? item.evidence)[0];
                    const Heading = region ? "h3" : "h2";
                    return (
                      <section
                        key={item.questionId}
                        className="bya-answer"
                        id={`reading-${i}-${item.questionId}`}
                      >
                        <p className="bya-state" data-state={item.state}>
                          {answer ? labels.aiAnswer : copy.states[item.state]}
                        </p>
                        <Heading>{title}</Heading>
                        <p className="bya-lead">
                          {answer?.text ??
                            (item.questionId === "message-training" &&
                            !item.evidence.length
                              ? labels.noTraining
                              : suppliedLead(item, locale))}
                        </p>
                        {reading.question && citation && (
                          <>
                            <blockquote
                              className="bya-passage"
                              dir="auto"
                              lang={citation.language}
                            >
                              {citation.excerpt}
                              <footer>
                                <a
                                  href={citation.canonicalUrl}
                                  rel="noopener noreferrer"
                                >
                                  {citation.documentTitle} ↗
                                </a>
                              </footer>
                            </blockquote>
                            <p className="bya-disclaimer">{labels.caveat}</p>
                          </>
                        )}
                        <ClauseEvidence
                          locale={locale}
                          title={title}
                          evidence={answer?.evidence ?? item.evidence}
                          conflicting={item.state === "conflicting"}
                          region={region}
                        />
                      </section>
                    );
                  })}
              </section>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}
