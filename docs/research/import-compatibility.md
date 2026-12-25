# Comment retrouver ses applications depuis un téléphone ?

Étude locale du 25 décembre 2026. Une personne qui veut juste examiner Orange Money peut déjà toucher son logo puis ouvrir son bilan. Pour une longue liste, le coût principal reste la récupération des noms sur le téléphone. Nous n’avons pas mesuré cette étape sur un vrai compte.

| Méthode | Android | iPhone | Ordinateur | Décision |
| --- | --- | --- | --- | --- |
| Grille et texte | Navigateur | Navigateur | Navigateur | Livrés localement. Coller plusieurs blocs si la page autorise la sélection. Vérifier les noms et le total, notamment après défilement. |
| PDF | Impression si proposée | PDF Safari si proposé | Impression navigateur | Candidat suivant si le texte est sélectionnable. Contrôler la dernière entrée, les pages vides et les listes chargées progressivement. |
| Captures | Galerie et capture longue selon téléphone | Galerie et capture pleine page selon contexte | Images locales | En dernier recours. Fusionner les recouvrements exacts et faire corriger les mots incertains avant sélection. |
| Partage | PWA installée compatible uniquement | Étudier Raccourcis | Compatibilité à tester | Non activé. Sans installation, retour à la grille et au collage. |
| Extension | Non retenue | Extension Safari à évaluer | Chrome compatible | Prototype ultérieur uniquement si le copier-coller échoue souvent. |
| Archives et API | Même limite de compte sur les trois supports | Idem | Idem | Pas de connexion Google ni de fichier complet demandé. |

## Ce que Google permet de déduire

La [liste Google](https://support.google.com/accounts/answer/14452558?hl=en) donne les 27 États membres de l’Union européenne, la Suisse et le Royaume-Uni. Le Cameroun est absent. Comptes gérés, mineurs et protection avancée peuvent aussi être exclus. Le pays de suggestion de SilentDiff ne décide jamais de l’éligibilité. La copie peut prendre des heures ou des jours. Révoquer l’accès dans le compte bloque les copies suivantes, une copie déjà livrée reste sous la responsabilité du destinataire.

Le [guide de mise en œuvre](https://developers.google.com/data-portability/user-guide/introduction) exige une approbation avant diffusion. Accès ponctuel ou 30/180 jours, export périodique toutes les 24 h, ResetAuthorization pour réinitialiser les autorisations ponctuelles. Le [guide temporel](https://developers.google.com/data-portability/user-guide/time-based) distingue jeton d’accès d’une heure et expiration du renouvellement, avec sept jours en mode test. Ne pas mélanger cette autorisation et les scopes de connexion.

Dans le [registre officiel](https://developers.google.com/data-portability/user-guide/scopes), play.installs concerne les installations, play.subscriptions les abonnements, play.library les téléchargements incluant livres et jeux, chrome.extensions les extensions installées depuis la boutique. Ces quatre permissions sont sensibles. play.purchases est restreinte. Aucune de ces cinq catégories n’établit les connexions tierces, l’usage récent ou le seul moyen de connexion. Toutes sont exclues du lot. La procédure complète de vérification et les restrictions de réutilisation restent à relire avant tout projet éligible.

[Google Takeout](https://support.google.com/photos/answer/3024190?hl=en) documente ZIP et TGZ. Aucun membre d’archive de connexions n’a été validé ici. Si une catégorie utile est établie, proposer le seul fichier extrait par la personne, borner sa taille et lire localement. Ne jamais demander de mots de passe, de boîte mail ou d’archive générale.

## Essais hors du produit

Le prototype local ignoré par Git dans `scripts/connection-list/` construit un HTML autonome depuis deux catalogues, nettoie des libellés FR/EN, filtre, écarte et permet un export JSON hors démo. Son identifiant par domaine perd les produits frères. Ne pas régénérer son fichier dans Téléchargements sans vérifier sa présence. Les 131 lignes de démonstration sont synthétiques.

Le nouveau banc `node scripts/footprint-formats.mjs <module-playwright> <exécutable-chromium>` crée uniquement des noms de démonstration dans un dossier temporaire puis le retire. Prérequis locaux Poppler, Tesseract anglais et sips sur macOS. Un passage, durée de la commande d’extraction avec démarrage du processus, hors création. Les correspondances sont des chaînes exactes comparées au texte attendu.

| Entrée synthétique | Lignes | Noms exacts / attendus | Durée |
| --- | ---: | ---: | ---: |
| PDF texte, quatre pages | 131 | 131/131 | 114 ms |
| Première page seule | 34 | 34/131 | 25 ms |
| PDF image | 0 | 0/20 | 23 ms |
| Capture 390 × 844 A | 20 | 18/20 | 195 ms |
| Capture B | 20 | 20/20 | 262 ms |
| A réduite à 300 px sur son grand côté | 1 | 0/20 | 134 ms |

Cinq doublons exacts entre A et B. Après union, 35 chaînes dont 33 correctes. Deux faux positifs et deux noms manquants malgré le bon total. L’extraction native ne mesure ni PDF.js ni le coût d’un modèle mobile.

- [PDF.js](https://mozilla.github.io/pdf.js/getting_started/) distribue un worker séparé. Évaluer le chargement à la demande sur origine locale, la taille transférée, une page à la fois et l’interruption. Si le texte manque, proposer une autre source.
- [Tesseract.js](https://github.com/naptha/tesseract.js/blob/master/docs/api.md) permet de configurer ses ressources. Héberger worker, variantes WASM et langues localement. Vérifier hors connexion, mesurer mémoire de pointe et temps avant de choisir ce moteur.
- [Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target) utilise POST multipart pour les fichiers. Le worker actuel laisse passer ce POST. Même avec interception prévue, tester démarrage à froid, worker absent et mise à jour avant d’envisager cette voie. Écarter GET qui exposerait du texte dans l’URL.
- [Raccourcis Apple](https://support.apple.com/guide/shortcuts/use-the-run-javascript-on-webpage-action-apdb71a01d93/ios) décrit l’action JavaScript sur une page. Proposer un aperçu local des seuls libellés visibles et un collage volontaire. Aucun essai Safari réel.
- [Chrome activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) donne un accès temporaire sur geste explicite. Restreindre l’action aux pages reconnues, extraire les noms visibles, prévisualiser, copier la sélection sur confirmation. Aucun accès aux secrets ou à l’historique.

Sources consultées une fois avec Context.dev en mode anonyme. Certaines lectures longues sont tronquées, notamment les guides Chrome, Apple, Takeout, Tesseract et l’aide Google. Les passages cités étaient présents. Limite anonyme atteinte sur Max it, arrêt des appels. Aucun test de compatibilité physique ou de licence de marque déduit de ces pages.
