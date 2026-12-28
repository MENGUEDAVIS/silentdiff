# Des écrans aux données

Inventaire de la révision aed6382. Next.js 15 App Router sert les écrans React en français et en anglais. Le middleware choisit la langue. Les décisions d’accès relèvent des composants serveur, des handlers et des dépôts. La recherche de la directive `use server` sous `src` n’a trouvé aucune Server Action. La configuration et les indicateurs sont lus dans `src/config`.

| Entrée | Frontière et traitement | Destination |
|---|---|---|
| Accueil, companies, docs, pages juridiques, Cameroun, footprint | Navigateur → pages localisées, catalogue et bibliothèque. Certains écrans utilisent une session ou un pays déclaré | HTML, texte ou logos. Garder les variantes personnelles hors cache partagé |
| Before You Agree, lecture, comparaison | Question et sélection → services de lecture → recherche et lecture publique → passages et révision | Versions publiques PostgreSQL, résultat privé, enregistrement volontaire |
| Connexion et récupération | Formulaire ou retour OAuth → validation serveur → stockage d’identité et émission du cookie | Navigateur, sessions persistantes utilisateur, courrier de compte |
| Espace personnel, changements, profil et export | Session → propriétaire → requêtes paramétrées | Données du compte, téléchargement JSON privé |
| Console | Session opérateur → profil administrateur → réglages, suggestions, catalogue, actions régionales | PostgreSQL et opérations fournisseur explicitement demandées |
| Collecte et notifications | Signal signé ou cycle → boîte de réception → capture → comparaison → destinataires éligibles | Instantanés et changements partagés, livraison personnelle via Resend ou boîte locale |

### Registre des routes

43 fichiers `route.ts` sous `src/app/api`, plus un manifeste localisé. Les chemins relatifs sont regroupés par préfixe. Le tableau décrit la destination fonctionnelle, chaque méthode conserve ses propres contrôles.

| Préfixe sous /api | Chemins |
|---|---|
| auth | admin-login, demo-login, request-link, logout, forgot-password, reset-password, resend-verification, verify-email, google/start, google/callback, context/start, context/callback |
| app | account, account/export, company-brief, footprint, monitors, regional, subscriptions, subscriptions/[id], subscriptions/check |
| app/profile | racine, reading, test-alert, weekly-tips |
| app/before-you-agree | inspect, saved, useful, watch |
| admin | profile, regional, settings, suggestions |
| Autres entrées navigateur | discovery, suggestions, health, before-you-agree/feedback, before-you-agree/visit, unsubscribe, unsubscribe/tips |
| Automatisation | cron/run-monitors, webhooks/context/[watchId], webhooks/context-dev (démo) |

### État des composants

Le catalogue, les comptes, les suivis, les alertes, les préférences régionales, les suggestions et la console ont des routes et du code métier. Before You Agree, Google, l’explication IA, la détection Context et l’indication géographique dépendent de la configuration. Le mode démo utilise des données locales et désactive le cycle persistant. La branche contient la sauvegarde volontaire de l’empreinte et la migration 0031. L’encodeur E5 sur socket local et pgvector constituent une option expérimentale. La feuille de route produit ne suffit pas à établir qu’une fonctionnalité est livrée. Le déploiement a été examiné séparément au deuxième lot. Les résultats par compte restent privés.

Les 31 migrations initiales couvrent entre autres les identités, abonnements, versions, préférences, consentements, lectures privées, réservations, notifications et empreintes. Le deuxième lot ajoute la migration 0032 pour dater les changements de mot de passe. Le webhook persistant lit au plus 1 Mio, passe les octets à `ingestContextWebhook` avant le décodage JSON puis reprend le travail après acquittement. Le worker peut reprendre les événements en attente. Le CLI, la route cron et l’instrumentation sont trois entrées à coordonner. Avec le worker intégré activé, le prochain cycle est planifié cinq minutes après la fin du précédent. Ce délai local ne garantit pas l’unicité entre instances.

### Classification et durée de vie

| Classe | Règle de traitement |
|---|---|
| Public | Catalogue, logos, sources approuvées. Une URL saisie et ses paramètres restent privés jusqu’à qualification |
| Mutualisé | Texte normalisé, empreinte, date et sections d’une version publique. Conserver sa provenance indépendamment du compte |
| Personnel | Profil, pays, choix de services, suivis, consentements et historique des alertes. Consultation et export limités au propriétaire |
| Privé contextuel | Question, réponse personnelle, liste d’applications. Exclure des statistiques brutes, du cache public, des traces et de la bibliothèque commune |
| Opérateur | Paramètres, seuils, agrégats et décisions de modération. Lecture restreinte, modifications à tracer |
| Identité et secrets | Cookies, codes, empreintes de mots de passe, identifiants fournisseurs. Exclure des DTO publics, rapports, journaux et artefacts |
| Consommation | Réservations de crédits, usages IA, compteurs de livraison. Aucun encaissement identifié dans les routes ou migrations |

Sources locales utilisées le 28 décembre 2026 : README, CONTRIBUTING, SECURITY, docs/DEPLOYMENT, docs/GOOGLE_AUTH_SETUP, docs/reading-retrieval, src/app, src/application, src/adapters, src/config/instrumentation.ts, src/worker et src/db/migrations.
