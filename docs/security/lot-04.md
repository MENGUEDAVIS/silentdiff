# Réglages, facturation et reprise du 28 décembre 2026

Quand un opérateur relève un plafond, la console doit savoir que la personne est encore habilitée au moment de l’écriture. Quand une réponse web arrive incomplète, le coût peut déjà être confirmé. Ces deux décisions sont vérifiées séparément.

## Administration

Le commit 0bcb1d8 modifie la route api/admin/settings, AdminConsoleClient, le repository et les tests admin-settings-persistence, db-migrations-and-repo et google-postgres. En mode persistant, chaque PATCH exige le mot de passe courant pour les plafonds, la fenêtre par défaut, les inscriptions et le changement d’arrêt global. Le champ est vidé avant la requête. Sans saisie, la console rend le focus au champ sans transmettre le formulaire. La démo garde ses réglages en mémoire.

Le serveur vérifie la session, l’origine, le corps borné, le schéma strict et le mot de passe. La commande SQL verrouille et revalide le compte et la session. Une révocation déjà validée empêche l’écriture. La modification et l’événement admin.settings_changed sont atomiques. Le journal contient l’identité opérateur, la cible et les noms des champs soumis. Il ne contient ni le mot de passe ni les valeurs saisies. Ce journal couvre le PATCH de la console. Les appels internes au dépôt et les autres opérations administratives ne sont pas tous audités. Un problème de synchronisation distante peut survenir après la validation locale. Relire les réglages avant de répéter une action.

L’interface et la route doivent être livrées ensemble. Les anciens clients doivent se recharger et fournir currentPassword. L’opérateur doit disposer de ses identifiants pour agir en urgence. Tester le parcours de récupération avant livraison. Le travail ajoute une vérification de mot de passe et une écriture par mutation. La lecture ordinaire ne change pas. Aucun essai de charge.

## Consommation web

Le commit d059f82 modifie web-context-dev et les contrats context-changes et reading-context. Quand une réponse HTTP réussie est illisible, un en-tête de consommation valide, zéro compris, suffit à régler la réservation une fois. Sans valeur valide, le coût reste à rapprocher. Une réponse lisible avec des mesures contradictoires reste également à rapprocher. Un échec du règlement remonte au demandeur. Le message de lecture ne reprend aucun extrait du corps. Pour une carte tronquée, le test discover vérifie un appel, une réservation, un règlement et aucune recherche de repli. Les tests n’impliquent aucun débit fournisseur.

## Mesures et reproductibilité

Sur la branche locale integration/security-s25-s3, base bd27d59, exécution avec le même isolement que le [lot précédent](lot-03.md). Les contrôles pnpm typecheck --incremental false, pnpm lint et pnpm format:check passent. Avec PostgreSQL 16.16 temporaire, pnpm test --maxWorkers=2 donne 1 087 succès, un test E5 facultatif ignoré et 67 fichiers en 10,01 s. Le premier test de paramètres SQL attendait encore cinq valeurs. Son contrat couvre maintenant les paramètres de contrôle et les noms de champs. La revue indépendante a conduit à déplacer le contrôle de saisie avant le changement d’état de la console, à distinguer un refus d’une indisponibilité et à tester le chemin de repli.

Le build Next de démo produit 44 pages. L’image Docker lightsail linux/amd64 s’exécute sous silentdiff et contient 34 migrations. Les empreintes des deux actifs Footprint correspondent à celles des sources. Aucune nouvelle migration ou dépendance. CI distante, publication et livraison applicative non effectuées.

## Mobile et continuité

Safari dans un simulateur iPhone 17 Pro iOS 27.3 a chargé la page de sélection et l’espace de démo via HTTPS en boucle locale. Le certificat de test a été approuvé dans ce seul simulateur jetable. Les formulaires de test ont déclenché les routes de démo et de déconnexion. Lors de la coupure du serveur, la page de secours est apparue sans les données du compte. Après rétablissement et déconnexion, la visite de /fr/app a renvoyé une redirection 307 vers la connexion, suivie d’une réponse 200. Le simulateur a été supprimé. Cela ne couvre ni un iPhone physique, ni Safari privé, ni une PWA installée. Le résultat de Playwright WebKit en mode hors ligne du lot précédent demeure distinct.

Un exercice isolé a restauré quatre tables de données synthétiques avec pg_dump et pg_restore après passage par un stockage objet temporaire chiffré. Les quatre empreintes correspondent. La séparation de deux comptes, la somme des crédits retenus et la révocation des sessions ont été contrôlées. Un autre environnement devra mesurer la restauration de l’intégralité du service et le retour à une image antérieure. Les observations d’infrastructure et les temps de l’exercice sont réservés à l’exploitation.

## Retour arrière

Ne pas réactiver une image qui accepte une modification sensible sans nouvelle vérification. Si nécessaire, isoler les mutations de console pendant le retour à une paire interface et API compatible. Conserver le registre, les révocations et les événements existants. En cas de changement du traitement des reçus, suspendre les reprises et rapprocher les opérations en attente avant toute nouvelle tentative. Les modifications de supervision ont leur propre procédure hors dépôt. Une restauration des données ne remplace pas une répétition du retour arrière applicatif.
