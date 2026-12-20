import type { Locale } from "@/i18n/messages";

const fr = {
  example: "Exemple fictif",
  changeOffer: "Changer d’offre",
  selectOffer: "Quelle offre vous intéresse ?",
  salesChannel: "Achats sur le site d’Atelier Lumen en France",
  territory: "Périmètre du document",
  watchLogin: "Me connecter pour continuer",
  pending: "Lecture en cours…",
  saving: "Confirmation en cours…",
  selectWatch: "Choisissez au moins un document à suivre.",
  watching: (titles: readonly string[]) =>
    `Vous suivez ${new Intl.ListFormat("fr").format(titles.map((title) => `« ${title} »`))} dans cette démo.`,
  watchMore: "Vous pouvez ajouter d’autres documents.",
  additionalWatch: (n: number) =>
    n === 1
      ? "Un autre document reste à confirmer."
      : `${n} autres documents restent à confirmer.`,
  chooseDocuments: "Sélectionnez une à trois pages.",
  selection: (n: number) =>
    n === 0
      ? "Aucune page sélectionnée"
      : n === 1
        ? "1 page sélectionnée"
        : `${n} pages sélectionnées`,
  atMostThree:
    "Retirez une page pour en choisir une autre. Vous pouvez en lire trois à la fois.",
  custom: "Poser ma propre question",
  moreQuestions: "Afficher les autres questions",
  merchantHint:
    "Modifiez la question et les pages à lire. Votre contrat peut prévoir d’autres conditions.",
  caveat: "Vérifiez que ce passage s’applique à votre offre et à votre pays.",
  exampleQuestion: "Combien de temps mes données sont-elles conservées ?",
  questionPrivacy: "Ne donnez ni noms, ni coordonnées, ni messages privés.",
  invalidQuestion:
    "Posez une question de 5 à 280 caractères, sans lien ni coordonnées.",
  noMeta:
    "Les pages lues ne précisent pas ce que Meta AI fait de vos données. Les règles générales de WhatsApp ne permettent pas de le déduire.",
  metaHelp: "Lire la fiche de WhatsApp sur Meta AI",
  noTraining:
    "Je n’ai trouvé aucun passage qui précise si vos discussions servent à entraîner des modèles d’IA. Le chiffrement des messages ne suffit pas à répondre à cette question.",
  question: "Que voulez-vous savoir ?",
  overview: "Voir toutes les questions",
  aiAnswer: "Explication de Bedrock à vérifier dans les passages cités",
  howItWorks: "Comment fonctionne la lecture ?",
  providerConsent:
    "Les prestataires peuvent recevoir les liens publics, ma question et des extraits.",
  archive:
    "Après confirmation, Context.dev peut recevoir le nom du service, le domaine et les liens publics pour trouver et lire les conditions. Votre question reste hors de cette recherche. Amazon Bedrock peut recevoir votre question et le texte intégral des pages publiques. SilentDiff archive les pages sans les relier à votre compte et utilise un code pour compter chaque navigateur une seule fois.",
  catalogueConsent:
    "J’autorise la lecture des pages sélectionnées, qui pourront être conservées et revérifiées sans m’abonner.",
  required: "(Obligatoire)",
  linkConsent:
    "J’autorise SilentDiff à lire cette page publique et jusqu’à deux pages du même service sur ses conditions, ses tarifs ou la confidentialité. La bibliothèque peut conserver ces pages et les revérifier sans m’abonner.",
  readSelection: "Lire ma sélection",
  readLink: "Lire cette page",
  world: "Monde",
  otherRegions: "Autres pays",
  documents: "Documents disponibles",
  selectLead:
    "Choisissez vos documents et posez votre question. La lecture commence à votre confirmation.",
  multiRegion:
    "Les conditions varient selon le pays. Choisissez les pages qui correspondent à votre situation.",
  watchLater: "Choisir un suivi",
  watchIntro:
    "Pour être averti des changements, choisissez les documents à surveiller dans le catalogue.",
  confirmService: "Quel site utilisez-vous ?",
  needService: "De quel service parlez-vous ?",
  needLink:
    "Je n’ai pas pu identifier le bon site. Pouvez-vous coller son lien officiel ?",
  needTopic:
    "Que voulez-vous vérifier exactement ? Choisissez un sujet ou précisez votre question.",
  detailHint:
    "Votre pays ou votre type de compte peut changer la réponse. Ajoutez-le si c’est utile.",
  directLabel: "Nom du service ou lien public",
  directTitle: "Que voulez-vous vérifier ?",
  directLead:
    "Indiquez le nom exact du service ou collez le lien des conditions à vérifier.",
  limits: "Sans compte. Quatre lectures maximum par navigateur et par réseau.",
  invalidLink:
    "Service non identifié. Collez un lien public complet commençant par https://.",
  unavailable:
    "La lecture est indisponible pour le moment. Réessayez plus tard.",
  expired:
    "Cette lecture n’est plus accessible dans ce navigateur. Vous pouvez soumettre un nouveau lien.",
  another: "Lire un autre lien",
  original: "Source fictive",
  earlier: "Version précédente",
  latest: "Version suivante",
  otherLanguage: "Autre langue",
  compare: "Comparer les passages",
  days: (n: number) => `${n} ${n === 1 ? "jour" : "jours"}`,
  topicFilter: "Questions par thème",
  demoFeedback:
    "Ce signalement de démonstration a été vérifié localement. Il n’a été ni enregistré ni transmis.",
  workspace: "Mon espace",
};

const en: typeof fr = {
  example: "Fictional example",
  changeOffer: "Change plan",
  selectOffer: "Which plan are you considering?",
  salesChannel: "Purchases on the Atelier Lumen website in France",
  territory: "Document scope",
  watchLogin: "Sign in to continue",
  pending: "Reading…",
  saving: "Confirming…",
  selectWatch: "Select at least one document to watch.",
  watching: (titles: readonly string[]) =>
    `You’re watching ${new Intl.ListFormat("en").format(titles.map((title) => `“${title}”`))} in this demo.`,
  watchMore: "You can add more documents.",
  additionalWatch: (n: number) =>
    n === 1
      ? "One more document needs confirmation."
      : `${n} more documents need confirmation.`,
  chooseDocuments: "Select one to three pages.",
  selection: (n: number) =>
    n === 0
      ? "No pages selected"
      : n === 1
        ? "1 page selected"
        : `${n} pages selected`,
  atMostThree:
    "Remove a page to select another. You can read up to three at a time.",
  custom: "Ask my own question",
  moreQuestions: "Show more questions",
  merchantHint:
    "Edit the question and choose your pages. Your contract may have different terms.",
  caveat: "Check whether this passage applies to your plan and country.",
  exampleQuestion: "How long is my data kept?",
  questionPrivacy: "Leave out names, contact details and private messages.",
  invalidQuestion:
    "Ask a question in 5 to 280 characters, without links or contact details.",
  noMeta:
    "The pages reviewed do not say what Meta AI does with your data. WhatsApp’s general rules alone cannot answer this question.",
  metaHelp: "Read WhatsApp’s guide to Meta AI",
  noTraining:
    "I found no passage stating whether your chats are used to train AI models. Message encryption alone cannot answer that question.",
  question: "What would you like to know?",
  overview: "See all questions",
  aiAnswer: "Bedrock explanation — check the cited passages",
  howItWorks: "How does reading work?",
  providerConsent:
    "Service providers may receive public links, my question and excerpts.",
  archive:
    "After confirmation, Context.dev may receive the service name, domain and public links to find and read the terms. Your question stays out of that search. Amazon Bedrock may receive your question and the full text of the public pages. SilentDiff archives pages without linking them to your account and uses a code to count each browser once.",
  catalogueConsent:
    "Read the selected pages. The library may store and recheck them without subscribing me.",
  required: "(Required)",
  linkConsent:
    "I agree to SilentDiff reading this public page and up to two related terms, pricing or privacy pages from the same service. The library may store and recheck these pages without subscribing me.",
  readSelection: "Read selected pages",
  readLink: "Read this page",
  world: "Worldwide",
  otherRegions: "Other regions",
  documents: "Available documents",
  selectLead:
    "Choose the documents that apply to you. SilentDiff will read them once you confirm.",
  multiRegion: "Terms vary by country. Choose the pages that apply to you.",
  watchLater: "Choose a watch",
  watchIntro:
    "To hear about changes, choose the documents to watch in the catalogue.",
  confirmService: "Which site do you use?",
  needService: "Which service are you asking about?",
  needLink:
    "I couldn’t identify the right website. Could you paste its official link?",
  needTopic:
    "What would you like to check? Choose a topic or add detail to your question.",
  detailHint:
    "Your country or account type may affect the answer. Include it if relevant.",
  directLabel: "Service name or public link",
  directTitle: "What would you like to check?",
  directLead:
    "Enter the exact service name or paste a link to the terms you want to check.",
  limits: "No account needed. Up to four readings per browser and network.",
  invalidLink:
    "Service not identified. Paste a full public link starting with https://.",
  unavailable: "Reading is unavailable right now. Please try again later.",
  expired:
    "This reading is no longer available in this browser. You can submit a new link.",
  another: "Read another page",
  original: "Fictional source",
  earlier: "Previous version",
  latest: "Next version",
  otherLanguage: "Other language",
  compare: "Compare passages",
  days: (n: number) => `${n} ${n === 1 ? "day" : "days"}`,
  topicFilter: "Browse by topic",
  demoFeedback:
    "This demo report was checked locally. It wasn’t saved or sent.",
  workspace: "Dashboard",
};

export function sheetCopy(locale: Locale) {
  return locale === "fr" ? fr : en;
}

export function regionLabel(locale: Locale, region: string) {
  if (region === "Global") return sheetCopy(locale).world;
  if (region === "Other regions") return sheetCopy(locale).otherRegions;
  return /^[A-Z]{2}$/.test(region)
    ? (new Intl.DisplayNames([locale], { type: "region" }).of(region) ?? region)
    : region;
}
