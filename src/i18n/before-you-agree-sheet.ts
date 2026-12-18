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
  noTraining:
    "Je n’ai trouvé aucun passage qui précise si vos discussions servent à entraîner des modèles d’IA. Le chiffrement des messages ne suffit pas à répondre à cette question.",
  question: "Que voulez-vous savoir ?",
  overview: "Voir toutes les questions",
  aiAnswer: "Explication de Bedrock à vérifier dans les passages cités",
  howItWorks: "Comment fonctionne la lecture ?",
  providerConsent:
    "Les prestataires peuvent recevoir les liens publics, ma question et des extraits.",
  archive:
    "Après confirmation, Context.dev peut recevoir le domaine et les liens publics pour trouver et lire les conditions. Votre question reste hors de cette recherche. Amazon Bedrock peut recevoir la question et des extraits. SilentDiff archive les pages sans les relier à votre compte et utilise un code pour compter chaque navigateur une seule fois.",
  catalogueConsent:
    "J’autorise la lecture des pages sélectionnées, sans activer de suivi.",
  required: "(Obligatoire)",
  linkConsent:
    "J’autorise SilentDiff à lire cette page publique et jusqu’à deux pages juridiques liées du même site. Aucun suivi ne sera créé.",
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
  directLabel: "Lien de la page publique",
  directTitle: "Lire une page",
  directLead:
    "Collez le lien des conditions, des tarifs ou de la politique de confidentialité qui vous intéressent.",
  limits: "Sans compte. Quatre lectures maximum par navigateur et par réseau.",
  invalidLink:
    "Vérifiez l’adresse. Utilisez un lien public complet qui commence par https://.",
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
  noTraining:
    "I found no passage stating whether your chats are used to train AI models. Message encryption alone cannot answer that question.",
  question: "What would you like to know?",
  overview: "See all questions",
  aiAnswer: "Bedrock explanation — check the cited passages",
  howItWorks: "How does reading work?",
  providerConsent:
    "Service providers may receive public links, my question and excerpts.",
  archive:
    "After confirmation, Context.dev may receive the domain and public links to find and read the terms. Your question stays out of that search. Amazon Bedrock may receive your question and excerpts. SilentDiff archives pages without linking them to your account and uses a code to count each browser once.",
  catalogueConsent:
    "I want to read the selected pages without starting a watch.",
  required: "(Required)",
  linkConsent:
    "I agree to SilentDiff reading this public page and up to two related legal pages on the same website. No watch will start.",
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
  directLabel: "Public page URL",
  directTitle: "Read a page",
  directLead:
    "Paste a link to the terms, pricing page or privacy policy you want to check.",
  limits: "No account needed. Up to four readings per browser and network.",
  invalidLink:
    "Check the address. Enter a full public link starting with https://.",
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
