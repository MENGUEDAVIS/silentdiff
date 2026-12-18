import { EvidenceButton } from "@/components/EvidenceButton";
import type { Evidence } from "@/domain/before-you-agree";
import { beforeYouAgreeCopy } from "@/i18n/before-you-agree";
import { regionLabel, sheetCopy } from "@/i18n/before-you-agree-sheet";
import type { Locale } from "@/i18n/messages";
import { displayDate } from "@/i18n/workspace";

// Keep the exact spaces from the source, including when the price wraps.
function quotedText(text: string) {
  return text.split(/(\d{1,9}(?:[.,]\d{1,2})? \p{Sc})/u).map((part, index) =>
    index % 2 ? (
      <span key={index} className="bya-amount">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

// Only join neighbouring sentences that both identify each other in the source.
function passages(quotes: readonly Evidence[]) {
  const grouped: [Evidence, ...Evidence[]][] = [];
  for (const quote of [...quotes].sort((a, b) => a.start - b.start)) {
    const group = grouped.at(-1);
    const previous = group?.at(-1);
    if (
      group &&
      previous?.section === quote.section &&
      previous.contextAfter === quote.excerpt &&
      previous.excerpt === quote.contextBefore
    ) {
      group.push(quote);
    } else {
      grouped.push([quote]);
    }
  }
  return grouped.map((group) => ({
    start: group[0].start,
    section: group[0].section,
    language: group[0].language,
    contextBefore: group[0].contextBefore,
    contextAfter: group.at(-1)?.contextAfter,
    excerpt: group.map((quote) => quote.excerpt).join("\n"),
  }));
}

export function ClauseEvidence({
  locale,
  title,
  evidence,
  conflicting,
  example = false,
  region,
}: {
  locale: Locale;
  title: string;
  evidence: readonly Evidence[];
  conflicting: boolean;
  example?: boolean;
  region?: string;
}) {
  if (!evidence.length) return null;
  const copy = beforeYouAgreeCopy(locale);
  const labels = sheetCopy(locale);
  const languages = new Intl.DisplayNames([locale], {
    type: "language",
    fallback: "none",
  });
  const sources = new Map<string, Evidence[]>();
  for (const quote of evidence) {
    const group = sources.get(quote.versionId);
    if (group) group.push(quote);
    else sources.set(quote.versionId, [quote]);
  }
  return (
    <EvidenceButton
      label={conflicting ? labels.compare : copy.checkClause}
      closeLabel={copy.closeEvidence}
      title={title}
    >
      {[...sources].map(([id, quotes]) => {
        const doc = quotes[0];
        if (!doc) return null;
        const language = languages.of(new Intl.Locale(doc.language).baseName);
        const excerpts = passages(quotes);
        const contextual = excerpts.filter(
          (quote) => quote.contextBefore || quote.contextAfter,
        );
        return (
          <section className="bya-quotes" key={id}>
            <h4>{doc.documentTitle}</h4>
            <p className="bya-provenance">
              {copy.observed} ·{" "}
              <time dateTime={doc.observedAt}>
                {displayDate(doc.observedAt, locale)}
              </time>
              {region ? ` · ${regionLabel(locale, region)}` : ""}
              {language ? ` · ${language}` : ""}
            </p>
            {excerpts.map((quote, index) => (
              <div key={quote.start}>
                {quote.section &&
                quote.section !== excerpts[index - 1]?.section ? (
                  <p className="bya-state">
                    {copy.section} · {quote.section}
                  </p>
                ) : null}
                <blockquote lang={quote.language} dir="auto">
                  {quotedText(quote.excerpt)}
                </blockquote>
              </div>
            ))}
            {contextual.length ? (
              <details>
                <summary>{copy.context}</summary>
                {contextual.map((quote) => (
                  <p key={quote.start} lang={quote.language} dir="auto">
                    {quotedText(quote.contextBefore)}{" "}
                    <mark>{quotedText(quote.excerpt)}</mark>{" "}
                    {quote.contextAfter && quotedText(quote.contextAfter)}
                  </p>
                ))}
              </details>
            ) : null}
            {example ? (
              <footer>
                {labels.original} · {doc.canonicalUrl}
                <br />
                {copy.effectiveUnknown}
              </footer>
            ) : (
              <a href={doc.canonicalUrl} rel="noopener noreferrer">
                {copy.openOriginal} ↗
              </a>
            )}
          </section>
        );
      })}
    </EvidenceButton>
  );
}
