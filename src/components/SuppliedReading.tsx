import { ReadingContextFields } from "./ReadingContextFields";
import type { ReadingProfile } from "@/domain/reading-profile";
import { precisionCopy, precisionOptions } from "@/i18n/reading-precision";
import { LegalDecisions } from "./LegalDecisions";
import { ReadingScope } from "./ReadingScope";
import { areaName, scopeCopy } from "@/i18n/reading-scope";
import { countries, requestedScope } from "@/domain/reading-scope";
import { particularClauses } from "@/domain/supplied-reading";
import { QUESTION_LENGTH } from "@/domain/reading-questions";
import { asksAboutMetaAI, WHATSAPP_AI_HELP } from "@/domain/reading-privacy";
import Link from "next/link";
import { ClauseEvidence } from "@/components/ClauseEvidence";
import {
  groupedFindings,
  hasSourcedAnswer,
  type StoredReading,
} from "@/application/supplied-reading";
import { beforeYouAgreeCopy, suppliedLead } from "@/i18n/before-you-agree";
import { regionLabel, sheetCopy } from "@/i18n/before-you-agree-sheet";
import { displayDate } from "@/i18n/workspace";
import type { Locale } from "@/i18n/messages";

export function SuppliedReading({
  locale,
  profile,
  reading,
}: {
  locale: Locale;
  profile?: ReadingProfile;
  reading: StoredReading;
}) {
  const scope = scopeCopy[locale];
  if (reading.precision) {
    const { field, sources } = reading.precision;
    const copy = precisionCopy[locale];
    const options = precisionOptions(field, locale);
    return (
      <article className="bya-reader">
        <section>
          <p className="bya-notice">
            {reading.prompt ??
              (reading.question
                ? beforeYouAgreeCopy(locale).questions[reading.question]
                : undefined)}
          </p>
          <form
            className="bya-form"
            method="post"
            action="/api/app/before-you-agree/inspect"
          >
            <input type="hidden" name="reading" value={reading.id} />
            <input type="hidden" name="locale" value={locale} />
            <fieldset className="bya-questions">
              <legend>{copy[field]}</legend>
              <p>{copy.why}</p>
              {field === "country" ? (
                <select
                  className="domain-input"
                  aria-label={copy.country}
                  name="detail"
                  defaultValue="skip"
                >
                  {options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                options.map((o) => (
                  <label className="bya-check" key={o.value}>
                    <input
                      required
                      type="radio"
                      name="detail"
                      value={o.value}
                    />
                    {o.label}
                  </label>
                ))
              )}
            </fieldset>
            <label className="bya-check">
              <input type="checkbox" name="consent" value="yes" required />
              {scope.agree}
            </label>
            <button type="submit" className="btn-pill btn-accent bya-submit">
              {copy.submit} →
            </button>
          </form>
          {sources.map((url) => (
            <a
              key={url}
              className="bya-precision-source"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {locale === "fr" ? "Consulter la source sur" : "View source on"}{" "}
              {new URL(url).hostname} ↗
            </a>
          ))}
        </section>
      </article>
    );
  }
  // Server and browser ICU versions can differ in spelling and sort order.
  const labelsByCountry = new Intl.DisplayNames([locale], { type: "region" });
  const sorted = countries
    .map((code) => ({ code, label: labelsByCountry.of(code) ?? code }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));
  const special = particularClauses(
    reading.pages.filter((page) => page.quality === "complete_capture"),
    reading.question,
    reading.prompt,
  );
  const requested = requestedScope(reading.prompt ?? "");
  const initialAreas = requested.areas
    .filter((c) => countries.includes(c))
    .slice(0, 2);
  const regional = reading.regionalAnswers?.filter(
    ({ answer }) => answer.language === locale,
  );
  const showSpecificFirst =
    !reading.decisions &&
    !!(requested.areas.length || requested.profiles.length || regional?.length);
  const panel = (
    <ReadingScope
      locale={locale}
      items={special}
      sorted={sorted}
      initialAreas={initialAreas}
      initialProfile={requested.profiles[0] ?? ""}
    />
  );
  const copy = beforeYouAgreeCopy(locale);
  const labels = sheetCopy(locale);
  const answer =
    reading.explanation?.language === locale ? reading.explanation : undefined;
  const readable = reading.pages.find(
    (page) => page.quality === "complete_capture",
  );
  const firstSource =
    reading.decisions?.find((d) => d.answer)?.answer?.evidence ??
    regional?.[0]?.answer.evidence[0] ??
    answer?.evidence[0] ??
    reading.findings.find((item) => item.questionId === reading.question)
      ?.evidence[0];
  const meta =
    asksAboutMetaAI(reading.prompt) &&
    reading.pages.some((page) =>
      /^(?:www\.|faq\.)?whatsapp\.com$/u.test(
        new URL(page.canonicalUrl).hostname,
      ),
    );
  return (
    <article>
      <header className="bya-masthead">
        <Link href={`/${locale}/before-you-agree`} className="bya-back">
          {copy.back}
        </Link>
        <div className="bya-title-row">
          <h1 dir="auto">
            {firstSource?.documentTitle ?? readable?.title ?? copy.privateTitle}
          </h1>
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
                {page.reused ? " · " + scope.archive : ""}
                {page.region ? ` · ${regionLabel(locale, page.region)}` : ""}
                <br />
                <time dateTime={page.observedAt}>
                  {displayDate(page.observedAt, locale)}
                </time>
              </p>
              {page.comparison && (
                <>
                  {" "}
                  <p className="change-brief">
                    {page.comparison.summary[locale]}
                  </p>
                  <details className="bya-comparison">
                    <summary>
                      {locale === "fr"
                        ? "Changement observé le "
                        : "Change observed on "}
                      {displayDate(page.comparison.observedAt, locale)}
                    </summary>
                    {(["removed", "added"] as const).map((kind) =>
                      page.comparison?.[kind].length ? (
                        <div key={kind}>
                          <strong>
                            {kind === "removed"
                              ? locale === "fr"
                                ? "Extraits retirés"
                                : "Removed excerpts"
                              : locale === "fr"
                                ? "Extraits ajoutés"
                                : "Added excerpts"}
                          </strong>
                          {page.comparison[kind].map((line, i) => (
                            <p key={i} dir="auto">
                              {line}
                            </p>
                          ))}
                        </div>
                      ) : null,
                    )}
                  </details>
                </>
              )}
              <a href={page.canonicalUrl} rel="noopener noreferrer">
                {copy.openOriginal} ↗
              </a>
            </div>
          ))}
        </aside>
        {readable ? (
          <div className="bya-reading">
            {reading.history?.length ? (
              <details className="bya-history">
                <summary>
                  {locale === "fr"
                    ? "Questions précédentes"
                    : "Previous questions"}
                </summary>
                {reading.history.map((h) => (
                  <p key={h.id}>
                    <Link
                      href={`/${locale}/before-you-agree/lecture?reading=${h.id}`}
                    >
                      {h.prompt}
                    </Link>
                  </p>
                ))}
              </details>
            ) : null}
            {reading.decisions && (
              <>
                <h2>{reading.asked ?? reading.prompt}</h2>
                <LegalDecisions locale={locale} items={reading.decisions} />
              </>
            )}
            {showSpecificFirst && (
              <>
                <h2>{reading.asked ?? reading.prompt}</h2>
                {regional?.map(({ area, general, answer }) => {
                  const name = areaName(area, locale);
                  return (
                    <section className="bya-answer" key={area}>
                      <h3>{name}</h3>
                      <p className="bya-state">{labels.aiAnswer}</p>
                      {general && (
                        <p className="bya-notice">
                          {locale === "fr"
                            ? "Voici la règle générale. Le texte consulté ne confirme pas si elle s’applique dans votre pays."
                            : "This is the general policy. The text does not confirm whether it applies in your country."}
                        </p>
                      )}
                      <p className="bya-lead">{answer.text}</p>
                      <ClauseEvidence
                        locale={locale}
                        title={name}
                        evidence={answer.evidence}
                        conflicting={false}
                      />
                    </section>
                  );
                })}
                {panel}
              </>
            )}
            {!reading.decisions &&
              !regional?.length &&
              groupedFindings(reading).map(({ region, findings }, i) => (
                <section key={region}>
                  {region ? (
                    <h2 className="bya-region">
                      {regionLabel(locale, region)}
                    </h2>
                  ) : null}
                  {!findings.length ? <p>{copy.readEmpty}</p> : null}
                  {findings
                    .filter(
                      (item) =>
                        !reading.question ||
                        reading.question === item.questionId,
                    )
                    .map((item) => {
                      const title =
                        (showSpecificFirst
                          ? scope.other
                          : (reading.asked ?? reading.prompt)) ??
                        copy.questions[item.questionId] ??
                        item.questionId;
                      const citations = answer?.evidence ?? item.evidence;
                      const missingMeta =
                        meta &&
                        !citations.length &&
                        item.questionId === "data-collected";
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
                              (!citations.length &&
                              special.length &&
                              !showSpecificFirst &&
                              reading.question
                                ? scope.specific
                                : missingMeta
                                  ? labels.noMeta
                                  : item.questionId === "message-training" &&
                                      !item.evidence.length
                                    ? labels.noTraining
                                    : suppliedLead(item, locale))}
                          </p>
                          {missingMeta && (
                            <p>
                              <a
                                href={WHATSAPP_AI_HELP}
                                rel="noopener noreferrer"
                              >
                                {labels.metaHelp} ↗
                              </a>
                            </p>
                          )}
                          {reading.question && citations.length > 0 && (
                            <>
                              {citations.map((citation) => (
                                <blockquote
                                  key={
                                    citation.versionId + "-" + citation.start
                                  }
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
                              ))}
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
            {hasSourcedAnswer(reading) &&
              (reading.rated ? (
                <p role="status">
                  {locale === "fr"
                    ? "Merci pour votre retour."
                    : "Thanks for your feedback."}
                </p>
              ) : (
                <form
                  method="post"
                  action="/api/app/before-you-agree/useful"
                  className="bya-rating"
                >
                  <input type="hidden" name="reading" value={reading.id} />
                  <input type="hidden" name="locale" value={locale} />
                  <span>
                    {locale === "fr"
                      ? "Cette réponse vous aide à décider ?"
                      : "Did this answer help you decide?"}
                  </span>
                  <button
                    type="submit"
                    name="useful"
                    value="yes"
                    className="btn-pill btn-accent"
                  >
                    {locale === "fr" ? "Oui" : "Yes"}
                  </button>
                  <button
                    type="submit"
                    name="useful"
                    value="no"
                    className="btn-pill"
                  >
                    {locale === "fr" ? "Non" : "No"}
                  </button>
                </form>
              ))}
            {!showSpecificFirst && panel}
            <form
              className="bya-form bya-followup"
              method="post"
              action="/api/app/before-you-agree/inspect"
            >
              <input type="hidden" name="reading" value={reading.id} />
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="question" value="custom" />
              <h2>
                <label htmlFor="bya-next">{scope.next}</label>
              </h2>
              <textarea
                id="bya-next"
                name="prompt"
                rows={3}
                required
                minLength={5}
                maxLength={QUESTION_LENGTH}
                placeholder={scope.hint}
              />
              <small>{labels.questionPrivacy}</small>
              <ReadingContextFields profile={profile} locale={locale} />
              <label className="bya-check">
                <input type="checkbox" name="consent" value="yes" required />
                <span>{scope.agree}</span>
              </label>
              <button className="btn-pill btn-accent bya-submit" type="submit">
                {scope.ask}
              </button>
            </form>
          </div>
        ) : null}
      </div>
    </article>
  );
}
