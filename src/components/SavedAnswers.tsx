import Link from "next/link";
import type { AnswerHeader, SavedAnswer } from "@/application/saved-answers";
import { displayDate } from "@/i18n/workspace";
import type { Locale } from "@/i18n/messages";

function Action({
  id,
  locale,
  remove = false,
}: {
  id: string;
  locale: Locale;
  remove?: boolean;
}) {
  const fr = locale === "fr";
  return (
    <form action="/api/app/before-you-agree/saved" method="post">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        name="action"
        value={remove ? "remove" : "save"}
        className="btn-pill btn-outline"
      >
        {remove
          ? fr
            ? "Supprimer la copie"
            : "Delete saved copy"
          : fr
            ? "Enregistrer dans mon espace"
            : "Save to my account"}
      </button>
    </form>
  );
}

export function SaveAnswer({
  id,
  locale,
  demo,
}: {
  id: string;
  locale: Locale;
  demo: boolean;
}) {
  const fr = locale === "fr";
  return (
    <aside className="reading-preferences">
      <strong>
        {fr
          ? "Retrouver cette réponse plus tard"
          : "Keep this answer for later"}
      </strong>
      <p>
        {fr
          ? "Enregistrez la question, les précisions utilisées, la réponse et ses extraits dans votre compte. Vous pourrez supprimer cette copie à tout moment."
          : "Save the question, details used, answer and supporting excerpts to your account. You can delete this copy at any time."}
      </p>
      {demo && (
        <small>
          {fr
            ? "En démo, la copie reste temporaire et limitée à ce navigateur."
            : "In demo mode the copy is temporary and available only in this browser."}
        </small>
      )}
      <Action locale={locale} id={id} />
    </aside>
  );
}
export function SavedAnswers({
  items,
  answer,
  locale,
}: {
  items: AnswerHeader[];
  answer: SavedAnswer | null;
  locale: Locale;
}) {
  if (!items.length) return null;
  const fr = locale === "fr";
  const home = "/" + locale + "/app?tab=before-you-agree";
  return (
    <section className="bya-recents" id="saved-answers">
      <h2>{fr ? "Réponses enregistrées" : "Saved answers"}</h2>
      {answer && (
        <article className="reading-preferences">
          <h3 lang={answer.language}>{answer.title}</h3>
          {answer.unresolved.length > 0 && (
            <p className="bya-notice">
              {fr ? "Aucune réponse confirmée pour" : "No confirmed answer for"}{" "}
              {answer.unresolved.join(", ")}.
            </p>
          )}
          <p>
            {displayDate(answer.createdAt, locale)} ·{" "}
            {fr
              ? "Les conditions ont pu changer depuis cette lecture."
              : "Terms may have changed since this reading."}
          </p>
          {answer.sections.map((s, index) => (
            <section key={index}>
              {s.area && <strong>{s.area}</strong>}
              {s.general && (
                <p className="bya-notice">
                  {fr
                    ? "Règle générale. L’application à votre pays reste à vérifier."
                    : "General rule. Check whether it applies in your country."}
                </p>
              )}
              <p lang={answer.language} style={{ whiteSpace: "pre-line" }}>
                {s.text}
              </p>
              <details>
                <summary>
                  {fr ? "Relire les extraits" : "Read the excerpts"}
                </summary>
                {s.citations.map((c, i) => (
                  <blockquote key={i}>
                    {c.quote}
                    <br />
                    <a href={c.url} target="_blank" rel="noopener noreferrer">
                      {new URL(c.url).hostname} ·{" "}
                      {displayDate(c.observedAt, locale)} ↗
                    </a>
                  </blockquote>
                ))}
              </details>
            </section>
          ))}
          <details>
            <summary>
              {fr ? "Supprimer cette réponse" : "Delete this answer"}
            </summary>
            <p>
              {fr
                ? "Seule la copie enregistrée sera supprimée. La lecture temporaire peut encore apparaître dans ce navigateur."
                : "This removes the saved copy. This browser may still show the temporary reading."}
            </p>
            <Action locale={locale} id={answer.id} remove />
          </details>
          <Link href={home} prefetch={false}>
            {fr ? "Fermer" : "Close"}
          </Link>
        </article>
      )}
      {items
        .filter((item) => item.id !== answer?.id)
        .map((item) => (
          <Link
            key={item.id}
            prefetch={false}
            className="bya-service-choice"
            href={home + "&saved=" + item.id + "#saved-answers"}
          >
            {item.title}
            <span>{displayDate(item.createdAt, locale)}</span>
          </Link>
        ))}
    </section>
  );
}
