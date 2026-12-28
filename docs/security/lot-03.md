# Consolidation et troisième lot du 28 décembre 2026

Une alerte peut être acceptée juste avant une coupure. À la reprise, le prestataire a peut-être déjà envoyé le message. La personne a pu aussi désactiver son suivi. Le lot distingue ce qui a été demandé, ce qui a été confirmé et ce qui reste autorisé. Le même principe guide le suivi des crédits.

## Intégration locale

Le seul dossier de travail a servi à créer la branche locale `integration/security-s25-s3`. Après actualisation, la base commune était 8ba1bc6. La branche fonctionnelle conservait deux commits propres, 89fe278 et aed6382, avec la sélection volontaire, la migration 0031 et la restauration du bilan. Les quatre commits propres à origin/main concernaient les ressources de l’image et le report des alertes régionales lors d’un échec d’actualisation. Le main local a95aa79 et la branche fonctionnelle aed6382 restent inchangés.

| Lot local | Révision | Périmètre et effet |
|---|---|---|
| Préparation | 27c1987, fcd33de, 8c86c93 | Contexte Docker, explication des changements et historique des pages privées |
| Comptes et dossier de revue | 8be67e2, f24da87, c5b3d48 | Migration 0032, profils et sessions, documentation et modèle de PR |
| Intégration | 6f5db23 | Fusion locale de 9cc2f12 avec c5b3d48, sans réécriture. Même correction Docker des deux côtés |
| S3.1 | 2fe93d1 | Migration 0033, stockage et contrôle des sessions administratives, profil, déconnexion, tests |
| S3.2 | e9664ee, 7c16be8 | Sérialisation, adaptateurs, agents, journaux, tests de lecture et de planification |
| S3.3 | 3c64880 | Migration 0034, repository, library, reading-usage, persistent-cycle et postgres-monitoring |
| S3.4 | 5ef8e92 | Contrat de reprise des alertes dans postgres-monitoring |
| S3.5 | e7e7d9e | Scripts footprint, shared-device, pwa et service-worker |
| S3.3 complément | a553993 | Préservation du registre dans migration-preservation |

Aucune publication ou PR ouverte par cette campagne. Le tag de la révision active observée en lecture seule correspondait à origin/main au relevé. Cela ne garantit ni le digest exécuté ni le schéma de la base. Les observations d’exploitation restent hors du dépôt.

## Sessions administratives

En mode persistant, après vérification du mot de passe, AdminSessionStore verrouille le compte correspondant à l’empreinte vérifiée. L’émission crée une ligne avec empreinte du jeton, compte et échéance. Une ancienne vérification ne permet pas d’ouvrir une session après remplacement du mot de passe. La session signée avec identifiant et la ligne active sont requises. Une ancienne session administrative sans ligne impose une nouvelle connexion.

La durée est de 12 heures sans prolongation implicite. Le cookie du navigateur utilise HttpOnly, SameSite Lax, Secure en production ou sur HTTPS, le chemin racine et aucun domaine explicite. Le nom du cookie est partagé, les rôles et tables de contrôle sont distincts. La démo ne permet pas d’exercer le contrat PostgreSQL. Les lignes expirées sont refusées puis nettoyées à l’émission.

La déconnexion révoque la session concernée. Le changement de mot de passe exige le mot de passe courant et compare encore son empreinte à l’écriture. Toute modification effective de l’adresse ou de l’empreinte révoque toutes les sessions via le déclencheur SQL, y compris lors de la récupération opérateur existante par seed-admin avec --update. Un changement du nom affiché conserve les connexions. Pour une récupération, vérifier le mandat de l’opérateur, utiliser le canal sécurisé existant, confirmer une nouvelle connexion et relire l’événement. Aucune clé de secours ajoutée.

Les événements admin.login, admin.logout et admin.credentials_changed enregistrent l’acteur et la cible sans jeton. Le déclencheur indique database comme acteur. L’attribution à une personne exige donc le journal d’intervention. Prévoir une confirmation récente pour les changements de fournisseur, de plafond et d’arrêt général. La couverture de toutes les mutations et des échecs de connexion reste à établir.

## Crédits et reprise

| Étape | Comportement et limite |
|---|---|
| Estimation | Lecture et vérification Context à un crédit par appel, découverte de un à trois, enveloppe de suivi jusqu’à la fin du mois UTC. Hypothèses internes révisables |
| Réservation | Transaction, verrou mensuel et paramètres contrôlés avant engagement. Les lectures sont indépendantes, une vérification d’une même source est limitée par jour UTC |
| Exécution | Le client web attend la réservation avant appel quand le chemin fournit cet adaptateur. Une demande de création de suivi conserve une attente durable |
| Confirmation | En-tête de consommation ou métadonnées cohérentes. Règlement conditionnel unique, répétition identique acceptée, montant contradictoire refusé. Un dépassement enregistré bloque les nouvelles réservations concernées |
| Échec ou annulation | Un refus explicite de création libère la réservation associée. Le client web comptabilise zéro pour certaines erreurs HTTP sans en-tête selon son contrat. Une annulation locale ne prouve aucun remboursement |
| Expiration | À chaque cycle persistant, au plus 200 lignes verrouillées sans attendre les lignes déjà prises. Après une heure pour les requêtes ponctuelles, au changement de mois pour les suivis. Le statut unconfirmed conserve l’estimation dans la période et dans les compteurs de montant retenu |
| Réconciliation | Un reçu tardif avec identifiant de réservation peut régler le montant réel, y compris zéro. Un refus de création après minuit reste traitable. Au plus cinq tentatives de reprise des créations, espacées de cinq minutes, puis examen manuel des attentes restantes |

Si le worker est arrêté, le délai d’expiration inclut son indisponibilité et le retard de traitement. Sans reçu, rapprocher le registre du relevé du fournisseur en espace privé. Le code ne télécharge pas la facture. Il ne faut ni rejouer une opération payante pour retrouver son prix ni libérer les montants par ancienneté seule. L’index partiel et le changement de contrainte peuvent bloquer des écritures pendant la migration. Mesurer sur une taille représentative avant livraison.

Les appels de lecture Bedrock réservent des unités quotidiennes. Les jetons mesurés, manquants ou estimés, les crédits web et la facturation monétaire restent séparés. Les appels administratifs et de comparaison doivent être suivis séparément. Pour un coût, rapprocher modèle, région, date, unités tarifées et facture. Les frais de stockage et d’envoi suivent encore d’autres unités.

## Files et préférences

- Changement documentaire. Le bail délimite le travail d’un worker. La prise juste avant envoi revalide la souscription, le territoire et les préférences. Un destinataire écarté passe à skipped. Un succès passe à sent. Les tentatives sont bornées à cinq. Une reprise utilise le même message et la même clé Resend par changement et souscription. Le rapport régional incomplet reporte l’envoi concerné.
- Incident de collecte. monitor-notices recontrôle l’éligibilité et la reprise de la source avant de réserver une tentative, au plus trois. La disparition du problème peut rendre une alerte inutile.
- Conseil hebdomadaire. Le consentement est indépendant. Une prise atomique avance la prochaine échéance de 168 heures. Une interruption peut faire manquer un conseil. Les semaines manquées ne sont pas renvoyées.
- Courrier de compte. account-mail reprend par lots de vingt, avec délai croissant, jusqu’à cinq tentatives dans la durée du jeton. Une consommation ou expiration le retire des envois admissibles.
- Le cycle persistant assure les reprises. Après une interruption, examiner d’abord les états et les confirmations. Une acceptation distante suivie d’une réponse perdue demeure incertaine. La déduplication externe dépend du fournisseur et de sa fenêtre. Un retrait après remise ne rappelle pas un message déjà transmis.

## Essais et coût

Environnement de la [baseline](security-baseline.md), installation existante, PostgreSQL 16.16 temporaire sur boucle locale et fournisseurs simulés. La branche intégrée avant S3 donnait 1 076 réussites et un test ignoré. Le lot administratif a passé 59 essais ciblés. Les contrôles PostgreSQL du suivi sont passés de 56 à 58 lors des ajouts. Ne pas additionner les exécutions.

La suite finale `pnpm test --maxWorkers=2` avec base synthétique a donné 1 080 réussites, un classement E5 réel ignoré, 67 fichiers et 10,00 s. Le premier passage après minimisation attendait encore un chemin dans le plan. Le contrat corrigé exige hôte et identifiant sans chemin ni URL. La résolution et la citation finale restent vérifiées. Les doubles migrations concurrentes depuis 0011 préservent comptes, sessions, liens, références, suivis et trois états historiques du registre.

Compilation Next de démo dans un répertoire isolé, 44 pages générées sur 44. Construction Docker buildx, cible lightsail linux/amd64, utilisateur silentdiff, 34 migrations, empreintes identiques pour le sprite WebP compilé et footprint-logos.json, absence de .env à la racine applicative. Le premier essai sans réseau ne pouvait pas télécharger Corepack. Le build a abouti avec accès au registre. Aucune image publiée.

Le contrôle administratif ajoute une lecture indexée et le cycle une requête par lot. Le masque traite les chaînes à la sérialisation. Aucune latence en charge ou économie réelle mesurée. Aucune dépendance ajoutée. Aucun appel de consommation réel pour simuler les reprises.

## Mobile et contrat Flutter proposé

| Essai local | Chromium | WebKit automatisé |
|---|---|---|
| footprint-check.mjs, profil éphémère, 320 à 1 440 px, sélection, import synthétique, second onglet, effacement et question volontaire | Réussi | Réussi |
| shared-device-check.mjs, restauration simulée et vrai retour après déconnexion dans un autre onglet | Réussi sur build de démo | Réussi en développement. Connexion non aboutie sur build de production en HTTP local |
| pwa-check.mjs, application, vérification de mise à jour, passage hors ligne et retour | Réussi | Rechargement hors ligne en échec en développement. Connexion non aboutie sur build en HTTP local |
| service-worker-check.mjs, vrai public/sw.js, seconde révision synthétique, fermeture de l’onglet, serveur interrompu puis rétabli | Réussi | Réussi |

La coupure isolée retourne 503 et no-store sans donnée de compte ni entrée Cache Storage. Pour relancer, fournir le module Playwright, le chemin de l’exécutable ou une chaîne vide, le port local et le moteur aux scripts shared-device et pwa. Configurer la démo sur localhost. footprint attend moteur, module, exécutable et port sur 127.0.0.1. service-worker attend module, exécutable et moteur et crée sa propre origine éphémère.

Safari 27.2 installé, automatisation non autorisée, aucun runtime iOS disponible dans simctl. Ni Safari privé réel, ni iPhone physique, ni PWA installée validés. Le profil éphémère Playwright ne suffit pas à conclure. Le changement de compte est couvert côté serveur par footprint-save avec deux comptes et onglet périmé. Rejouer sur appareil en HTTPS avec deux comptes synthétiques, restauration après suspension, inventaire effacé et ancienne version du worker.

Pour Flutter, conserver le fichier brut, les lignes rejetées et la sélection temporaire sur le téléphone, en mémoire par défaut. Le serveur peut fournir catalogue, icônes et versions publiques sans recevoir la liste des applications. Seuls les identifiants de produits confirmés et les préférences choisies peuvent être synchronisés après accord par compte. Demander une action distincte pour question, suivi et courriel. Ne jamais transmettre automatiquement une file privée lors du retour du réseau.

Conserver les justificatifs de session dans le stockage protégé du système. Interdire aux journaux, rapports de crash et mesures les noms d’applications choisies, fichiers, questions, URL privées, jetons et identifiants. Hors ligne, afficher les seules données publiques autorisées et masquer les écrans privés restaurés. Effacer le brouillon et les caches privés au changement de compte. Distinguer suppression locale immédiate et suppression distante confirmée. Signaler toute suppression distante en attente et empêcher une resynchronisation obsolète. Ne pas promettre l’effacement immédiat des sauvegardes. Aucun backend mobile ajouté.

## Livraison éventuelle et retour arrière

Les changements limités à docs/ ne déclenchent pas le déploiement automatique. Les chemins src/ et public/ peuvent contenir des documents servis. Le workflow sur main couvre aussi les entrées de construction. Les scripts de test restent hors image. Une fusion de cette branche dans main comporterait du code et pourrait donc déclencher la livraison.

Avant toute décision, réactualiser main, vérifier le digest, le stockage persistant et le dernier point restaurable, contrôler les conversions 0031 à 0034 sur une copie synthétique et mesurer les verrous. Valider le destinataire des alertes, le parcours WebKit HTTPS, la compatibilité des outils lisant errors et le retour arrière en environnement isolé. Prévoir la reconnexion administrative. Exiger une décision humaine avant publication.

Revenir par lot avec des commits inverses ou une image compatible vérifiée, sans effacer les tables. Conserver password_changed_at et les registres. Ne pas remettre une version qui accepte des sessions révoquées. Si nécessaire, isoler les accès administratifs et invalider les anciens jetons avant réouverture. Suspendre les reprises pendant un changement de version du worker et rapprocher les lignes unconfirmed avant toute réduction du schéma. Une ancienne interface pourrait sous-estimer les montants retenus. Ne pas supprimer les preuves ni transformer une ligne incertaine en remboursement.
