import type { Locale } from "./messages";

export function silentTips(locale: Locale) {
  const fr = locale === "fr";
  return [
    {
      id: "delete",
      title: fr
        ? "Vous avez désinstallé l’appli. Et le compte ?"
        : "You deleted the app. What about the account?",
      body: fr
        ? "Votre compte peut rester ouvert. Cherchez comment le fermer et combien de temps le service garde vos données après la fermeture."
        : "Your account may still be open. Check how to close it and how long the service keeps your data afterwards.",
      action: fr ? "Vérifier la fermeture du compte" : "Check account closure",
      question: fr
        ? "Comment fermer mon compte et combien de temps mes données seront-elles conservées ensuite ?"
        : "How do I close my account and how long will my data be kept afterwards?",
    },
    {
      id: "export",
      title: fr
        ? "Avant de partir, ouvrez votre archive"
        : "Open your archive before you leave",
      body: fr
        ? "Si le service propose un export, téléchargez-le avant de fermer le compte. Ouvrez quelques fichiers pour vérifier que vos documents et photos sont bien là."
        : "If the service offers an export, download it before closing your account. Open a few files to check that your documents and photos are there.",
      action: fr ? "Chercher les options d’export" : "Find export options",
      question: fr
        ? "Comment récupérer une copie de mes données avant de fermer mon compte ?"
        : "How can I export a copy of my data before closing my account?",
    },
    {
      id: "training",
      title: fr
        ? "Vos messages servent-ils à entraîner l’IA ?"
        : "Can your messages be used to train AI?",
      body: fr
        ? "Les règles peuvent varier entre un compte personnel et une offre professionnelle. Repérez votre formule et cherchez si vous pouvez refuser cet usage."
        : "Personal and business plans can have different rules. Look for your plan and check whether you can opt out.",
      action: fr ? "Vérifier les règles de mon offre" : "Check my plan’s terms",
      question: fr
        ? "Mes messages peuvent-ils servir à entraîner des modèles d’IA avec mon offre ? Puis-je m’y opposer ?"
        : "Can my messages be used to train AI models on my plan? Can I opt out?",
    },
    {
      id: "renewal",
      title: fr
        ? "Votre essai gratuit se termine bientôt ?"
        : "Is your free trial ending soon?",
      body: fr
        ? "Repérez la date du premier prélèvement et le délai pour annuler. Un prix affiché par mois peut correspondre à un paiement annuel."
        : "Look up the first charge date and the cancellation deadline. A monthly rate can mean one payment for the whole year.",
      action: fr ? "Vérifier le renouvellement" : "Check renewal terms",
      question: fr
        ? "Quand l’essai gratuit devient-il payant et jusqu’à quelle date puis-je annuler sans frais ?"
        : "When does my free trial become a paid subscription and when must I cancel to avoid a charge?",
    },
  ] as const;
}

export function tipQuestion(locale: Locale, id: unknown) {
  return silentTips(locale).find((tip) => tip.id === id)?.question;
}
