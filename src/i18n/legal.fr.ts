import { HOSTED_SERVICE, type LegalDocuments } from "@/i18n/legal";

const { operator, domain, contact } = HOSTED_SERVICE;

export const legalFR: LegalDocuments = {
  terms: {
    intro:
      "Un abonnement change de prix. Une clause disparaît. SilentDiff vous aide à retrouver les passages qui ont changé entre deux lectures d’une page publique. Voici ce que vous pouvez attendre du service et les règles à respecter pour l’utiliser.",
    sections: [
      {
        id: "service",
        title: "Qui exploite SilentDiff",
        paragraphs: [
          `Le collectif international ${operator} (« nous ») exploite le service hébergé sur ${domain}. Ces conditions régissent votre utilisation de ce site. Les personnes qui installent le logiciel sur leur propre serveur définissent les règles de leur service.`,
          "Vous pouvez consulter le catalogue et la documentation sans compte. En créant un compte, vous acceptez ces conditions. Si vous agissez pour une organisation, assurez-vous d’avoir l’autorisation de l’engager. Vous devez avoir la capacité de conclure cet accord ou disposer de l’autorisation requise par la loi qui vous protège.",
        ],
      },
      {
        id: "account",
        title: "Votre compte",
        paragraphs: [
          "Utilisez une adresse que vous contrôlez. Selon les options affichées, vous pouvez choisir un mot de passe, Google ou Context.dev. Lors d’une première connexion, un fournisseur d’identité peut permettre la création de votre compte. Nous pouvons demander une confirmation de votre adresse avant d’activer un suivi.",
          "Si vous avez déjà un compte, connectez-vous par votre méthode habituelle pour y associer Google depuis votre profil. Gardez vos moyens de connexion et vos liens de récupération confidentiels. En cas d’accès suspect, changez votre mot de passe si vous en avez un et prévenez-nous rapidement.",
        ],
      },
      {
        id: "monitoring",
        title: "Ce que mesure un suivi",
        paragraphs: [
          "Vous sélectionnez une page et confirmez le suivi. Vérifiez le domaine, la langue, le territoire et l’offre visée. Une même entreprise peut publier plusieurs textes. Une suggestion du catalogue peut devenir obsolète.",
          "Pour une nouvelle source, la première lecture exploitable sert de référence. Nous comparons les textes des lectures suivantes. Si plusieurs personnes suivent une même page, elles peuvent partager la référence et les vérifications. L’accès à une comparaison dépend de votre suivi au moment du changement.",
          "La date affichée indique quand SilentDiff a observé un écart. L’éditeur peut avoir publié le texte plus tôt ou décidé qu’il s’appliquerait plus tard. L’inscription ne reconstitue pas les versions antérieures.",
        ],
      },
      {
        id: "duration",
        title: "Durée, gratuité et alertes",
        paragraphs: [
          "Le service hébergé est actuellement gratuit. Le suivi est limité dans le temps. Vérifiez son échéance dans votre espace. Vous pouvez le mettre en pause, le reprendre, l’annuler ou le renouveler manuellement. L’expiration ne déclenche aucun paiement. Une éventuelle offre payante exigerait votre accord préalable sur son prix et ses conditions.",
          "Les vérifications sont périodiques, en principe quotidiennes. Les quotas disponibles peuvent limiter les nouvelles recherches et les suivis. Un refus d’accès, une redirection, un contenu chargé par script ou une panne peuvent retarder ou empêcher la lecture. Une modification survenue puis annulée entre deux passages peut nous échapper.",
          "La première lecture sert de référence. Lors de l’ajout d’un suivi ou dans votre profil, vous pouvez demander des e-mails pour les changements et les échecs répétés de lecture. Vous pouvez les tester ou les couper sans arrêter vos suivis. Un message peut être retardé ou filtré. Les liens de récupération restent disponibles.",
        ],
      },
      {
        id: "interpretation",
        title: "Comment interpréter une alerte",
        paragraphs: [
          "Un menu déplacé ou une ponctuation différente peut apparaître dans la comparaison. Un résumé automatique peut oublier une exception ou suggérer à tort une conséquence. Consultez les extraits et la page officielle, surtout avant une résiliation, un paiement ou une décision juridique.",
          "Une comparaison ou un résumé ne permet pas de certifier la validité d’un texte ou les intentions de son auteur. Si vous avez besoin d’un avis juridique, consultez un professionnel qualifié. Une page peut avoir changé sans que vous receviez d’alerte. L’absence d’annonce publique ne permet pas de savoir si l’éditeur vous a écrit personnellement.",
        ],
      },
      {
        id: "rules",
        title: "Pages et usages autorisés",
        paragraphs: [
          "Proposez uniquement des pages publiques dont la consultation automatisée est autorisée. Respectez les droits des personnes et des éditeurs ainsi que les conditions d’accès du site. Si une page exige un compte ou un lien personnel, ne la soumettez pas.",
        ],
        details: [
          [
            "Liens confidentiels",
            "N’envoyez jamais de jeton, de mot de passe, d’URL signée, de dossier médical, de facture nominative ou d’autre document privé. Vérifiez aussi les paramètres après le point d’interrogation.",
          ],
          [
            "Respect des personnes",
            "N’utilisez pas le service pour constituer des dossiers sur des personnes, les harceler ou exposer des informations sensibles.",
          ],
          [
            "Sécurité et ressources",
            "Ne contournez pas les contrôles d’accès, les limites ou les protections d’un site. N’essayez pas de lire les suivis d’autrui, de perturber le service ou d’en détourner les ressources.",
          ],
        ],
      },
      {
        id: "content",
        title: "Droits sur les textes et le logiciel",
        paragraphs: [
          "Les éditeurs et autres titulaires conservent leurs droits sur les documents et les marques. Leur présence dans le catalogue ne signifie pas qu’ils cautionnent SilentDiff. Vérifiez vos droits avant de republier des extraits.",
          "Vous conservez vos droits sur les libellés que vous saisissez. Vous nous autorisez à les enregistrer et à les utiliser pour identifier, mutualiser et présenter les sources suivies. Signalez tout contenu à corriger ou à retirer en indiquant l’URL publique, le passage et le motif de votre demande.",
          "Le code de SilentDiff est distribué sous licence Apache 2.0. Cette licence ne donne aucun droit supplémentaire sur les textes surveillés, les marques ou les services de tiers. Le programme ambassadeur de Context.dev fournit des crédits au projet pour la découverte et la surveillance de pages.",
        ],
        links: [
          [
            "Code et licence Apache 2.0",
            "https://github.com/MENGUEDAVIS/silentdiff/blob/main/LICENSE",
          ],
        ],
      },
      {
        id: "closure",
        title: "Interruption et fermeture",
        paragraphs: [
          "Nous pouvons limiter une fonction ou suspendre un suivi ou un compte en cas d’abus, de risque pour la sécurité, de demande légalement contraignante ou d’indisponibilité technique. Vous pouvez demander le motif et un réexamen à notre équipe.",
          `Dans votre profil, sélectionnez « Supprimer mon compte ». Entrez le code reçu par e-mail dans la session où vous l’avez demandé et confirmez votre choix. La fermeture est définitive. Elle met fin à vos sessions et à vos suivis personnels. Si vous n’avez plus accès à votre compte, écrivez à ${contact}.`,
        ],
        links: [
          ["Conservation et effacement des données", "/fr/privacy#retention"],
        ],
      },
      {
        id: "disputes",
        title: "Responsabilité et désaccords",
        paragraphs: [
          "Un suivi peut être interrompu et un résultat peut être incomplet. Pour une échéance importante, prévoyez aussi de vérifier directement auprès de l’éditeur. Chacun répond de ses actes selon le droit applicable. Ces conditions préservent les garanties, recours et droits impératifs dont vous bénéficiez.",
          "En cas de difficulté, indiquez-nous la page suivie, la date et le problème observé, sans données confidentielles. Vous restez libre de saisir l’autorité ou la juridiction compétente selon les règles applicables à votre situation.",
          "La date de version figure en tête du texte. Si une évolution modifie sensiblement vos droits ou vos obligations, nous vous en informerons avant son application, sous réserve des mesures urgentes imposées par la loi ou la sécurité. Nous demanderons votre accord lorsque celui-ci est requis.",
        ],
      },
    ],
  },
  privacy: {
    intro:
      "Suivre une page publique est un choix personnel. D’autres abonnés peuvent comparer le même texte sans avoir accès à votre compte. Cette politique explique ce que nous gardons, les informations transmises à nos prestataires et les moyens dont vous disposez pour agir.",
    sections: [
      {
        id: "scope",
        title: "Qui décide de l’usage des données",
        paragraphs: [
          `Le collectif international ${operator} exploite ${domain} et décide de l’usage des données décrit ici. Pour toute question ou demande relative au service hébergé, écrivez-nous à ${contact}, même sans compte.`,
          "Pour une copie installée sur un autre domaine, adressez-vous à son exploitant. Les fournisseurs d’identité et les sites que vous consultez directement appliquent aussi leurs propres règles.",
        ],
      },
      {
        id: "data",
        title: "Informations utilisées",
        paragraphs: [
          "Vous pouvez lire le catalogue, les guides et ces textes sans vous inscrire. Pour proposer un suivi, nous traitons les informations nécessaires à votre compte et à la page choisie.",
        ],
        details: [
          [
            "Compte",
            "Adresse e-mail, état de vérification, identifiant interne, nom affiché, langue, préférences d’alerte, dates et état du compte. Si vous choisissez un mot de passe, nous en gardons une empreinte cryptographique calculée avec une valeur aléatoire propre à ce mot de passe.",
          ],
          [
            "Préférences et réponses enregistrées",
            "Vous pouvez enregistrer votre pays, votre activité, des sujets et des services dans votre compte. Votre pays est présélectionné dans votre espace. Vous pouvez le décocher avant d’envoyer votre question à Amazon Bedrock. Votre activité reste facultative. Nous utilisons aussi le pays enregistré pour éviter les alertes par e-mail clairement limitées à un autre territoire. Les sujets et les services servent à proposer des raccourcis. Si vous enregistrez une réponse, nous conservons la question, les précisions utilisées, la réponse et ses extraits datés. Vous pouvez effacer vos préférences et supprimer chaque copie séparément. Ces données sont supprimées avec votre compte.",
          ],
          [
            "Recherches et suivis",
            "Domaine, URL et paramètres éventuels, titres, thèmes, région, pages sélectionnées, état du suivi, dates de création, de dernière mise à jour et d’échéance. La recherche par domaine peut contacter le site. L’aperçu d’un lien direct envoie l’adresse à SilentDiff pour l’analyser. L’activation peut ensuite déclencher une lecture chez l’éditeur.",
          ],
          [
            "Textes publics",
            "Nous conservons le texte public extrait, son empreinte, les dates d’observation, les écarts et les résumés éventuels. Le texte peut contenir des noms ou des coordonnées. Nous pouvons aussi conserver le dernier signal de changement fourni par Context.dev, sa date, son empreinte et le nombre de lignes modifiées.",
          ],
          [
            "Fonctionnement",
            "Le serveur et ses hébergeurs traitent des données de connexion comme l’adresse IP, le navigateur, la page demandée et l’heure. Si votre profil ne précise aucun pays, SilentDiff peut estimer le pays de connexion à partir de l’adresse IP pour afficher les suivis locaux. Cette recherche se fait sur notre serveur, sans enregistrer le résultat dans votre profil. Une connexion via un VPN peut fausser cette estimation. Les journaux peuvent contenir des erreurs et des URL. Nous enregistrons aussi les tentatives de notification, leur état et des identifiants techniques pour éviter les doublons.",
          ],
        ],
      },
      {
        id: "google",
        title: "Si vous choisissez Google",
        paragraphs: [
          "En choisissant « Continuer avec Google », vous autorisez Google à nous communiquer un identifiant stable, votre adresse e-mail et son état de vérification, ainsi que votre nom et l’URL de votre photo lorsqu’ils sont disponibles. Nous demandons uniquement les autorisations openid, email et profile. Nous n’accédons ni à Gmail, ni à Drive, ni à votre agenda, ni à vos contacts.",
          "Pour décider si nous devons vous demander de confirmer votre adresse e-mail, nous vérifions s’il s’agit d’une adresse Gmail ou si Google atteste la gestion du domaine de l’organisation. Nous vérifions votre identité sur le serveur, puis utilisons ces informations pour créer ou retrouver votre compte, éviter les doublons, afficher votre profil et envoyer les messages du service. Nous conservons les attributs du profil, sans stocker les jetons Google dans la base. Quand la photo s’affiche, votre navigateur la demande à Google, qui reçoit notamment votre adresse IP.",
          "Les données de compte obtenues de Google sont hébergées avec votre profil sur AWS. Resend reçoit votre adresse pour livrer les messages. Nous n’utilisons pas votre profil Google pour la publicité, la revente, la découverte de sites ou l’entraînement d’un modèle. Le résumé automatique porte sur le document surveillé.",
          "Vous pouvez retirer l’accès depuis votre compte Google. Avant de le faire, prévoyez un autre moyen de connexion, par exemple en définissant un mot de passe par récupération. Ce retrait ne ferme pas votre compte SilentDiff, ne supprime pas les données déjà reçues et ne met pas fin à une session SilentDiff en cours.",
        ],
        links: [
          [
            "Gérer les connexions à Google",
            "https://myaccount.google.com/connections",
          ],
          [
            "Règles de confidentialité de Google",
            "https://policies.google.com/privacy?hl=fr",
          ],
        ],
      },
      {
        id: "purposes",
        title: "Pourquoi nous traitons ces données",
        paragraphs: [
          "Les fondements dépendent des règles applicables à votre situation. Voici ceux sur lesquels nous nous appuyons lorsqu’ils sont admis.",
        ],
        details: [
          [
            "Service demandé",
            "Pour assurer le service convenu avec vous, nous devons vous identifier, gérer vos choix, conserver les comparaisons et transmettre les alertes demandées. Sans adresse vérifiable, le suivi personnel peut rester indisponible.",
          ],
          [
            "Sécurité et continuité",
            "Notre intérêt légitime à protéger les comptes, prévenir les abus et maintenir une référence commune justifie, sous réserve de vos droits, des contrôles techniques et la conservation des éléments utiles au diagnostic et à la comparaison.",
          ],
          [
            "Vos choix",
            "Vous choisissez votre mode de connexion et les alertes. Lorsque le traitement dépend de votre consentement, vous pouvez le retirer pour l’avenir. Votre autorisation de connexion Google concerne les données décrites ci-dessus.",
          ],
          [
            "Obligations légales",
            "Nous pouvons devoir conserver ou communiquer certains éléments pour répondre à une obligation légale ou à une demande contraignante d’une autorité compétente.",
          ],
        ],
      },
      {
        id: "providers",
        title: "Qui reçoit quoi",
        paragraphs: [
          "Les membres de l’équipe technique et du support peuvent accéder aux données utiles à leur intervention. L’administration présente notamment les sources, leur état et des compteurs d’abonnés. Une URL ou un libellé peut être réutilisé pour d’autres abonnés ou figurer au catalogue après sélection. Ne soumettez que des liens publics.",
        ],
        details: [
          [
            "AWS Lightsail",
            "L’application et sa base PostgreSQL sont hébergées dans la région de Virginie du Nord, aux États-Unis. AWS fournit aussi le stockage des sauvegardes.",
          ],
          [
            "Context.dev",
            "Après votre accord pour une lecture, Context.dev peut recevoir le domaine du service, le thème choisi et les liens publics à lire. Nous ne lui envoyons pas le texte de votre question. Pour un suivi, nous lui communiquons aussi les réglages nécessaires. La détection des changements nécessite que Context.dev conserve une copie du texte de la page. Sauf accord contraire, Context.dev peut réutiliser les requêtes pour améliorer ses services, y compris entraîner des modèles. Sa connexion nous fournit un identifiant et une adresse vérifiée.",
          ],
          [
            "Sites surveillés",
            "Les éditeurs reçoivent les requêtes de nos serveurs ou de nos prestataires, avec l’URL demandée. Si vous ouvrez un lien vers un éditeur, votre navigateur le contacte directement.",
          ],
          [
            "Amazon Bedrock",
            "Pour une lecture ponctuelle dans Avant de dire oui, nous conservons hors démo la dernière copie lisible de chaque page publique, sans la rattacher à un compte. Pour certaines pages publiques de conditions et de confidentialité, nous conservons également les versions successives et indexons leur texte. Une copie peut servir à une autre lecture pendant 24 heures. Les choix de comparaison de pays restent sur la page. Nous comptons les navigateurs à partir d’un identifiant pseudonyme et limitons les lectures par navigateur et par adresse réseau hachée. Pour compter les visites, un horodatage reste dans votre onglet. Une nouvelle visite est comptée après 30 minutes d’inactivité. Si vous posez une question libre, son texte reste temporairement en mémoire pour afficher la réponse. Les statistiques enregistrent uniquement le thème. Si vous posez une question, Amazon Bedrock peut recevoir la question choisie, la langue et le texte intégral des pages publiques, en une ou plusieurs parties. Notre bibliothèque peut revérifier les documents publics avec Context.dev, même après la suppression de votre compte. Seul un abonnement demandé séparément permet de recevoir des alertes. Si les résumés sont activés, le modèle reçoit la langue, le titre, l’URL et une sélection des passages modifiés. Ceux-ci peuvent eux-mêmes contenir des données personnelles. Le modèle ne décide pas de vos droits ni de votre accès au compte.",
          ],
          [
            "Resend",
            "Pour remettre un message, Resend traite l’adresse du destinataire, l’objet, le contenu, les liens et les informations de livraison. Une alerte peut comporter le nom d’un éditeur et des passages du document.",
          ],
        ],
        links: [
          ["AWS", "https://aws.amazon.com/privacy/"],
          ["Context.dev", "https://www.context.dev/privacy"],
          [
            "Amazon Bedrock",
            "https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html",
          ],
          ["Resend", "https://resend.com/legal/privacy-policy"],
        ],
      },
      {
        id: "transfers",
        title: "Traitements à l’étranger",
        paragraphs: [
          "L’hébergement aux États-Unis, les prestataires et le travail de notre équipe internationale peuvent entraîner un traitement en dehors de votre pays. Les règles de protection peuvent y être différentes. Écrivez-nous pour connaître les destinations et les garanties qui s’appliquent à votre situation, ou en demander une copie lorsqu’elle est disponible.",
          "Ne placez aucune information confidentielle dans une adresse ou un titre. Un lien de partage privé, même accessible sans mot de passe, peut exposer son contenu aux personnes et aux services qui le reçoivent.",
        ],
      },
      {
        id: "retention",
        title: "Conservation et sécurité",
        paragraphs: [
          "Le site hébergé utilise HTTPS. Nous contrôlons les droits d’accès aux comparaisons et vérifions les sessions côté serveur. Un lien ou une session peut expirer avant que sa trace technique disparaisse.",
        ],
        details: [
          [
            "Profil et préférences",
            "Dès que vous confirmez la suppression, nous effaçons de la base active votre profil, les associations de connexion, les sessions, vos suivis et l’historique individuel des alertes. L’inactivité seule ne ferme pas le compte.",
          ],
          [
            "Suivis et comparaisons",
            "Un suivi arrêté peut rester dans votre historique jusqu’à la suppression du compte. Les documents publics et les comparaisons partagées peuvent subsister pour les autres abonnés. Aucune purge automatique de ces archives n’est prévue à ce jour.",
          ],
          [
            "Accès temporaires",
            "Session de 12 heures maximum. Une demande de connexion externe et un code de suppression expirent après 10 minutes. Seule l’empreinte du code est stockée. Vous avez cinq essais dans la session d’origine. Les liens de récupération, de vérification et de désabonnement durent respectivement 1 heure, 24 heures et 90 jours. Des traces techniques peuvent subsister après expiration.",
          ],
          [
            "Incidents et sauvegardes",
            "Un élément nécessaire à une obligation légale ou à un litige peut subsister pour la durée requise. Les journaux et sauvegardes suivent leurs propres cycles de conservation. Une suppression dans la base active peut donc précéder la disparition des copies de sauvegarde.",
          ],
        ],
      },
      {
        id: "rights",
        title: "Vos choix et vos droits",
        paragraphs: [
          "Depuis votre profil, téléchargez une copie de vos informations de compte, de vos préférences, de vos suivis et de vos réponses enregistrées. Vous pouvez aussi demander un conseil par semaine. Nous enregistrons la date de votre accord et la langue choisie. Vous pouvez arrêter ces conseils dans le profil ou depuis chaque e-mail, sans interrompre les alertes.",
          "Dans le profil, vous pouvez modifier votre nom, la langue et les alertes, ou supprimer votre compte. Pour arrêter les alertes, confirmez le désabonnement depuis le lien du courriel ou utilisez la fonction de votre messagerie. La réactivation concerne les changements à venir.",
          `Pour accéder à vos données, les rectifier, demander une copie, leur portabilité, leur limitation, leur effacement ou vous opposer à un traitement, écrivez à ${contact}. Utilisez si possible l’adresse du compte. Nous pouvons demander une vérification proportionnée. Ne nous envoyez ni mot de passe ni code.`,
          "Si vos informations apparaissent sur une page surveillée, indiquez l’URL publique et le passage concerné. Vous pouvez nous demander d’examiner nos copies sans créer de compte. Seul l’éditeur de la page d’origine peut la modifier.",
          "Nous examinons chaque demande selon les droits, délais et exceptions applicables. Vous pouvez saisir l’autorité compétente en matière de protection des données ou exercer un recours devant la juridiction compétente.",
        ],
        links: [["Comprendre les cookies et le stockage local", "/fr/cookies"]],
      },
      {
        id: "updates",
        title: "Évolution de cette politique",
        paragraphs: [
          "Nous indiquons la date de version en haut de cette page. Nous vous informerons des changements importants. Avant d’utiliser les informations obtenues de Google à une nouvelle fin, nous vous en expliquerons l’usage et vous demanderons votre accord.",
        ],
      },
    ],
  },
  cookies: {
    intro:
      "Quand vous revenez de Google, SilentDiff doit pouvoir reconnaître la demande de connexion ouverte dans ce navigateur. Quand vous choisissez le thème sombre, c’est votre navigateur qui garde ce choix. Ces deux fonctions utilisent des mécanismes différents.",
    sections: [
      {
        id: "session",
        title: "Cookies de connexion",
        paragraphs: [
          "Ces cookies sont envoyés au serveur pour ouvrir ou protéger une session. Les scripts de la page ne peuvent pas les lire. Sur le site hébergé, ils sont transmis par HTTPS. SilentDiff ne dépose pas de cookie publicitaire ni de cookie de mesure d’audience tiers.",
        ],
        details: [
          [
            "silentdiff_session",
            "Garde votre session active pendant 12 heures au maximum. Le cookie signé contient notamment l’identifiant du compte, l’adresse e-mail, le rôle et l’expiration. La déconnexion le supprime du navigateur.",
          ],
          [
            "__Host-silentdiff_google",
            "Pendant 10 minutes au maximum, permet de vérifier le retour de Google et de retrouver la langue et la destination choisies. Le serveur associe la demande au navigateur et la consomme au retour valide. En développement local sans HTTPS, le nom peut être silentdiff_google.",
          ],
          [
            "silentdiff_ctx_oauth",
            "Pendant 10 minutes au maximum, permet de contrôler le retour de Context.dev si vous choisissez ce mode de connexion. Son envoi est limité au chemin de retour de ce fournisseur.",
          ],
        ],
      },
      {
        id: "storage",
        title: "Préférences et saisie en cours",
        paragraphs: [
          "Ces éléments restent dans le stockage du site dans votre navigateur. À la différence des cookies, ils ne sont pas joints automatiquement à chaque requête.",
        ],
        details: [
          [
            "silentdiff_theme",
            "Le stockage local mémorise le thème clair ou sombre jusqu’à ce que vous remplaciez ce choix ou effaciez les données du site.",
          ],
          [
            "silentdiff.pendingLink",
            "Le stockage de session de l’onglet peut conserver une URL et les libellés saisis pendant une connexion. La sélection peut être effacée après activation ou changement de mode. Elle disparaît normalement à la fin de la session de l’onglet. Quand vous demandez un aperçu ou lancez un suivi, le navigateur envoie l’URL au serveur.",
          ],
        ],
      },
      {
        id: "external",
        title: "Sites extérieurs",
        paragraphs: [
          "Si vous choisissez Google ou Context.dev, vous êtes redirigé vers le site du fournisseur. Il peut y utiliser ses propres cookies. Si votre profil affiche une photo Google, votre navigateur contacte aussi le serveur d’images de Google. Le logo du bouton et sa police sont servis par SilentDiff.",
        ],
        links: [
          [
            "Règles de Google",
            "https://policies.google.com/technologies/cookies?hl=fr",
          ],
          ["Politique de Context.dev", "https://www.context.dev/privacy"],
        ],
      },
      {
        id: "controls",
        title: "Effacer ou bloquer ces données",
        paragraphs: [
          "Pour quitter une session, utilisez d’abord la déconnexion de SilentDiff. Dans les paramètres de confidentialité de votre navigateur, recherchez le domaine du site et supprimez ses cookies et son stockage local. Sur un appareil partagé, fermez aussi les onglets du service et déconnectez-vous du fournisseur d’identité.",
          "Le blocage des cookies de connexion peut empêcher l’accès à votre espace. Le blocage du stockage local peut faire perdre votre thème ou une saisie en cours. Effacer ces éléments ne ferme pas votre compte et n’interrompt pas vos suivis sur le serveur.",
        ],
        links: [
          [
            "Accéder à vos données ou demander leur effacement",
            "/fr/privacy#rights",
          ],
        ],
      },
    ],
  },
};
