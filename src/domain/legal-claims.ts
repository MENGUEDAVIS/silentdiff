// A reviewer can agree with its own draft. Check material qualifications
// independently, even after a successful model review.
const qualifications = [
  [
    /paid files?|fichiers? payants?/iu,
    /acheté|payant|purchased|paid|bought/iu,
    "Limit this statement to the paid file itself.",
  ],
  [
    /other than as allowed above|sauf autorisation/iu,
    /sauf|except|unless|other than|hors des cas|à moins/iu,
    "Refer to the exceptions in the licence without listing them. Sharing or using a file is not permission to resell it.",
  ],
  [
    /responses.{0,65}cannot (?:be recovered|restore)/iu,
    /réponses|responses/iu,
    "Specify the deleted responses. Do not generalize to every kind of data.",
  ],
  [
    /generative (?:artificial intelligence|AI|models?)|(?:IA|intelligence artificielle|modèles?) générati/iu,
    /generative|générati/iu,
    "Limit the answer to generative AI. Do not generalize to all models.",
  ],
  [/enough balance/iu, /balance|solde/iu, "State the balance requirement."],
  [
    /not blacklisted/iu,
    /blacklist|liste noire|bloqu|exclu/iu,
    "Keep the exclusion.",
  ],
  [
    /incapable de terminer le décaissement/iu,
    /impossible|incapable|ne peut|n.a pas pu|échoue|cannot|unable|fails/iu,
    "Only applies if payout CANNOT be completed. Avoid promising recovery.",
  ],
  [/pertes consécutifs/iu, /pertes|losses/iu, "Mention losses."],
  [
    /recipient accepts/iu,
    /accept|accord|consent|agrees/iu,
    "Include the recipient's acceptance.",
  ],
  [
    /funds are still available/iu,
    /disponible|available/iu,
    "State that funds must still be available.",
  ],
  [
    /reasonable effort/iu,
    /efforts? raisonnables?|reasonable effort|fera de son mieux|fera son possible/iu,
    "Use the expression reasonable efforts (efforts raisonnables).",
  ],
  [
    /lawful, non-infringing/iu,
    /licites?|légale?s?|légaux|lawful|légalement détenus/iu,
    "Mention lawful content.",
  ],
  [
    /non-infringing/iu,
    /droits|contrefai|contrefaçon|non.infringing|infraction/iu,
    "Keep the exclusion of infringing content.",
  ],
  [
    /account owner/iu,
    /titulaire|propriétaire|account owner/iu,
    "Identify the account owner.",
  ],
  [
    /standalone basis/iu,
    /isolé|seul|séparément|tel quel|autonome|standalone|on its own|individuel/iu,
    "Distinguish selling an original creation from selling isolated content. State the restriction only for standalone elements.",
  ],
  [/original design/iu, /original/iu, "Preserve the originality requirement."],
  [
    /direct transfer|transfert direct/iu,
    /direct/iu,
    "State eligibility for direct transfers. Use the words « demander l’annulation » for a request, never promise recovery. Omit the dial code entirely.",
  ],
  [/ban is final/iu, /définiti|final/iu, "Mention finality."],
  [
    /does not provide support/iu,
    /support|assistance/iu,
    "State who does not handle these requests and where the article refers the user.",
  ],
  [/by default/iu, /par défaut|by default/iu, "Preserve the default rule."],
  [
    /explicitly opted in/iu,
    /explicite|explicit|opt.in|express[eé]?ment/iu,
    "Mention explicit opt-in in the answer. Refer to the company in the third person.",
  ],
] as const;
const attempts = /\b(\d+) (?:tentatives?|(?:reversal )?attempts?)\b/iu;
const internal = /\b([\p{L}\d]+)-to-\1\b/iu;
const practice =
  /no (?:customer |client )?data (?:is|are) (?:ever )?used|do(?:es)? not use|n.utilis\p{L}* (?:jamais|pas)/iu;
export function qualificationHints(source: string) {
  const hints: string[] = qualifications
    .filter(([trigger]) => trigger.test(source))
    .map(([, , hint]) => hint);
  if (attempts.test(source))
    hints.push("Preserve the number of attempts allowed.");
  if (internal.test(source))
    hints.push("Keep both parties on the named network.");
  if (practice.test(source))
    hints.push("Describe actual practice without inferring legal prohibition.");
  return hints;
}
// A negation inside a qualifier is not a denial of the main right.
function denies(text: string) {
  const predicate = text.replace(
    /\b(?:qui |that |which )(?:ne porte(?:nt)? pas atteinte aux droits|do(?:es)? not infringe)/giu,
    "",
  );
  return /\b(?:not|never|cannot|ne .{0,25}plus|incapable|impossible|no|pas|jamais|aucun|aucune|interdit|forbidden|prohibited)\b|n['’]t\b/iu.test(
    predicate,
  );
}
const userAppeal =
  /\byou (?:can|may|cannot|must|may not) (?:file an |submit an )?appeal|vous (?:pouvez|ne pouvez pas) (?:faire appel|contester)/iu;
const providerAppeal =
  /(?:provider|service|company|platform|entreprise|plateforme) (?:can|may|cannot|must|peut|ne peut pas) (?:appeal|contest|faire appel|déposer un recours)/iu;
// An explicit bar on appeals cannot support a positive recommendation.
export function contradictsAppeal(source: string, text: string) {
  const prohibited =
    /\b(?:cannot|may not|can.t|must not) (?:file an |submit an )?appeal\b|(?:no appeal is (?:allowed|available)|vous ne pouvez pas (?:contester|faire appel)|aucun recours n.est possible)/iu;
  const allowed =
    /\b(?:you (?:can|may|should)|vous pouvez) (?:file an appeal|submit an appeal|appeal|contester|faire appel|déposer un recours)\b|(?:^|[.!?]\s+)(?:file an appeal|submit an appeal|faites appel|déposez un recours)\b/iu;
  return (
    (userAppeal.test(source) && providerAppeal.test(text)) ||
    (prohibited.test(source) && !allowed.test(source) && allowed.test(text))
  );
}
export function compatibleAction(
  source: string,
  answer: string,
  action: string,
) {
  // A restriction on one path need not prohibit a separate documented step.
  // Check the sentences describing the proposed remedy, including other citations.
  const remedy =
    /appeal|contester|recours|faire appel|réexamen|request (?:a )?review/iu;
  const barred =
    /cannot|may not|not allowed|can.t|no (?:right|appeal)|ne .{0,30}pas|aucun|impossible|interdit|sans recours/iu;
  if (remedy.test(action)) {
    const statements = [source, answer]
      .flatMap((s) => s.split(/[.!?]\s+/u))
      .filter((s) => remedy.test(s));
    if (
      statements.some(
        (s) => barred.test(s) && !/^(?:if |si |s’il |s'il )/iu.test(s),
      )
    )
      return false;
    if (
      !source.split(/[.!?]\s+/u).some((s) => remedy.test(s) && !barred.test(s))
    )
      return false;
  } else if (denies(source) || denies(answer)) return false;
  return (
    !/\b(?:form|formulaire)\b/iu.test(action) ||
    /\b(?:form|formulaire)\b/iu.test(source)
  );
}

export function faithfulClaim(source: string, text: string, main: boolean) {
  if (
    /will be able to reverse|can reverse|peut annuler/iu.test(source) &&
    /will reverse|will be reversed|sera annulé|annulera/iu.test(text)
  )
    return false;
  if (contradictsAppeal(source, text)) return false;
  if (main) {
    const limit = attempts.exec(source)?.[1];
    if (limit && attempts.exec(text)?.[1] !== limit) return false;
    const network = internal.exec(source)?.[1];
    if (
      network &&
      (!text.toLowerCase().includes(network.toLowerCase()) ||
        !/both|between|entre|deux|-(?:to|à)-|même réseau|same network/iu.test(
          text,
        ))
    )
      return false;
  }
  if (
    /other than as allowed above|sauf autorisation/iu.test(source) &&
    /resell|revendre|revente|resale/iu.test(source)
  ) {
    // The restriction must stand on its own. A separate sentence can explain
    // why a different right does not grant permission to resell.
    const statements = text.split(/[.!?]\s+/u);
    const otherRight =
      /partag|shar(?:e|ing)|incorpor|intégr|redistrib|adapt|transform|éditeurs?|editors?/iu;
    const deniesPermission =
      /ne (?:vous )?(?:autorise|permet|donne) pas|does not (?:allow|permit|authorize|grant)/iu;
    const resale = /resell|revendre|revente|resale/iu;
    if (
      statements.some(
        (s) =>
          otherRight.test(s) && !(deniesPermission.test(s) && resale.test(s)),
      )
    )
      return false;
    if (
      main &&
      !statements.some(
        (s) =>
          resale.test(s) &&
          !otherRight.test(s) &&
          /licen[cs]/iu.test(s) &&
          denies(s),
      )
    )
      return false;
  }
  if ((main || denies(text)) && denies(source) !== denies(text)) return false;
  if (
    main &&
    qualifications.some(
      ([trigger, required]) => trigger.test(source) && !required.test(text),
    )
  )
    return false;
  if (practice.test(source) && /cannot|can.t|ne peut pas|interdit/iu.test(text))
    return false;
  if (
    /restent protégées|remain protected|aucune action|no action required/iu.test(
      text,
    )
  )
    return false;
  if (
    /direct transfer|transfert direct/iu.test(source) &&
    !/demande|request|tenter|try to/iu.test(text)
  )
    return false;
  if (/\b(?:we|our|ours|nous|nos|notre)\b/iu.test(text)) return false;
  if (
    /reasonable effort/iu.test(source) &&
    /dégradation|vous (?:recevrez|récupérerez)|you will (?:get|receive)/iu.test(
      text,
    )
  )
    return false;
  if (
    /standalone basis/iu.test(source) &&
    /ne pouvez pas (?:re)?vendre (?:un|votre|le) design|cannot (?:re)?sell (?:a|your) design|ne pouvez pas utiliser les designs/iu.test(
      text,
    )
  )
    return false;
  if (
    /\b(?:settings|paramètres|réglages)\b/iu.test(text) &&
    !/settings|paramètres|réglages/iu.test(source)
  )
    return false;
  if (
    /reinstat|rétabli|réactiv|restor/iu.test(text) &&
    !/reinstat|rétabli|réactiv|restor/iu.test(source)
  )
    return false;
  // Do not let generated text supply dial instructions or a changed USSD code.
  if (
    /contactez|contact |appelez|call |envoyez|send /iu.test(text) &&
    !/contact|call |appelez|forward|send |envoyez/iu.test(source)
  )
    return false;
  if (/[*#]\d|\d#/u.test(text)) return false;
  return true;
}
