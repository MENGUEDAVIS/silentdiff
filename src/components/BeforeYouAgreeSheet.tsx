import Link from "next/link";
import { ClauseEvidence } from "@/components/ClauseEvidence";
import { ReadingForm } from "@/components/ReadingForm";
import {
  parseWatchSelection,
  watchTarget,
  WATCH_DOCUMENT_IDS,
  type WatchDocumentId,
} from "@/application/before-you-agree";
import {
  READING_INTENTS,
  takeaways,
  visibleQuestionIds,
  type ClauseReport,
  type ReadingIntent,
} from "@/domain/before-you-agree";
import { answerLead, beforeYouAgreeCopy } from "@/i18n/before-you-agree";
import { regionLabel, sheetCopy } from "@/i18n/before-you-agree-sheet";
import { displayDate } from "@/i18n/workspace";
import type { Locale } from "@/i18n/messages";

function sheetHref(
  locale: Locale,
  params: {
    offer?: string;
    intent?: ReadingIntent | null;
    watch?: string;
  } = {},
) {
  const query = new URLSearchParams();
  if (params.offer) query.set("offer", params.offer);
  if (params.intent) query.set("intent", params.intent);
  if (params.watch) query.set("watch", params.watch);
  const suffix = query.size ? `?${query}` : "";
  return `/${locale}/before-you-agree/atelier-lumen${suffix}`;
}

function ExampleHeading({ locale }: { locale: Locale }) {
  return (
    <div className="bya-crumb">
      <Link href={`/${locale}/before-you-agree`} className="bya-back">
        {beforeYouAgreeCopy(locale).back}
      </Link>
      <span>{sheetCopy(locale).example}</span>
    </div>
  );
}

export function BeforeYouAgreeSheet({
  locale,
  report,
  intent,
  question,
  signedIn,
  watchedUrls,
  watch,
  demo,
  feedback,
}: {
  locale: Locale;
  report: ClauseReport;
  intent: ReadingIntent | null;
  question: string | null;
  signedIn: boolean;
  watchedUrls: readonly string[];
  watch: string;
  demo: boolean;
  feedback?: string;
}) {
  const copy = beforeYouAgreeCopy(locale);
  const labels = sheetCopy(locale);
  const languages = new Intl.DisplayNames([locale], { type: "language" });
  const shown = visibleQuestionIds(intent, report.answers);
  const highlights = takeaways(report.answers, intent);
  const selected = parseWatchSelection(watch);
  const targets = WATCH_DOCUMENT_IDS.map((id) => {
    const target = watchTarget(locale, id);
    return {
      id,
      title: target.title,
      already: signedIn && watchedUrls.includes(target.url),
    };
  });
  const activeTitles = targets
    .filter((target) => target.already)
    .map((target) => target.title);
  const allWatched = activeTitles.length === targets.length;
  return (
    <article className="bya-sheet">
      <header className="bya-masthead">
        <ExampleHeading locale={locale} />
        <div className="bya-title-row">
          <div>
            <h1>{report.publisherName}</h1>
            <div className="bya-plan">
              <strong>
                {report.offerId === "lumen-plus"
                  ? copy.offerPlus
                  : copy.offerStudio}
              </strong>
              <Link href={sheetHref(locale)}>{labels.changeOffer}</Link>
            </div>
            <dl className="bya-scope">
              <div>
                <dt>{labels.territory}</dt>
                <dd>{regionLabel(locale, report.market)}</dd>
              </div>
              <div>
                <dt>{copy.readingLanguage}</dt>
                <dd>{languages.of(locale)}</dd>
              </div>
              <div>
                <dt>{copy.documentLanguage}</dt>
                <dd>{languages.of(report.language)}</dd>
              </div>
            </dl>
          </div>
          {demo ? (
            <a className="btn-pill btn-accent" href="#bya-watch">
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M9.5 20a3 3 0 0 0 5 0M6 10a6 6 0 0 1 12 0v2c0 2 2 3 2 5H4c0-2 2-3 2-5zM12 2v2" />
              </svg>
              {allWatched ? copy.watching : copy.watch}
            </a>
          ) : null}
        </div>
      </header>
      <div className="bya-layout">
        <nav className="bya-toc" aria-label={copy.questionsTitle}>
          <p className="bya-state">{labels.topicFilter}</p>
          <ul>
            {[null, ...READING_INTENTS].map((item) => (
              <li key={item ?? "all"}>
                <Link
                  href={sheetHref(locale, {
                    offer: report.offerId,
                    intent: item,
                    watch,
                  })}
                  aria-current={intent === item ? "page" : undefined}
                >
                  {copy.intents[item ?? "all"]}
                </Link>
              </li>
            ))}
          </ul>
          <div className="bya-toc-more">
            {report.changes.length ? (
              <a href="#bya-change">{copy.changes}</a>
            ) : null}
            <a href="#bya-sources">{copy.sources}</a>
            {demo ? <a href="#bya-watch">{copy.watch}</a> : null}
          </div>
        </nav>
        <div className="bya-reading">
          {highlights.length ? (
            <section className="bya-highlights" aria-labelledby="bya-takeaways">
              <h2 id="bya-takeaways">{copy.takeaways}</h2>
              <ol>
                {highlights.map((item) => (
                  <li key={item.questionId}>
                    <a href={`#${item.questionId}`}>
                      <strong>{copy.questions[item.questionId]}</strong>
                      <span>{answerLead(item, locale)}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
          {shown.map((id) => {
            const item = report.answers.find(
              (answer) => answer.questionId === id,
            );
            if (!item) return null;
            return (
              <section
                key={id}
                id={id}
                tabIndex={-1}
                className="bya-answer"
                aria-labelledby={`${id}-title`}
              >
                <p className="bya-state" data-state={item.state}>
                  {copy.states[item.state]}
                </p>
                <h2 id={`${id}-title`}>{copy.questions[id]}</h2>
                <p className="bya-lead">{answerLead(item, locale)}</p>
                {item.conditionKeys.length ? (
                  <ul>
                    {item.conditionKeys.map((key) => (
                      <li key={key}>{copy.conditions[key] ?? key}</li>
                    ))}
                  </ul>
                ) : null}
                {item.gapKeys.map((key) => (
                  <p key={key}>{copy.gapsKeys[key] ?? key}</p>
                ))}
                <ClauseEvidence
                  locale={locale}
                  title={copy.questions[id] ?? id}
                  evidence={item.evidence}
                  conflicting={item.state === "conflicting"}
                  example
                  region={report.market}
                />
              </section>
            );
          })}
          {report.changes.map((change) => (
            <section
              key={change.clauseId}
              className="bya-answer"
              aria-labelledby="bya-change"
            >
              <h2 id="bya-change">{copy.changes}</h2>
              <p>
                {change.current.documentTitle} · {change.current.section}
              </p>
              {[change.previous, change.current].map((quote, index) => (
                <div className="bya-revision" key={quote.versionId}>
                  <strong>
                    {index === 0 ? labels.earlier : labels.latest} ·{" "}
                    {labels.days(
                      index === 0 ? change.previousDays : change.currentDays,
                    )}
                  </strong>
                  <small>
                    {copy.observed} ·{" "}
                    <time dateTime={quote.observedAt}>
                      {displayDate(quote.observedAt, locale)}
                    </time>
                  </small>
                  <blockquote lang={quote.language}>{quote.excerpt}</blockquote>
                </div>
              ))}
            </section>
          ))}
          <section className="bya-notes" id="bya-sources">
            <details>
              <summary>{copy.sources}</summary>
              <p>{copy.territory}</p>
              <ul>
                {report.documents.map((doc) => (
                  <li key={doc.versionId}>
                    <strong lang={doc.language}>{doc.title}</strong>
                    {" · "}
                    {copy.qualities[doc.quality]}
                    {doc.role === "other_language"
                      ? ` · ${labels.otherLanguage}`
                      : ""}
                    {doc.role === "earlier_version"
                      ? ` · ${labels.earlier}`
                      : ""}
                    <time dateTime={doc.observedAt}>
                      {displayDate(doc.observedAt, locale)}
                    </time>
                  </li>
                ))}
              </ul>
            </details>
            <details>
              <summary>{copy.gaps}</summary>
              <ul>
                {report.warningKeys.map((key) => (
                  <li key={key}>{copy.warnings[key] ?? key}</li>
                ))}
              </ul>
            </details>
          </section>
          <section className="bya-actions" aria-labelledby="bya-watch">
            <h2 id="bya-watch">{copy.watch}</h2>
            {demo ? (
              <>
                <p>{copy.watchDemoLimit}</p>
                {!signedIn ? <p>{copy.watchNeedsAccount}</p> : null}
                <ReadingForm
                  key={`${watch}-${watchedUrls.join(",")}`}
                  locale={locale}
                  kind="watch"
                  watchSummary={
                    activeTitles.length
                      ? labels.watching(activeTitles)
                      : undefined
                  }
                  submitLabel={signedIn ? copy.confirmWatch : labels.watchLogin}
                  unavailable={allWatched}
                >
                  <input
                    type="hidden"
                    name="action"
                    value={signedIn ? "confirm" : "login"}
                  />
                  <input type="hidden" name="offer" value={report.offerId} />
                  {intent ? (
                    <input type="hidden" name="intent" value={intent} />
                  ) : null}
                  {question ? (
                    <input type="hidden" name="question" value={question} />
                  ) : null}
                  <div className="bya-targets">
                    {targets.map(({ id, title, already }) => (
                      <label key={id} className="bya-check">
                        <input
                          type="checkbox"
                          name="document"
                          value={id}
                          defaultChecked={
                            already ||
                            (selected.length
                              ? selected.includes(id)
                              : id === "pricing")
                          }
                          disabled={already}
                        />
                        <span>
                          {title}
                          {already ? ` · ${copy.watching}` : ""}
                        </span>
                      </label>
                    ))}
                  </div>
                </ReadingForm>
              </>
            ) : (
              <p>{copy.watchOutsideDemo}</p>
            )}
          </section>
          <details className="bya-report" id="bya-report" open={!!feedback}>
            <summary>{copy.reportError}</summary>
            <p id="bya-hint">{copy.reportHint}</p>
            {feedback === "stored" ? (
              <p role="status">
                {demo ? labels.demoFeedback : copy.reportThanks}
              </p>
            ) : null}
            {feedback === "rejected" ? (
              <p role="status">{copy.reportRejected}</p>
            ) : null}
            <form method="post" action="/api/before-you-agree/feedback">
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="slug" value="atelier-lumen" />
              <input type="hidden" name="offer" value={report.offerId} />
              {question ? (
                <input type="hidden" name="question" value={question} />
              ) : null}
              <textarea
                aria-label={copy.reportError}
                aria-describedby="bya-hint"
                className="domain-input"
                id="bya-feedback"
                name="message"
                required
                minLength={8}
                maxLength={500}
                rows={4}
              />
              <button className="btn-pill btn-outline" type="submit">
                {copy.reportSubmit}
              </button>
            </form>
          </details>
          <p className="bya-disclaimer">{copy.disclaimer}</p>
        </div>
      </div>
    </article>
  );
}

export function OfferChooser({ locale }: { locale: Locale }) {
  const copy = beforeYouAgreeCopy(locale);
  const labels = sheetCopy(locale);
  return (
    <section className="bya-sheet bya-reader">
      <header>
        <ExampleHeading locale={locale} />
        <h1>Atelier Lumen</h1>
        <p>{labels.salesChannel}</p>
      </header>
      <section>
        <h2>{labels.selectOffer}</h2>
        <ul className="bya-offers">
          <li>
            <Link href={sheetHref(locale, { offer: "lumen-plus" })}>
              {copy.offerPlus}
            </Link>
          </li>
          <li>
            <Link href={sheetHref(locale, { offer: "lumen-studio" })}>
              {copy.offerStudio}
            </Link>
          </li>
        </ul>
      </section>
    </section>
  );
}

export type { WatchDocumentId };
