# Droits et données personnelles

Une personne qui utilise un téléphone partagé doit pouvoir changer de compte sans reprendre l’inventaire de la précédente. La sélection enregistrée est donc relue pour le propriétaire de la session. La révision de la sélection et la liaison à la session protègent les écritures depuis un ancien onglet.

| Acteur | Lire | Créer, modifier, supprimer | Preuve ou limite |
|---|---|---|---|
| Visiteur | Catalogue et contenus publics, lecture selon contexte navigateur | Sélection locale, demande de lecture ou suggestion si disponible | footprint, before-you-agree-flow, suggestions |
| Utilisateur connecté | Son profil et ses abonnements | Ses préférences, alertes et demandes de compte | google-postgres, user-auth-store |
| Propriétaire | Ses réponses, inventaire, export et historique associé | Enregistrer et retirer une réponse ou sélection, gérer ses suivis, confirmer la suppression du compte | postgres-monitoring, footprint-save, before-you-agree-flow |
| Autre compte | Même bibliothèque publique | Aucun droit attendu sur les relations privées d’autrui | Tests à deux comptes ciblés. Étendre à chaque méthode et aux historiques |
| Administrateur | Console et profil opérateur | Paramètres, catalogue, modération, publication régionale et mot de passe avec vérification du mot de passe actuel | admin-settings-persistence. Le rôle ne constitue pas une délégation générale sur les comptes |
| Planificateur | Échéances et travaux en attente | Réserver, collecter, publier un changement validé, programmer une livraison | scheduler, postgres-monitoring. Vérifier le nombre de planificateurs en exploitation |
| Service entrant | Contexte du moniteur ou cycle autorisé | Enregistrer un événement signé ou lancer le cycle autorisé | pipeline-webhook-worker, phase4-provider-webhook-budget |

Les noms de tests renvoient aux fichiers `tests/*.test.ts`. Les lignes décrivent le contrat attendu. L’étendue de la preuve est précisée dans la [matrice](security-baseline.md).

## Connexion et compte

- La connexion classique et les liens de vérification ou de récupération passent par les routes auth. Tester ensemble les réponses des comptes existants et absents, l’expiration, la rotation et la révocation. Le changement d’adresse ne figure pas dans le schéma PATCH du profil.
- Google utilise jose, émetteur et audience, exp, iat, sub et nonce dans `google-oidc.ts`. Conserver les décisions de liaison testées dans google-postgres. Context demande le périmètre profile, conserve state et le vérificateur PKCE et exige une adresse vérifiée au retour. Contrôler les URI enregistrées et la révocation chez les fournisseurs dans un environnement autorisé.
- L’émission standard, la démo et la console partagent la durée de douze heures et les options du cookie de session. HttpOnly, SameSite=Lax, chemin racine, domaine implicite, Secure en production ou sur une origine HTTPS. Les sessions utilisateur persistantes modernes ont une ligne de session. La déconnexion révoque la session avec identifiant puis efface les cookies. Vérifier séparément la révocation opérateur et les sessions historiques.
- Pour le profil et les sept écritures de la console, l’origine configurée et le média JSON sont obligatoires. Les schémas stricts refusent les champs inconnus. Le serveur déduit l’acteur de la session. Les suggestions sont bornées à 4 Kio, le POST des réglages à 128 Kio pour le catalogue, les autres écritures de cette passe à 16 Kio. Les clients directs doivent envoyer les mêmes en-têtes que le navigateur.

## Mon empreinte numérique et cache

`Footprint.tsx` garde le texte collé et la sélection en mémoire React. `FootprintSave.tsx` utilise l’API dédiée. La consultation POST, la sauvegarde PUT confirmée et la suppression DELETE sont distinctes. La migration 0031 relie une liste de produits à un utilisateur, sans texte collé. Le test PostgreSQL vérifie le conflit de révision, le changement de compte et l’absence de création d’abonnement ou de consentement régional. Vérifier dans un navigateur la totalité des échanges, le retour arrière, le changement de compte, l’absence d’envoi de fichier, de demande IA et de courrier implicite.

L’export sélectionne les champs de profil, préférences, alertes, abonnements, réponses et produits enregistrés. Le scénario google-postgres de suppression de deux comptes vérifie que chaque export contient uniquement les produits et la date de sauvegarde de son propriétaire dans le champ footprint. Après la première suppression, il contrôle que la sélection supprimée est absente et que l’autre export reste intact. La suppression en base entraîne celle des lignes liées par cascade, dont les migrations 0018 et 0031. Les textes publics mutualisés ont leur propre durée de vie. Une sauvegarde antérieure peut encore contenir les lignes supprimées. Sa rétention et la réapplication des suppressions avant remise en service doivent être validées.

Le thème utilise localStorage, la visite et le lien en attente utilisent sessionStorage. Examiner leur effacement et les éventuels autres magasins, dont IndexedDB, lors des essais sur appareil partagé. Le service worker intercepte seulement la navigation GET vers la racine de l’espace personnel sans requête, demande le réseau sans cache et renvoie une page 503 statique hors ligne. Il ne crée pas de cache documentaire. Tester la mise à jour du worker, le cache de navigation et les réponses finales derrière proxy. Le test private-cache mesure les règles Next avant ces couches.
