import { briefVersion } from "@/application/personal-brief";
import { ExplainBrief } from "./ExplainBrief";
import Link from "next/link";
import type {
  CompanyBrief as Brief,
  CompanyEvidence,
} from "@/domain/company-brief";
import { areaName } from "@/i18n/reading-scope";
import { displayDate } from "@/i18n/workspace";
import type { Locale } from "@/i18n/messages";
import styles from "./CompanyBrief.module.css";

function Passage({
  item,
  locale,
  demo,
}: {
  item: CompanyEvidence;
  locale: Locale;
  demo: boolean;
}) {
  return (
    <figure>
      {item.areas.length > 0 && (
        <strong>
          {item.areas.map((a) => areaName(a, locale)).join(" · ")}
        </strong>
      )}
      {item.heading && <p>{item.heading}</p>}
      <blockquote dir="auto">{item.quote}</blockquote>
      <figcaption>
        {demo ? (
          item.title
        ) : (
          <a href={item.url} target="_blank" rel="noopener noreferrer">
            {item.title || item.url} ↗
          </a>
        )}
        {" · "}
        <time dateTime={item.observedAt}>
          {displayDate(item.observedAt, locale)}
        </time>
      </figcaption>
    </figure>
  );
}
export function CompanyBrief({
  brief,
  locale,
  domain,
  demo,
  readingEnabled,
  ai,
  concerns = [],
}: {
  brief: Brief;
  locale: Locale;
  domain: string;
  demo: boolean;
  readingEnabled: boolean;
  ai: boolean;
  concerns?: readonly string[];
}) {
  const fr = locale === "fr";
  const version = ai ? briefVersion(brief) : "";
  const priority = new Set(
    concerns.flatMap(
      (c) =>
        ({
          "data-collected": ["data", "sharing"],
          "ai-training": ["ai"],
          "close-account": ["exit", "retention", "export"],
          price: ["payment"],
          refund: ["payment"],
          renewal: ["exit", "payment"],
          "content-rights": ["rights"],
        })[c] ?? [],
    ),
  );
  const topics = [...brief.topics].sort(
    (a, b) => Number(priority.has(b.id)) - Number(priority.has(a.id)),
  );
  const actions = new Map<string, CompanyEvidence>();
  for (const topic of brief.topics)
    for (const item of topic.evidence) {
      if (topic.actions.includes(item.quote)) actions.set(item.quote, item);
    }
  return (
    <section className={styles.brief}>
      <h3>{fr ? "Ce qui me concerne" : "What matters to me"}</h3>
      {brief.country && <span>{areaName(brief.country, locale)}</span>}
      {brief.pages > 0 ? (
        <>
          <p>
            {fr
              ? `Documents examinés · ${brief.pages}. Retrouvez les passages dans leur langue d’origine et vérifiez les conditions liées à votre offre.`
              : `Documents reviewed · ${brief.pages}. Check the original wording and any conditions tied to your plan.`}
          </p>
          {ai && topics.length > 0 && (
            <ExplainBrief
              key={version}
              domain={domain}
              version={version}
              locale={locale}
              titles={topics.map(({ id, title, evidence }) => ({
                id,
                title,
                areas: evidence[0]?.areas ?? [],
              }))}
            />
          )}
          {topics.map((topic) => (
            <details key={topic.id} id={`clause-${topic.id}`}>
              <summary>{topic.title}</summary>
              {topic.evidence.map((item, i) => (
                <Passage key={i} item={item} locale={locale} demo={demo} />
              ))}
            </details>
          ))}
          {actions.size > 0 && (
            <details>
              <summary>
                {fr ? "Mes droits et démarches" : "My rights and options"}
              </summary>
              {Array.from(actions, ([key, item]) => (
                <Passage key={key} item={item} locale={locale} demo={demo} />
              ))}
            </details>
          )}
          {brief.missing.length > 0 && (
            <details>
              <summary>
                {fr ? "Ce qui reste à vérifier" : "Still to check"} (
                {brief.missing.length})
              </summary>
              <p>
                {fr
                  ? "Les documents disponibles ne suffisent pas pour répondre sur ces points."
                  : "The available documents do not settle these questions."}
              </p>
              <ul>
                {brief.missing.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      ) : (
        <p>
          {fr
            ? "Nous n’avons pas encore de document vérifié pour cette situation."
            : "We don’t have a verified document for this situation yet."}
        </p>
      )}
      {readingEnabled && (
        <Link
          prefetch={false}
          href={`/${locale}/before-you-agree?q=${encodeURIComponent(domain)}`}
        >
          {fr ? "Poser une question sur ce service" : "Ask about this service"}{" "}
          →
        </Link>
      )}
    </section>
  );
}
