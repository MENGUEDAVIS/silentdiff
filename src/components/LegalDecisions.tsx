import { ClauseEvidence } from "./ClauseEvidence";
import { regionLabel } from "@/i18n/before-you-agree-sheet";
import { scopeCopy } from "@/i18n/reading-scope";
import type { Locale } from "@/i18n/messages";
import type { LegalDecision } from "@/application/legal-agent";

export function LegalDecisions({
  locale,
  items,
}: {
  locale: Locale;
  items: readonly LegalDecision[];
}) {
  const fr = locale === "fr";

  return items.map(
    ({
      language,
      area,
      general,
      candidates,
      reason,
      answer,
      conditions,
      impact,
      action,
    }) => {
      const name =
        area === "US-CA" || area === "CA-QC" || area === "EEA" || area === "EU"
          ? scopeCopy[locale].areas[area]
          : area
            ? regionLabel(locale, area)
            : undefined;
      const labels = fr
        ? {
            deadline: "Délai à respecter",
            exception: "Exception",
            eligibility: "Qui peut en bénéficier",
          }
        : {
            deadline: "Time limit",
            exception: "Exception",
            eligibility: "Who qualifies",
          };
      const sections = [
        { title: fr ? "Réponse de l’IA" : "AI answer", claim: answer },
        ...(conditions ?? []).map((claim) => ({
          title: labels[claim.kind],
          claim,
        })),
        {
          title: fr
            ? "Ce que cela signifie pour vous"
            : "What this means for you",
          claim: impact,
        },
        {
          title: fr ? "Ce que vous pouvez faire" : "What you can do",
          claim: action,
        },
      ];
      return (
        <section className="bya-answer bya-decision" key={area ?? "global"}>
          {name && <h3>{name}</h3>}
          {!answer && candidates?.length ? (
            <>
              <p className="bya-lead">
                {reason === "deadline_unknown"
                  ? fr
                    ? "Je n’ai pas pu confirmer le délai dans ces passages. Vérifiez la date limite dans le message reçu ou auprès du service."
                    : "I couldn’t confirm the deadline in these passages. Check the notice or ask the service for the exact date."
                  : reason === "exception"
                    ? fr
                      ? "Une exception peut modifier la règle. Vérifiez si elle concerne votre situation."
                      : "An exception may change the rule. Check whether it applies to you."
                    : fr
                      ? "Je n’ai pas pu confirmer la réponse. Voici ce que dit le service."
                      : "I couldn’t confirm the answer. Here’s what the service says."}
              </p>
              {general && (
                <p className="bya-notice">
                  {fr
                    ? "Ce passage ne confirme pas la règle dans votre pays."
                    : "This passage does not establish the rule for your country."}
                </p>
              )}
              {candidates.length <= 2 &&
                candidates.map((c) => (
                  <blockquote
                    className="bya-source-quote"
                    key={c.versionId + "-" + c.start}
                  >
                    <p lang={c.language || undefined}>{c.excerpt}</p>
                    <a href={c.canonicalUrl} rel="noopener noreferrer">
                      {c.section || c.documentTitle} ↗
                    </a>
                  </blockquote>
                ))}
              <ClauseEvidence
                locale={locale}
                title={fr ? "Passages à vérifier" : "Check the evidence"}
                evidence={candidates}
                conflicting={reason === "exception"}
              />
            </>
          ) : !answer ? (
            <>
              <p className="bya-lead">
                {fr
                  ? "Je n’ai pas pu confirmer la réponse dans ces pages."
                  : "I couldn’t confirm the answer from these pages."}
              </p>
              <p>
                {fr
                  ? "Précisez le nom de votre offre ou ouvrez les conditions de votre compte pour vérifier ce point."
                  : "Try naming your plan or check this point in your account terms."}
              </p>
            </>
          ) : (
            <>
              {general && (
                <p className="bya-notice">
                  {fr
                    ? "La règle ci-dessous est générale. Les pages lues ne confirment pas qu’elle s’applique à votre pays."
                    : "This is a general rule. The pages do not confirm it applies to your country."}
                </p>
              )}
              {sections.map(
                ({ title, claim }) =>
                  claim && (
                    <div key={title + "-" + claim.evidence.start}>
                      <h4 className="bya-state">{title}</h4>
                      <p
                        lang={language}
                        className={claim === answer ? "bya-lead" : undefined}
                      >
                        {claim.text}
                      </p>
                      <div className="bya-claim-links">
                        <ClauseEvidence
                          locale={locale}
                          title={title}
                          evidence={[
                            claim.evidence,
                            ...(claim.additional ?? []),
                          ]}
                          conflicting={false}
                        />
                        <a
                          href={claim.evidence.canonicalUrl}
                          rel="noopener noreferrer"
                        >
                          {fr ? "Lire l’original" : "Read original"} ↗
                        </a>
                      </div>
                    </div>
                  ),
              )}
              {!area && (
                <p>
                  <a href="#bya-next">
                    {fr
                      ? "Et dans votre pays ? Précisez-le dans votre prochaine question."
                      : "What about your country? Include it in your next question."}
                  </a>
                </p>
              )}
            </>
          )}
        </section>
      );
    },
  );
}
