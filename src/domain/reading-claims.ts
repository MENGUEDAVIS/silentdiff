import type { LiveQuestion } from "./reading-questions";
import { researchTopic } from "./reading-research";

function consistentTerms(source: string, text: string) {
  // Reject obvious inversions even if the model supplies a real citation.
  const qualifiers = [
    /opt[ -]?out|unsubscribe|désabonn|vous opposer|se désinscrire/iu,
    /\b(?:generally|typically|usually|habituellement|généralement|en général|en principe)\b/iu,
    /\b(?:where appropriate|when appropriate|le cas échéant|si nécessaire|si approprié)\b/iu,
    /\b(?:no|not|never|cannot|without|pas|aucun[e]?|jamais|sans|ni)\b|n['’]t\b/iu,
    /\b(?:only|if|except|unless|subject to|sauf|si|uniquement|seulement|sous réserve|seuls?|seules?|exclut|excluding|à condition|à moins)\b/iu,
    /\b(?:may|might|could|peut|pouvons|peuvent|pourrait|susceptible[s]?)\b/iu,
  ];
  if (qualifiers.some((pattern) => pattern.test(source) !== pattern.test(text)))
    return false;
  return consistentNumbers(source, text);
}
export function consistentNumbers(source: string, text: string) {
  const cited = new Set(source.match(/\d+(?:[.,]\d+)?/g) ?? []);
  const missing = [...text.matchAll(/\d+(?:[.,]\d+)?/g)].filter(
    (m) => !cited.has(m[0]),
  );
  if (!missing.length) return true;
  // Only allow changed padding inside a duration with matching bounds and unit.
  // Identifiers, money and the original cited text keep their exact spelling.
  const claims = durations(text);
  return (
    missing.every((m) =>
      claims.some((d) => m.index >= d.start && m.index < d.end),
    ) && consistentDeadlines(source, text)
  );
}

const units = [
  /^(?:hour|heure|h$)/iu,
  /^(?:business|working|jours? ouvr)/iu,
  /^(?:day|jour|calendar)/iu,
  /^(?:week|semaine)/iu,
  /^(?:month|mois)/iu,
  /^(?:year|an)/iu,
];

function timeRelation(value: string, index: number, length: number) {
  const tail =
    value
      .slice(index + length, index + length + 96)
      .split(/[.!?;\n]|\d/u, 1)[0] ?? "";
  const start =
    value
      .slice(Math.max(0, index - 96), index)
      .split(/[.!?;\n]|\d/u)
      .at(-1) ?? "";
  const before = /\b(?:before|prior to|preceding|avant|précédant)\b/iu;
  const after =
    /(?<!\p{L})(?:after|following|from|après|suivant|à compter de)\b/iu;
  const direction = (s: string) =>
    before.test(s) ? "before" : after.test(s) ? "after" : undefined;
  return direction(tail) ?? direction(start);
}
export function asksForDeadline(prompt: string) {
  return (
    durations(prompt).length > 0 ||
    /\b(?:deadline|time limit|how (?:long|many (?:days|hours|months|weeks))|by when|délai[s]?|date limite|combien de (?:temps|jours|mois|semaines|heures)|jusqu.à quand|sous combien)\b/iu.test(
      prompt,
    )
  );
}
export function statesDeadline(text: string) {
  return (
    durations(text).length > 0 ||
    /(?<!\p{L})(?:no (?:time limit|deadline)|aucun délai|sans délai|immediately|immédiatement|at any time|à tout moment)\b/iu.test(
      text,
    )
  );
}
function durationAmount(token: string) {
  return /^\d+$/u.test(token) ? token.replace(/^0+(?=\d)/u, "") : token;
}

function durations(value: string) {
  // PDF typography must not change the unit or shift the original offsets.
  const matches = value
    .replace(/[\u00a0\u202f]/gu, " ")
    .matchAll(
      /(?<![\p{L}\d_])(?<!\d[.,/-])(?:(?:between|entre)\s+(\d+)\s+(?:and|et)\s+|(\d+)\s*(?:à|to|[-–—])\s*)?(\d+(?:[.,]\d+)?)\s*(?:consecutive |consécutifs? )?((?:working |business |calendar )?days?|jours?(?: ouvr(?:ables?|és?)| calendaires?)?|hours?|heures?|h|weeks?|semaines?|months?|mois|years?|années?|ans?)(?![\p{L}\d_])/giu,
    );
  return [...matches].map((m) => {
    const lower = m[1] ?? m[2];
    return {
      start: m.index,
      end: m.index + m[0].length,
      lower: lower === undefined ? undefined : durationAmount(lower),
      amount: durationAmount(m[3] ?? ""),
      direction: timeRelation(value, m.index, m[0].length),
      unit: units.findIndex((unit) => unit.test(m[4] ?? "")),
      minimum: /at least|au moins|minimum|no earlier than/iu.test(
        value.slice(Math.max(0, m.index - 28), m.index),
      ),
    };
  });
}

const exceptions =
  /\b(?:except|unless|excluding|excludes?|sauf|hors|exclut|exclu[est]?|exception|only if|uniquement si)\b|à moins|à l.exception/iu;
const request =
  /request (?:a |your |the )?refund|refund request|apply for a refund|sur demande|demander (?:un |le )?remboursement|demande de remboursement/iu;
const completion =
  /credited|processed|refund.{0,30}(?:arriv|reach|issued|appear)|receive (?:a |your )?refund|recevrez|remboursé|versé|traité/iu;
const refundStages = [
  request,
  completion,
  /initiat|lanç|lance|déclench/iu,
  /remboursement est effectué|refund is issued/iu,
];
const events = [
  /deliver|livraison|livré/iu,
  /order date|placed the order|date de commande/iu,
  /purchase|achat/iu,
  /payment|paiement/iu,
  /acceptation|approval|approbation/iu,
  /cancellation|annulation/iu,
  /réception|received|receipt of/iu,
  /drop.off|dépôt|dépos/iu,
];
const proportions = [/full|entire|totalité|intégral/iu, /half|moitié|50 ?%/iu];
export function consistentDeadlines(source: string, text: string) {
  const original = durations(source);
  return durations(text).every((a) =>
    original.some(
      (b) =>
        a.amount === b.amount &&
        a.lower === b.lower &&
        !(
          a.direction !== b.direction &&
          (a.direction === "before" || b.direction === "before")
        ) &&
        a.unit === b.unit &&
        a.minimum === b.minimum,
    ),
  );
}
function refundSupported(source: string, text: string) {
  if (exceptions.test(source) !== exceptions.test(text)) return false;
  // Match the time and its triggering event against one statement. A duration
  // elsewhere in the policy may refer to shipping or a partial refund.
  const clauses = statements(source);
  for (const clause of statements(text)) {
    if (!durations(clause).length) continue;
    const required = [...refundStages, ...events, ...proportions].filter(
      (rule) => rule.test(clause),
    );
    if (
      !clauses.some(
        (s) =>
          consistentDeadlines(s, clause) &&
          required.every((rule) => rule.test(s)),
      )
    )
      return false;
  }
  const limits = [
    /express/iu,
    /receipt|reçu|justificatif|proof of purchase|preuve d.achat/iu,
    /defect|défect/iu,
    /download|télécharg/iu,
    /applicable law|loi applicable|droit applicable/iu,
    /unused|not (?:been )?used|inutilisé|pas (?:été )?utilisé/iu,
    /gift cards?|cartes?[- ]cadeaux?/iu,
    /digital|numérique/iu,
    /subscription|abonnement/iu,
  ];
  return limits.every((rule) => !rule.test(source) || rule.test(text));
}

const requestOnly =
  /request (?:account |the )?(?:closure|deletion)|ask .{0,24}to (?:close|delete)|demander (?:la |de )?(?:fermeture|suppression|fermer|supprimer)/iu;
const procedure =
  /deletion request|request deletion|demande de suppression|demande de fermeture/iu;
const customerClosure =
  /(?:you|users?|customers?|members?) (?:can|may) request (?:account )?(?:closure|deletion)|(?:you can|you may)[^.!?]{0,65} or delete your account/iu;
const directClosure =
  /(?:you|users?|customers?|members?|they) (?:can|may|must|have the right to) (?:permanently |also |request (?:the )?)?(?:delet|clos|terminat|cancel|deactiv).{0,35}account|(?:^to |want to |please |request |select .?|choose .?)(?:close|delete|discontinue|deactivate|terminate).{0,30}(?:your|my|the) .{0,16}account|discontinue your account.{0,115}please contact|(?:at your request|request (?:the )?(?:closure|deletion)).{0,45}account|(?:vous pouvez|vous avez le droit de|pour|utilisateur peut|client peut|à votre demande) (?:demander (?:la )?)?(?:supprim|ferm|clôtur|résili).{0,35}compte/iu;
const operatorClosure =
  /(?:we|company|provider|platform|service) (?:may|can|will|reserve).{0,65}(?:clos|terminat|delet).{0,30}account|(?:nous|plateforme|entreprise|service) (?:pouvons|peut|se réserve).{0,55}(?:ferm|supprim|clôtur).{0,32}compte/iu;

const closureControl =
  /(?:click|select|tap|choose|cliquez|sélectionnez).{0,38}(?:close|delete|fermer|supprimer) (?:your |my |mon |votre )?(?:account|compte)/iu;
const managedAccount =
  /(?:account|compte).{0,45}(?:managed|géré).{0,70}(?:can.t|cannot|not allowed|pouvez pas|impossible)/iu;
const recovery = /reactivat|réactiv/iu;
export function closureRestriction(text: string) {
  return (
    managedAccount.test(text) ||
    (recovery.test(text) && durations(text).length > 0)
  );
}
export function closurePriority(text: string) {
  if (closureRestriction(text)) return 3;
  if (!customerAction(text)) return 0;
  if (
    /^(?:you can|you may|vous pouvez|if you want to|to (?:close|delete) your)/iu.test(
      text,
    )
  )
    return 2;
  return 1;
}
function customerAction(q: string) {
  return (
    closureControl.test(q) ||
    customerClosure.test(q) ||
    directClosure.test(q) ||
    /you (?:cannot|can.t|may not) (?:close|delete) your account|(?:vous ne pouvez pas|(?:client|utilisateur) ne peut pas).{0,48}(?:ferm|supprim|clôtur).{0,25}compte/iu.test(
      q,
    )
  );
}
function closureSupported(text: string, quotes: readonly string[]) {
  if (!/account|compte/iu.test(text)) return false;
  // Closing a profile and erasing data can be separate procedures.
  const erasure =
    /(?:delet|eras|remov|supprim|effac).{0,40}(?:your data|personal information|vos données|données personnelles)/iu;
  if (
    erasure.test(text) &&
    !quotes.some((q) => customerAction(q) && erasure.test(q))
  )
    return false;
  if (
    /permanent|définiti/iu.test(text) &&
    !quotes.some((q) => /permanent|définiti/iu.test(q))
  )
    return false;
  if (
    quotes.some((q) => closureRestriction(q) && recovery.test(q)) &&
    (!recovery.test(text) || !durations(text).length)
  )
    return false;
  if (
    quotes.some((q) => managedAccount.test(q)) &&
    !/(?:managed|géré|organi[sz]ation|administrateur)/iu.test(text)
  )
    return false;

  if (
    quotes.some((q) =>
      /need to speak|must contact|devez contacter/iu.test(q),
    ) &&
    !/speak|contact|speaking|talk|contacter|parler/iu.test(text)
  )
    return false;
  const roles = [
    operatorClosure,
    /(?:employer|employeur|responsable|administrator|manager|administrateur) (?:may|can|peut)/iu,
    /(?:employee|employé|collaborateur) (?:can|may|peut)/iu,
  ];
  if (
    roles.some((role) => role.test(text) && !quotes.some((q) => role.test(q)))
  )
    return false;
  if (
    customerAction(text) &&
    !quotes.some(
      (q) =>
        customerAction(q) && (requestOnly.test(text) || !requestOnly.test(q)),
    )
  )
    return false;
  const withdrawal =
    /retir(?:er|ez|ée?) (?:la |votre )?demande|withdraw (?:your |the )?request/iu;
  if (withdrawal.test(text))
    return quotes.some((q) => withdrawal.test(q) && procedure.test(q));
  return (
    customerAction(text) ||
    roles.some((role) => role.test(text)) ||
    quotes.some(customerAction) ||
    (procedure.test(text) && quotes.some((q) => procedure.test(q)))
  );
}

// Keep each named recipient with its own data, even when two disclosures
// are both supported somewhere in the same policy.
const recipients = [
  /advertisers?|annonceurs?/iu,
  /partners?|partenaires?/iu,
  /service providers?|vendors?\b|processors?|prestataires?|fournisseurs?|sous.traitants?/iu,
  /government|authorities|law enforcement|autorités|gouvernement|police/iu,
  /carrier|courier|transporteur/iu,
  /merchant|seller|vendeur/iu,
  /analytics|analyse d.audience/iu,
  /\bbanks?\b|banque/iu,
  /other users|autres utilisateurs/iu,
  /manager|responsable/iu,
  /employer|employeur/iu,
  /organizer|organisateur/iu,
  /driver|chauffeur|livreur/iu,
  /hôtel|hotel/iu,
  /research firm|institut de recherche/iu,
  /identity verifier|vérificateur/iu,
];
const fields = [
  /phone|téléphone/iu,
  /e-?mail|courriel/iu,
  /(?<!email )(?<!e-mail )address|adresse(?! (?:e-?mail|électronique))/iu,
  /passport|passeport/iu,
  /precise location|localisation précise/iu,
  /city|ville/iu,
  /montant|amount/iu,
  /delivery status|statut de livraison/iu,
  /justificatif|proof of address/iu,
  /résultat|result/iu,
  /individual answers|individual survey answers|réponses individuelles/iu,
  /team totals|totaux/iu,
];
const negative = /\b(?:not|never|cannot|pas|jamais|aucun|no)\b|n['’]t\b/iu;
const sale =
  /\b(?:sell|sells|selling|sold|sale|vend|vendons|vendent|vente)\b/iu;
const disclosure =
  /(?:\bshar(?:e|ing)|disclos|transf[eé]|send|sent to|envoy|envoie|(?:managers?|partners?|providers?) receive|provid.{0,60} to |partag|communiqu|transmi|transmet|(?:destinées?|accessibles?) (?:à|aux)|divulgu|accès|access to)/iu;
const statements = (text: string) =>
  text.split(
    /[.!?;]\s+|,? (?:and|et) (?=(?:the |le |la |les |we |nous |send |share |disclose |provide |transmet|partag|envoi))/iu,
  );
function disclosures(quotes: readonly string[]) {
  return quotes
    .flatMap(statements)
    .filter(
      (q) =>
        (/\b(?:data|information|details|données|renseignements|coordonnées|informations)\b/iu.test(
          q,
        ) ||
          fields.some((f) => f.test(q))) &&
        (disclosure.test(q) || sale.test(q)) &&
        !/(?:provide us with|we (?:receive|obtain|collect).{0,60} from |nous (?:collect|recev|obten).{0,60}auprès de)/iu.test(
          q,
        ),
    );
}
function transferSupported(text: string, quotes: readonly string[]) {
  const outbound = disclosures(quotes);
  if (!outbound.length) return false;
  if (
    /refus|withhold|deny consent/iu.test(text) &&
    !outbound.some((q) => /refus|withhold|deny consent/iu.test(q))
  )
    return false;
  return statements(text).every((part) => {
    const named = recipients.filter((r) => r.test(part));
    const attributes = fields.filter((f) => f.test(part));
    const compatible = outbound.filter(
      (q) =>
        negative.test(part) === negative.test(q) &&
        (!sale.test(part) || sale.test(q)),
    );
    if (!compatible.length) return false;
    if (!named.length)
      return attributes.every((f) => compatible.some((q) => f.test(q)));
    return named.every((r) =>
      compatible.some((q) => r.test(q) && attributes.every((f) => f.test(q))),
    );
  });
}

export const simInactivity =
  /inactiv|not used|dormant|inutilis|non.utilis|sans utilisation|without (?:use|an? outgoing|making)|aucun appel/iu;

// A topical match may describe another actor, stage or data field.
// Check a single statement so unrelated facts cannot fill each other's gaps.
export function missingEvidence(
  question: LiveQuestion,
  prompt: string,
  quotes: readonly string[],
) {
  const focus = researchTopic(question, prompt);
  if (!focus) return false;
  if (!quotes.length) return true;
  switch (focus) {
    case "customerClosure":
      return !quotes.some(customerAction);
    case "refundPayment":
    case "refundRequest": {
      const stage =
        focus === "refundRequest"
          ? request
          : /credited|appear|reach|receive (?:a |your )?refund|recevrez|remboursé|remboursons|versé|crédité|arriv|reflect|money back/iu;
      return !quotes
        .flatMap(statements)
        .some(
          (q) =>
            /^(?:no refunds|aucun remboursement|all sales are non.refundable)[.!]?$/iu.test(
              q.trim(),
            ) ||
            (stage.test(q) && durations(q).length > 0),
        );
    }
    case "recipients": {
      const required = [...fields, ...recipients, sale].filter((rule) =>
        rule.test(prompt),
      );
      const outbound = disclosures(quotes);
      if (outbound.some((q) => required.every((rule) => rule.test(q))))
        return false;
      // An explicit limitation can answer a question about a finer level of
      // detail. Keep the named recipient attached to that limitation.
      const aggregate =
        /individual (?:survey )?answers|réponses individuelles/iu.test(prompt)
          ? /team totals|résultats agrégés/iu
          : /precise location|localisation précise/iu.test(prompt)
            ? /city|ville/iu
            : undefined;
      const named = recipients.filter((rule) => rule.test(prompt));
      return !(
        aggregate &&
        named.length &&
        !sale.test(prompt) &&
        outbound.some(
          (q) =>
            /\bonly\b|uniquement|seulement/iu.test(q) &&
            aggregate.test(q) &&
            named.every((rule) => rule.test(q)),
        )
      );
    }
    case "inactiveSim":
      if (!/deactiv|désactiv|résili/iu.test(prompt)) return false;
      return !quotes
        .flatMap(statements)
        .some(
          (q) =>
            /deactiv|désactiv|résili/iu.test(q) &&
            simInactivity.test(q) &&
            (durations(q).length > 0 ||
              /never|jamais|not deactiv|pas désactiv/iu.test(q)),
        );
    default:
      return false;
  }
}

export function supportsReadingClaim(
  question: LiveQuestion,
  prompt: string,
  answer: string,
  quotes: readonly string[],
) {
  if (missingEvidence(question, prompt, quotes)) return false;
  const source = quotes.join(" ");
  const conditions = (value: string) =>
    // "If you want to close" introduces the reader’s goal, not an
    // eligibility requirement. All subsequent conditions still apply.
    question === "close-account"
      ? value.replace(/\bif you want to (?=(?:close|delete) your )/giu, "to ")
      : question === "refund"
        ? value.replace(/\bwhen (?:the |you )/giu, "if ")
        : value;
  if (!consistentTerms(conditions(source), conditions(answer))) return false;
  if (!consistentDeadlines(source, answer)) return false;
  if (question === "refund") return refundSupported(source, answer);
  if (question === "recipients") return transferSupported(answer, quotes);
  if (question === "close-account") return closureSupported(answer, quotes);
  if (
    researchTopic(question, prompt) === "advertising" &&
    /settings|paramètres|réglages/iu.test(answer)
  )
    return quotes.some((text) => /settings|paramètres|réglages/iu.test(text));
  return true;
}
