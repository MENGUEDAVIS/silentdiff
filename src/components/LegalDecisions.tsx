import { ClauseEvidence } from "./ClauseEvidence";
import { areaName } from "@/i18n/reading-scope";
import type { Locale } from "@/i18n/messages";
import type { LegalDecision } from "@/application/legal-agent";

import { researchTopic } from "@/domain/reading-research";
export function LegalDecisions({
  prompt,
  locale,
  items,
}: {
  prompt?: string;
  locale: Locale;
  items: readonly LegalDecision[];
}) {
  const fr = locale === "fr";

  return items.map(
    ({
      language,
      area,
      general,
      coverage,
      incomplete,
      candidates,
      reason,
      answer,
      conditions,
      impact,
      action,
    }) => {
      const name = area ? areaName(area, locale) : undefined;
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
        {
          title:
            coverage === "partial"
              ? fr
                ? "Ce qui est confirmé"
                : "What is confirmed"
              : fr
                ? "Réponse de l’IA"
                : "AI answer",
          claim: answer,
        },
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
          {incomplete && (
            <p className="bya-notice">
              {fr
                ? "Recherche interrompue. Certaines sources n’ont pas pu être vérifiées."
                : "Research interrupted. Some sources could not be verified."}
            </p>
          )}
          {coverage === "not_specified" && !incomplete && !answer ? (
            <div role="status">
              <h4>
                {fr
                  ? "Non précisé dans les documents consultés"
                  : "Not specified in the documents reviewed"}
              </h4>
              <p>
                {researchTopic("custom", prompt) === "monetization"
                  ? fr
                    ? "Ces textes ne permettent pas de confirmer votre éligibilité. Vérifiez la liste des pays admis pour le programme de monétisation qui vous intéresse."
                    : "These documents do not establish eligibility. Check the list of countries supported by your chosen monetization program."
                  : fr
                    ? "Je n’ai trouvé aucune règle sur ce point dans les textes lus. Cela ne signifie ni que c’est autorisé, ni que c’est interdit. Demandez une confirmation écrite au service."
                    : "I found no rule on this point in the documents reviewed. This implies neither permission nor prohibition. Ask the service for written confirmation."}
              </p>
            </div>
          ) : !answer && candidates?.length ? (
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
            <p className="bya-lead" role="status">
              {unconfirmed(reason, fr)}
            </p>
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

function unconfirmed(reason: LegalDecision["reason"], fr: boolean) {
  switch (reason) {
    case "provider_error":
    case "format":
      return fr
        ? "La lecture a été interrompue. Réessayez dans quelques instants ou consultez les documents ci-dessous."
        : "The reading was interrupted. Try again shortly or open the documents below.";
    case "budget":
      return fr
        ? "La limite de lecture est atteinte. Réessayez plus tard."
        : "The reading limit has been reached. Please try again later.";
    case "length":
    case "too_many":
      return fr
        ? "Le texte est trop long pour une vérification complète. Indiquez le lien de la rubrique qui vous intéresse."
        : "This text is too long for a complete check. Try linking directly to the relevant section.";
    case "review_rejected":
    case "unsupported":
      return fr
        ? "La relecture n’a pas confirmé la réponse proposée. Vous pouvez consulter les textes originaux ci-dessous."
        : "The proposed answer did not pass review. You can check the original documents below.";
    default:
      return fr
        ? "Ces pages ne permettent pas de trancher. Si vous connaissez les conditions propres à votre offre ou à votre pays, ajoutez leur lien dans une nouvelle lecture."
        : "These pages do not settle the question. If you know the terms for your plan or country, start another reading with that link.";
  }
}
