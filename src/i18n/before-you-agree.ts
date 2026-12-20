import type { Locale } from "@/i18n/messages";
import type {
  AnswerState,
  AnswerValue,
  BuiltAnswer,
  CaptureUse,
  Money,
} from "@/domain/before-you-agree";
import type { SuppliedFinding } from "@/domain/supplied-reading";

export interface BeforeYouAgreeCopy {
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly eyebrow: string;
  readonly title: readonly [string, string];
  readonly intro: string;
  readonly searchLabel: string;
  readonly searchPlaceholder: string;
  readonly searchSubmit: string;
  readonly exampleCta: string;
  readonly reviewTerms: string;
  readonly intentsLabel: string;
  readonly intents: {
    readonly pay: string;
    readonly data: string;
    readonly leave: string;
    readonly all: string;
  };
  readonly takeaways: string;
  readonly questionsTitle: string;
  readonly checkClause: string;
  readonly openOriginal: string;
  readonly closeEvidence: string;
  readonly originalLanguage: string;
  readonly observed: string;
  readonly effectiveUnknown: string;
  readonly section: string;
  readonly context: string;
  readonly notSpecified: string;
  readonly unread: string;
  readonly unavailable: string;
  readonly disagree: string;
  readonly knownWithoutCopy: string;
  readonly catalogueIsNotAnalysis: string;
  readonly unknownName: string;
  readonly unknownUrl: string;
  readonly readOffer: string;
  readonly readConsent: string;
  readonly readSubmit: string;
  readonly readSignIn: string;
  readonly readLimited: string;
  readonly readEmpty: string;
  readonly passagesLead: string;
  readonly suppliedDisclaimer: string;
  readonly choosePublisher: string;
  readonly chooseOffer: string;
  readonly offerPlus: string;
  readonly offerStudio: string;
  readonly readingLanguage: string;
  readonly documentLanguage: string;
  readonly territory: string;
  readonly sources: string;
  readonly gaps: string;
  readonly changes: string;
  readonly watch: string;
  readonly watching: string;
  readonly confirmWatch: string;
  readonly watchNote: string;
  readonly watchDemoLimit: string;
  readonly watchOutsideDemo: string;
  readonly watchNeedsAccount: string;
  readonly watchPartial: string;
  readonly reportError: string;
  readonly reportHint: string;
  readonly reportSubmit: string;
  readonly reportThanks: string;
  readonly reportRejected: string;
  readonly disclaimer: string;
  readonly back: string;
  readonly relatedPrivacy: string;
  readonly privateTitle: string;
  readonly privateBody: string;
  readonly privateConsent: string;
  readonly privateSubmit: string;
  readonly privateNotCollected: string;
  readonly noPaidCall: string;
  readonly conditions: Record<string, string>;
  readonly gapsKeys: Record<string, string>;
  readonly warnings: Record<string, string>;
  readonly states: Record<AnswerState, string>;
  readonly qualities: Record<CaptureUse, string>;
  readonly questions: Record<string, string>;
}

const fr: BeforeYouAgreeCopy = {
  metaTitle: "Avant de dire oui",
  metaDescription:
    "Vérifiez le prix, les remboursements et l’utilisation de vos données avant de vous inscrire.",
  eyebrow: "Où mettez-vous les pieds ?",
  title: ["Avant de", "dire oui."],
  intro:
    "Cherchez un service ou collez un lien public. Posez votre question et vérifiez la réponse dans les passages cités.",
  searchLabel: "Question, nom du service ou lien officiel",
  searchPlaceholder: "Question, service ou lien",
  searchSubmit: "Voir les conditions",
  exampleCta: "Lire la fiche complète",
  reviewTerms: "Voir les conditions",
  intentsLabel: "Vous venez pour",
  intents: {
    pay: "Je veux payer",
    data: "Je veux protéger mes données",
    leave: "Je veux partir",
    all: "Toutes les questions",
  },
  takeaways: "Ce qu’il faut retenir",
  questionsTitle: "Questions",
  checkClause: "Vérifier la clause",
  openOriginal: "Ouvrir le document original",
  closeEvidence: "Fermer",
  originalLanguage: "Langue du passage",
  observed: "Date de collecte",
  effectiveUnknown: "Le passage ne donne pas de date d’effet.",
  section: "Section",
  context: "Phrases autour du passage",
  notSpecified: "Les documents consultés ne précisent pas ce point.",
  unread: "Nous n’avons pas pu lire ce document en entier.",
  unavailable:
    "Nous connaissons cette page, mais nous n’en avons pas encore de copie exploitable.",
  disagree: "Les sources se contredisent. Voici les deux passages.",
  knownWithoutCopy:
    "Nous connaissons cette page, mais nous n’en avons pas encore de copie exploitable.",
  catalogueIsNotAnalysis:
    "Le titre du catalogue n’est pas une analyse. Aucune clause n’est résumée tant qu’une copie exploitable n’a pas été lue.",
  unknownName: "Ce service ne figure pas dans le catalogue.",
  unknownUrl: "Ce lien n’est pas encore dans les documents lus.",
  readOffer:
    "Aucun compte n’est demandé. Après confirmation, SilentDiff ouvre cette page publique et vous montre ce que le texte change pour vous : le prix, le renouvellement, le remboursement et les données, avec la phrase d’origine. Quatre lectures sont possibles depuis ce navigateur, et quatre depuis le même réseau. Notre bibliothèque peut revérifier la page sans vous abonner. Si la page ne livre pas de texte, nous le disons.",
  readConsent:
    "Je demande la lecture de cette page publique. La bibliothèque peut la conserver et la revérifier sans m’abonner.",
  readSubmit: "Lire cette page",
  readSignIn:
    "Connectez-vous pour lancer la lecture. Le lien n’est pas ouvert avant votre confirmation.",
  readLimited:
    "Quatre lectures sont possibles depuis ce navigateur ou cette adresse. Cette limite est atteinte.",
  readEmpty:
    "La page n’a pas fourni de texte exploitable. Aucune clause n’a été déduite.",
  passagesLead:
    "Ces passages abordent le sujet, mais ils ne suffisent pas pour répondre avec certitude.",
  suppliedDisclaimer:
    "Cette lecture reflète les pages récupérées pour vous. Elle ne constitue pas un avis juridique. Cette lecture ne vous abonne à aucune alerte.",
  choosePublisher:
    "Plusieurs éditeurs correspondent. Choisissez le bon avant de continuer.",
  chooseOffer:
    "Deux offres sont décrites. Choisissez-en une : leurs prix ne se mélangent pas.",
  offerPlus: "Lumen Plus · Achat sur le site",
  offerStudio: "Lumen Studio · Achat sur le site",
  readingLanguage: "Langue de lecture",
  documentLanguage: "Langue des passages affichés",
  territory:
    "Ces documents décrivent l’offre d’Atelier Lumen telle qu’elle est rédigée pour la France. Une interface en français ne dit pas quelle règle s’applique à une personne dans un autre pays. Aucune position n’est demandée.",
  sources: "Documents consultés",
  gaps: "Ce qui manque ou n’a pas pu être lu",
  changes: "Changement confirmé entre deux copies",
  watch: "Suivre ces documents",
  watching: "Déjà suivi",
  confirmWatch: "Confirmer le suivi",
  watchNote:
    "Ouvrir cette fiche ne vous abonne pas aux alertes. Cochez les pages, puis confirmez. Un refus laisse la lecture disponible.",
  watchDemoLimit:
    "Dans la démo, aucune page n’est relue chez l’éditeur et aucun e-mail n’est envoyé. Le suivi reste dans cet espace jusqu’au redémarrage.",
  watchOutsideDemo:
    "Cette source fictive ne peut pas être collectée hors du mode démo. Aucune demande payante n’est envoyée.",
  watchNeedsAccount:
    "La connexion sert à retrouver ce choix. Elle ne lance pas le suivi tant que vous n’avez pas confirmé.",
  watchPartial:
    "Chaque page a son propre résultat. Une page refusée n’inscrit pas les autres deux fois.",
  reportError: "Signaler une erreur",
  reportHint:
    "Décrivez l’erreur sans indiquer votre nom, votre e-mail ou un numéro de dossier. Le message reste court et n’est pas transmis à l’éditeur.",
  reportSubmit: "Envoyer le signalement",
  reportThanks:
    "Le signalement est enregistré. Il ne contient pas d’adresse personnelle.",
  reportRejected:
    "Le signalement n’a pas été gardé. Retirez toute adresse personnelle et réessayez plus tard.",
  disclaimer:
    "Cette fiche résume les documents consultés. Elle ne constitue pas un avis juridique. Atelier Lumen est un éditeur fictif.",
  back: "Toutes les lectures",
  relatedPrivacy:
    "Instagram et Messenger n’ont pas de copie séparée ici. La politique listée pour Meta dit couvrir aussi ces services. Ouvrez Meta seulement si c’est le document que vous cherchez.",
  privateTitle: "Une lecture personnelle",
  privateBody:
    "Collez le lien public d’une page. Rien n’est ouvert tant que vous n’avez pas confirmé, et aucun compte n’est demandé. La lecture montre ce que ces conditions changent pour vous. Quatre demandes depuis ce navigateur, et quatre depuis le même réseau.",
  privateConsent:
    "Je demande la lecture de cette page publique. La bibliothèque peut la conserver et la revérifier sans m’abonner.",
  privateSubmit: "Lire cette page",
  privateNotCollected:
    "Cette adresse n’est pas dans les documents autorisés. Aucune collecte n’a été lancée et l’adresse n’est pas conservée.",
  noPaidCall: "Cette lecture n’appelle aucun service payant.",
  conditions: {
    trial_is_not_refund_deadline:
      "L’essai de 7 jours précède le paiement. Ce n’est pas le délai de remboursement.",
    store_billed_by_store:
      "Un achat via l’App Store ou Google Play est facturé par la boutique, pas comme sur le site.",
    store_refund_follows_store:
      "Le remboursement d’un achat en boutique suit les règles de la boutique.",
    cancellation_is_not_a_refund:
      "Annuler le renouvellement ne donne pas droit au remboursement des sommes déjà payées.",
    cancel_before_renewal_date:
      "Le renouvellement peut être arrêté avant la date de reconduction, depuis le compte sur le site.",
    assistant_is_not_training:
      "L’assistant qui répond dans le produit n’est pas une autorisation d’entraînement.",
    optional_improve_lumen:
      "L’entraînement n’est prévu que si l’option facultative Améliorer Lumen est activée.",
    enterprise_excluded:
      "Les comptes Entreprise ne peuvent pas activer cette option.",
    identity_document_support_only:
      "Une pièce d’identité jointe à une demande d’aide sert à la vérifier, puis le texte prévoit une suppression sous 30 jours.",
    residual_backups:
      "La licence prend fin avec le compte, sous réserve de sauvegardes résiduelles.",
    cancel_is_not_deletion:
      "Annuler l’abonnement laisse le compte ouvert. Ce n’est pas une suppression.",
    invoices_kept_five_years:
      "Après suppression du compte, les factures peuvent être conservées 5 ans.",
    backups_may_remain_30_days:
      "Les sauvegardes ne sont pas effacées immédiatement et peuvent rester jusqu’à 30 jours.",
  },
  gapsKeys: {
    reviewed_corpus_only:
      "Cette absence vaut seulement pour les copies intégralement lues, pas pour les pages manquantes.",
    contacts_not_specified:
      "Les documents lus ne disent pas ce qu’il advient du carnet d’adresses ou des contacts.",
  },
  warnings: {
    simulated_publisher:
      "Atelier Lumen est un exemple fictif, pas une entreprise réelle.",
    not_legal_advice:
      "Cette fiche résume les documents consultés. Elle ne constitue pas un avis juridique.",
    territory_is_document_scope:
      "Le périmètre est celui écrit dans les documents, pas le pays de la personne qui lit.",
    other_language_available:
      "Une copie officielle existe aussi dans l’autre langue. Le passage affiché est celui de la langue de lecture.",
    paused_source:
      "Une source est en pause. Son texte n’est pas utilisé, même s’il a déjà été mis en cache.",
    partial_source:
      "Une page n’a pas pu être lue en entier. Elle ne sert pas à conclure.",
    expired_source:
      "Une copie est expirée. Elle n’est pas présentée comme le texte actuel.",
    restricted_source:
      "Une page est à accès restreint. Son contenu n’est pas affiché.",
    unavailable_source:
      "Une page connue n’a pas pu être lue. Cet échec n’est pas le retrait d’une clause.",
    sources_disagree: "Deux copies exploitables ne disent pas la même chose.",
  },
  states: {
    documented: "Indiqué dans les documents",
    conditional: "Indiqué, avec des conditions",
    conflicting: "Sources en désaccord",
    not_found_in_reviewed_documents: "Non précisé dans les documents lus",
    insufficient_evidence: "Extraits à vérifier",
    unavailable: "Copie indisponible",
  },
  qualities: {
    complete_capture: "Copie lisible",
    partial_capture: "Copie incomplète",
    source_unavailable: "Page inaccessible",
    access_restricted: "Accès restreint",
    paused: "En pause",
    expired: "Copie expirée",
  },
  questions: {
    price: "Combien vais-je payer ?",
    renewal: "Mon abonnement se renouvelle-t-il tout seul ?",
    refund: "Puis-je être remboursé ?",
    "data-collected": "Comment mes données sont-elles utilisées ?",
    recipients: "Qui reçoit mes données ?",
    messages: "Que fait le service de mes discussions ?",
    "message-training":
      "Mes discussions servent-elles à entraîner des modèles d’IA ?",
    custom: "Autre question",
    "ai-training": "Mes contenus servent-ils à entraîner des modèles d’IA ?",
    "sensitive-data": "Qu’en est-il de mes données sensibles ?",
    "content-rights": "Quels droits est-ce que j’accorde sur mes créations ?",
    "close-account": "Comment fermer mon compte et que restera-t-il ?",
    contact: "Qui contacter en cas de problème ?",
  },
};

const en: BeforeYouAgreeCopy = {
  metaTitle: "Before You Agree",
  metaDescription:
    "Check pricing, refunds and how your data is used before you sign up.",
  eyebrow: "Where are you about to step?",
  title: ["Before", "you agree."],
  intro:
    "Find a service or paste a public link. Ask your question and check the answer against the quoted passages.",
  searchLabel: "Question, service name or official link",
  searchPlaceholder: "Question, service or link",
  searchSubmit: "Review terms",
  exampleCta: "Read the full example",
  reviewTerms: "Review terms",
  intentsLabel: "You are here to",
  intents: {
    pay: "Before I pay",
    data: "My data",
    leave: "Leaving the service",
    all: "All questions",
  },
  takeaways: "Key takeaways",
  questionsTitle: "Questions",
  checkClause: "Check the clause",
  openOriginal: "Open original document",
  closeEvidence: "Close",
  originalLanguage: "Language of this passage",
  observed: "Collected",
  effectiveUnknown: "The passage does not state an effective date.",
  section: "Section",
  context: "Sentences around the passage",
  notSpecified: "The documents reviewed don’t specify this.",
  unread: "We couldn’t read the full document.",
  unavailable: "We found this page, but we don’t have a usable copy yet.",
  disagree: "The sources disagree. Compare the two passages.",
  knownWithoutCopy: "We found this page, but we don’t have a usable copy yet.",
  catalogueIsNotAnalysis:
    "A catalogue title is not an analysis. No clause is summarised until a usable copy has been read.",
  unknownName: "No approved publisher matches this search.",
  unknownUrl: "This link is not in the pages already read.",
  readOffer:
    "No account is required. After you confirm, SilentDiff opens this public page and shows what the text would change for you: price, renewal, refunds and data, with the original sentence. Four readings are available from this browser, and four from the same network. Our library may recheck the page without subscribing you. If the page returns no text, we say so.",
  readConsent:
    "Read this public page. The library may store and recheck it without subscribing me.",
  readSubmit: "Read this page",
  readSignIn:
    "Sign in to start the reading. The link is not opened before you confirm.",
  readLimited:
    "Four readings are available from this browser or this network. That limit has been reached.",
  readEmpty: "The page did not return usable text. No clause was inferred.",
  passagesLead:
    "These passages touch on the topic but don’t fully answer your question.",
  suppliedDisclaimer:
    "This reading reflects the pages fetched for you. It isn’t legal advice. This reading does not subscribe you to alerts.",
  choosePublisher:
    "Several publishers match. Choose the right one before continuing.",
  chooseOffer:
    "Two offers are described. Choose one: their prices are not combined.",
  offerPlus: "Lumen Plus · Website purchase",
  offerStudio: "Lumen Studio · Website purchase",
  readingLanguage: "Reading language",
  documentLanguage: "Language of the passages shown",
  territory:
    "These documents describe Atelier Lumen’s offer as written for France. An English interface does not decide which rule applies to a person in another country. No location is requested.",
  sources: "Documents reviewed",
  gaps: "What is missing or could not be read",
  changes: "Confirmed change between two copies",
  watch: "Watch these documents",
  watching: "Already watching",
  confirmWatch: "Confirm watching",
  watchNote:
    "Opening this page does not start a personal watch. Tick the pages, then confirm. Saying no leaves the reading available.",
  watchDemoLimit:
    "In the demo, no page is fetched from the publisher and no email is sent. The watch stays in this workspace until restart.",
  watchOutsideDemo:
    "This fictional source cannot be collected outside demo mode. No paid request is sent.",
  watchNeedsAccount:
    "Signing in restores this choice. It does not start the watch until you confirm.",
  watchPartial:
    "Each page has its own result. A refused page is not subscribed twice.",
  reportError: "Report an error",
  reportHint:
    "Describe the error without your name, email or case number. The note stays short and is not sent to the publisher.",
  reportSubmit: "Send report",
  reportThanks: "The report is stored. It does not include a personal address.",
  reportRejected:
    "The report was not kept. Remove any personal address and try again later.",
  disclaimer:
    "This summary reflects the documents reviewed. It isn’t legal advice. Atelier Lumen is a fictional publisher.",
  back: "All readings",
  relatedPrivacy:
    "Instagram and Messenger do not have a separate copy here. The policy listed for Meta says it also covers those services. Open Meta only if that is the document you want.",
  privateTitle: "A personal reading",
  privateBody:
    "Paste a public link. Nothing is opened until you confirm, and no account is required. The reading shows what those terms would change for you. Four requests from this browser, and four from the same network.",
  privateConsent:
    "Read this public page. The library may store and recheck it without subscribing me.",
  privateSubmit: "Read this page",
  privateNotCollected:
    "This address is not in the allowed documents. No collection was started and the address was not stored.",
  noPaidCall: "This reading does not call a paid service.",
  conditions: {
    trial_is_not_refund_deadline:
      "The 7-day trial comes before payment. It is not the refund deadline.",
    store_billed_by_store:
      "A purchase through the App Store or Google Play is billed by the store, not like the website.",
    store_refund_follows_store:
      "A store purchase is refunded under the store’s rules.",
    cancellation_is_not_a_refund:
      "Cancelling renewal does not refund amounts already paid.",
    cancel_before_renewal_date:
      "Renewal can be stopped before the renewal date, from the account on the website.",
    assistant_is_not_training:
      "The in-product assistant is not permission to train models.",
    optional_improve_lumen:
      "Training is described only if the optional Improve Lumen setting is turned on.",
    enterprise_excluded: "Enterprise accounts cannot turn this setting on.",
    identity_document_support_only:
      "An identity document attached to a support request is used to check it, then the text says it is deleted within 30 days.",
    residual_backups:
      "The licence ends with the account, subject to residual backups.",
    cancel_is_not_deletion:
      "Cancelling the subscription leaves the account open. It is not deletion.",
    invoices_kept_five_years:
      "After account deletion, invoices may be kept for 5 years.",
    backups_may_remain_30_days:
      "Backups are not erased immediately and may remain for up to 30 days.",
  },
  gapsKeys: {
    reviewed_corpus_only:
      "This gap applies only to the copies that were fully read, not to missing pages.",
    contacts_not_specified:
      "The documents that were read do not say what happens to an address book or contacts.",
  },
  warnings: {
    simulated_publisher:
      "Atelier Lumen is a fictional example, not a real company.",
    not_legal_advice:
      "This summary reflects the documents reviewed. It isn’t legal advice.",
    territory_is_document_scope:
      "The scope is the one written in the documents, not the reader’s country.",
    other_language_available:
      "An official copy also exists in the other language. The passage shown is the one for the reading language.",
    paused_source:
      "A source is paused. Its text is not used, including after it was cached.",
    partial_source:
      "A page could not be read in full. It is not used for a conclusion.",
    expired_source: "A copy has expired. It is not shown as the current text.",
    restricted_source:
      "A page is access-restricted. Its contents are not shown.",
    unavailable_source:
      "A known page could not be read. That failure is not the removal of a clause.",
    sources_disagree: "Two usable copies do not say the same thing.",
  },
  states: {
    documented: "Stated in the documents",
    conditional: "Stated, with conditions",
    conflicting: "Sources disagree",
    not_found_in_reviewed_documents: "Not specified in the documents read",
    insufficient_evidence: "Review the wording",
    unavailable: "No usable copy",
  },
  qualities: {
    complete_capture: "Readable copy",
    partial_capture: "Incomplete copy",
    source_unavailable: "Page unreachable",
    access_restricted: "Access restricted",
    paused: "Paused",
    expired: "Expired copy",
  },
  questions: {
    price: "What will I pay?",
    renewal: "Will my subscription renew automatically?",
    refund: "Can I get a refund?",
    "data-collected": "How is my data used?",
    recipients: "Who receives my data?",
    messages: "What does the service do with my chats?",
    "message-training": "Are my chats used to train AI models?",
    custom: "Other question",
    "ai-training": "Can my content be used to train AI models?",
    "sensitive-data": "What happens to my sensitive data?",
    "content-rights": "What rights do I grant over my content?",
    "close-account": "How do I close my account and what remains?",
    contact: "Who can I contact for help?",
  },
};

export function beforeYouAgreeCopy(locale: Locale): BeforeYouAgreeCopy {
  return locale === "fr" ? fr : en;
}

export function formatMoney(
  amount: string,
  currency: Money["currency"] | "GBP",
  locale: Locale,
): string {
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(amount)) return `${amount} ${currency}`;
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-GB", {
    style: "currency",
    currency,
    minimumFractionDigits: amount.includes(".") ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

function priceSentence(
  value: Extract<AnswerValue, { kind: "price" }>,
  locale: Locale,
): string {
  const shown = formatMoney(
    value.displayed.amount,
    value.displayed.currency,
    locale,
  );
  const billed = formatMoney(
    value.billed.amount,
    value.billed.currency,
    locale,
  );
  if (value.billed.cadence === "once" && value.billed.period === "year") {
    return locale === "fr"
      ? `${shown} par mois, facturés en une fois à hauteur de ${billed} par an.`
      : `${shown} per month, charged once at ${billed} per year.`;
  }
  return locale === "fr"
    ? `${shown} par mois, débités chaque mois à hauteur de ${billed}.`
    : `${shown} per month, charged every month at ${billed}.`;
}

export function suppliedLead(item: SuppliedFinding, locale: Locale): string {
  const copy = beforeYouAgreeCopy(locale);
  if (item.state === "conflicting") return copy.disagree;
  if (item.state === "not_found_in_reviewed_documents")
    return copy.notSpecified;
  if (!item.summary || item.presentation !== "conclusion")
    return copy.passagesLead;
  const summary = item.summary;
  if (summary.kind === "data_uses") {
    const meanings =
      locale === "fr"
        ? {
            personalization:
              "X utilise les informations recueillies pour personnaliser votre fil, notamment les contenus, les publicités et les comptes suggérés.",
            advertising:
              "Selon vos réglages, X utilise vos informations pour adapter les publicités et les contenus sponsorisés.",
            training:
              "X indique aussi pouvoir utiliser les informations recueillies et des informations publiques pour entraîner ses modèles d’IA, aux fins prévues dans sa politique.",
            shared:
              "Meta AI peut lire ce que vous lui partagez. Vos messages personnels restent chiffrés de bout en bout.",
            replies:
              "Meta peut utiliser ce que vous lui envoyez pour vous répondre ou améliorer ses modèles d’IA.",
          }
        : {
            personalization:
              "X uses the information it collects to personalize the content, ads and account suggestions you see.",
            advertising:
              "Depending on your settings, X uses your information to tailor ads and sponsored content.",
            training:
              "X says it may use the information it collects and publicly available information to train its AI models for the purposes in its policy.",
            shared:
              "Meta AI can read what you share with it. Your personal messages remain end-to-end encrypted.",
            replies:
              "Meta may use what you send it to answer you or improve its AI models.",
          };
    return summary.uses.map((use) => meanings[use]).join(" ");
  }
  if (summary.kind === "processor_exclusion")
    return locale === "fr"
      ? "Cette politique ne couvre pas les données que le service traite pour votre compte. Avant d’importer votre fichier clients, vérifiez dans votre contrat à quelles fins le service peut utiliser les coordonnées et combien de temps il les conserve."
      : "This policy does not cover data the service processes on your behalf. Before uploading your customer list, check your contract for how the service may use those details and how long it keeps them.";
  if (summary.kind === "price") {
    const amount = formatMoney(summary.amount, summary.currency, locale);
    return locale === "fr"
      ? summary.period === "month"
        ? `${amount} par mois.`
        : `${amount} par an.`
      : summary.period === "month"
        ? `${amount} per month.`
        : `${amount} per year.`;
  }
  if (summary.kind === "renews") {
    return locale === "fr"
      ? "Le texte dit que l’abonnement se renouvelle automatiquement."
      : "The text says the subscription renews automatically.";
  }
  if (summary.kind === "no_refund") {
    return locale === "fr"
      ? "Le texte dit qu’il n’y a pas de remboursement."
      : "The text says there is no refund.";
  }
  const start =
    locale === "fr"
      ? summary.from === "payment"
        ? "après le paiement"
        : "après l’achat"
      : summary.from === "payment"
        ? "after payment"
        : "after purchase";
  const condition = summary.onlyIfUnused
    ? locale === "fr"
      ? " seulement si le service n’a pas été utilisé"
      : " only if the service has not been used"
    : "";
  return locale === "fr"
    ? `Vous avez ${summary.days} ${summary.days === 1 ? "jour" : "jours"} ${start} pour demander un remboursement${condition}.`
    : `You have ${summary.days} ${summary.days === 1 ? "day" : "days"} ${start} to request a refund${condition}.`;
}

export function answerLead(item: BuiltAnswer, locale: Locale): string {
  const copy = beforeYouAgreeCopy(locale);
  if (item.state === "conflicting") return copy.disagree;
  if (item.presentation !== "conclusion" || !item.value) {
    if (item.state === "not_found_in_reviewed_documents")
      return copy.notSpecified;
    if (item.state === "unavailable") return copy.unavailable;
    return copy.unread;
  }
  const source = item.evidence[0]?.documentTitle;
  const prefix = source
    ? locale === "fr"
      ? `Dans « ${source} » : `
      : `In “${source}”: `
    : "";
  const value = item.value;
  switch (value.kind) {
    case "price":
      return prefix + priceSentence(value, locale);
    case "renewal":
      return (
        prefix +
        (locale === "fr"
          ? "L’abonnement se renouvelle automatiquement chaque année. L’arrêter ne rembourse pas les sommes déjà payées."
          : "The subscription renews automatically each year. Stopping it does not refund amounts already paid.")
      );
    case "refund":
      return (
        prefix +
        (locale === "fr"
          ? `Vous avez ${value.days} jours après le paiement pour demander un remboursement, seulement si vous n’avez pas utilisé le service.`
          : `You have ${value.days} days after payment to request a refund, only if you haven’t used the service.`)
      );
    case "data":
      return (
        prefix +
        (locale === "fr"
          ? "L’adresse du compte est obligatoire pour fournir le service et envoyer les factures. Le contenu enregistré est facultatif et sert à l’afficher."
          : "The account email is required to provide the service and send invoices. Saved content is optional and is used to display it.")
      );
    case "recipients":
      return (
        prefix +
        (locale === "fr"
          ? "Les paiements sont transmis à Lumen Pay. Les documents lus ne décrivent pas de vente à des partenaires publicitaires."
          : "Payments are sent to Lumen Pay. The documents read do not describe a sale to advertising partners.")
      );
    case "ai":
      return (
        prefix +
        (locale === "fr"
          ? "Par défaut, les contenus ne servent pas à entraîner des modèles. L’assistant du produit n’est pas cette autorisation. Une option facultative existe, et les comptes Entreprise en sont exclus."
          : "By default, content is not used to train models. The in-product assistant is not that permission. An optional setting exists, and Enterprise accounts are excluded.")
      );
    case "rights":
      return (
        prefix +
        (locale === "fr"
          ? "Vous conservez vos droits. La licence d’hébergement dure le temps du compte, puis prend fin sous réserve des sauvegardes."
          : "You keep your rights. The hosting licence lasts while the account exists, then ends subject to backups.")
      );
    case "close":
      return (
        prefix +
        (locale === "fr"
          ? "Annuler l’abonnement laisse le compte ouvert. La suppression se demande sur la page Compte. Les factures peuvent rester 5 ans et les sauvegardes jusqu’à 30 jours."
          : "Cancelling the subscription leaves the account open. Deletion is requested on the Account page. Invoices may remain for 5 years and backups for up to 30 days.")
      );
    case "contact":
      return (
        prefix +
        (locale === "fr"
          ? `Écrivez à ${value.email}. La page d’aide officielle est indiquée dans le passage.`
          : `Write to ${value.email}. The official help page is the one named in the passage.`)
      );
    default:
      return copy.notSpecified;
  }
}
