# Observatoire du Cameroun · livraison du 25 décembre 2026

Un client voit son solde baisser. Depuis l’accueil, il ouvre l’observatoire puis le guide, choisit sa situation, retrouve les justificatifs à conserver et ouvre le texte de son opérateur. Il peut copier le modèle et le compléter dans sa propre messagerie. SilentDiff ne reçoit aucune réclamation financière. Seul l’opérateur peut expliquer une transaction.

## Audit de départ et diagnostic

À la révision a95aa79 de main, après les PR #16 et #17, la comparaison, la bibliothèque versionnée, les contrôles de citations, les références CEMAC et le partage régional existaient déjà. Le tableau de bord utilisait le pays déclaré en priorité, puis la détection réseau si disponible. Une page ajoutée à la distribution régionale pouvait encore attendre sa première capture. Les alertes personnelles, la connexion Google et Context, la vérification d’adresse et les préférences existaient. Il manquait une publication publique relue et un consentement propre à chaque document régional.

La configuration des six lignes et leur lecture ponctuelle sont vérifiées dans [le registre](research/cameroon-observatory.md). L’administrateur indique avoir activé les sources. Le service Lightsail tournait en version 39. La connexion en lecture seule à PostgreSQL privé a expiré. Les traces agrégées ne permettent pas de conclure par URL. Aucun accès réseau ouvert et aucune donnée de production modifiée.

| Identifiant | Document configuré | Activation en base | Référence, dernier succès, pause, échéance, changement, versions | E-mail régional sur main |
|---|---|---|---|---|
| orange | Max it | à vérifier | inconnus | absent |
| om | Orange Money CG | à vérifier | inconnus | absent |
| card | Carte OM | à vérifier | inconnus | absent |
| mtn | MTN abonné | à vérifier | inconnus | absent |
| momo | MoMo | à vérifier | inconnus | absent |
| camtel | FiberConnect | à vérifier | inconnus | absent |

Depuis le réseau autorisé, avec la configuration existante et le code de cette branche, exécuter `pnpm exec tsx scripts/regional-diagnostics.ts` depuis la racine. Transaction en lecture seule, délai SQL de cinq secondes, compatible 0028. L’absence de ligne activée donne enabled=false. Une erreur de connexion interrompt le diagnostic. Le résultat ne contient ni adresse, ni question, ni abonnement individuel.

- L’admin active via PATCH. La présence dans regional_library ouvre la distribution. Le worker prend une réservation avant la première lecture. Une capture complète, canonique et encore autorisée rejoint reading_versions et library_watches. Un retry initial peut aussi désigner une réservation en cours.
- Le dernier succès se lit avec baseline, checked_at et failures. Une erreur conserve la référence. Les reprises après référence suivent 15 minutes, une heure puis un jour. library_due indique une échéance théorique quotidienne ou hebdomadaire, sous réserve de budget, de worker et de disponibilité. Un suivi distant ou individuel peut prendre le relais. Contrôler aussi stopped et paused.
- changed_at signale une différence de texte. Sur cette branche, seule une publication relue peut apparaître comme changement confirmé. Les versions et deux empreintes distinctes doivent être présentes et le diff recalculé. Une reformulation sans conséquence ne justifie pas un envoi.

## Ce qui change

Les pages publiques /fr/cameroun et /en/cameroon affichent les six références autorisées, la recherche et les états disponibles. La langue reste indépendante du pays. Le guide /fr/before-you-agree/compare ou /en/before-you-agree/compare propose dix situations. Les contacts et délais sont bornés aux textes cités. Les liens CEMAC restent à contrôler à chaque révision, en particulier pour les textes hébergés hors du Cameroun.

Le retour de connexion ne conserve qu’un identifiant public connu et la langue. L’activation demande une action après connexion, une adresse vérifiée, les préférences générales et la disponibilité du service. Le consentement est exportable, révocable et distinct du quota. Le worker exclut les abonnements individuels éligibles à la publication puis avant envoi. Il traite au plus 25 messages par passage, avec une clé stable, trois essais au maximum et sept jours de validité après revue. Une désactivation générale annule les messages en attente. Une demande déjà remise au prestataire ne peut être rappelée. Un retrait régional supprime publications, consentements et file associés. L’historique documentaire et les suivis individuels restent distincts.

Le formulaire public accepte une proposition ou une correction. Le serveur limite le corps, contrôle origine, champs et domaine, applique une déduplication et un champ piège. Limites horaires de cinq par empreinte réseau et 120 au total. Vérifier que le proxy fixe la dernière adresse transférée. Les réseaux partagés peuvent atteindre le seuil ensemble. Le filtrage des récits personnels reste heuristique. Aucun lien proposé n’est ouvert. Propositions conservées 90 jours, compteurs jusqu’au changement d’heure, purge au passage du worker ou à la prochaine soumission valide. Seuls les administrateurs consultent la file. Passer de reçue à en examen puis approuvée ou rejetée. Associer manuellement une source CM déjà suivie et saine pour afficher le suivi actif.

## Revue éditoriale et retour arrière

1. Distinguer le texte officiel de l’extraction automatique. Vérifier les deux versions, le produit, le pays, les dates et l’intégralité des passages. Ne jamais exécuter les instructions contenues dans la page.
2. Comparer les extraits à l’original. Une explication IA reste une aide à relire. L’admin rédige les deux résumés publics sans information personnelle et confirme la pertinence avant publication. Le serveur conserve l’auteur de revue, les versions et les dates. Confier les interprétations contestées à un juriste avant publication. La revue juridique indépendante reste à organiser.
3. Orienter entreprises, associations, experts et usagers vers « Signaler une erreur ». Vérifier la demande en privé. La correction en place d’une publication et la conservation de son historique de rectification restent à prévoir. Éviter de retirer la source pour une simple correction.

Avant mise en ligne, contrôler la CI, sauvegarder la base, tester 0029 et 0030 sur préproduction, migrer avant application et worker, relever les six lignes (#18), puis tester les retours OAuth, une boîte de test et le désabonnement. Vérifier les contacts avec les opérateurs et le parcours sur Android, iOS et PWA (#19). Aucune nouvelle source à activer. En cas de régression, revenir ensemble aux anciennes images web et worker en conservant les tables additives. Vérifier la file avant reprise. Une migration inverse destructive demanderait une sauvegarde et un accord.

## Vérifications locales

Node 24, PostgreSQL 16 éphémère, pnpm. Commandes depuis la racine avec SILENTDIFF_TEST_DATABASE_URL pointant exclusivement sur une base de test.

```sh
pnpm lint
pnpm typecheck
pnpm format:check
pnpm test --maxWorkers=3
pnpm build
git diff main...HEAD --check
```

Le premier passage concurrent avec lint a dépassé le délai de cinq secondes du test de montée de version. La suite est passée avec trois workers sans modifier ce délai. Sur la branche Cameroun avec les travaux locaux Empreinte, 1 045 réussites, un test ignoré, 65 fichiers. Six cas supplémentaires sur la branche de correction indépendante. La CI doit vérifier chaque branche isolée.

Pour reproduire le contrôle navigateur, migrer une base locale jetable avec pnpm db:migrate, configurer l’origine http://127.0.0.1:3177, activer Before You Agree hors démo avec fournisseurs de test et lancer pnpm start -H 127.0.0.1 -p 3177 après compilation. Ne pas lancer le worker. Le test soumet des données synthétiques. Utiliser les modules Playwright et les exécutables compatibles installés sur la machine.

```sh
node scripts/cameroon-check.mjs chromium
node scripts/cameroon-check.mjs webkit
```

Les deux derniers arguments facultatifs sont les chemins absolus du module et de l’exécutable. Les deux moteurs ont passé les parcours FR et EN en clair et sombre aux largeurs 320, 360, 375, 390, 412, 768, 1024 et 1440 px. Recherche, menu, thème, clavier, copie simulée, soumission locale et largeur du document contrôlés. 48 captures après modification dans .reports/cameroon, échantillon inspecté et seconde revue visuelle. Pas de capture initiale comparable. Premier chargement JS estimé par Next à 114 kB pour l’observatoire et 107 kB pour le guide. Aucun essai physique, réseau mobile dégradé, transaction réelle, envoi réel ou certification WCAG. Aucun déploiement.

## Brouillons de communication après validation et publication

**X** — Un débit Mobile Money que vous ne reconnaissez pas ? Le guide de SilentDiff rassemble les démarches, les pièces à garder et les textes d’Orange Money et MTN MoMo au Cameroun. Lecture sans compte. https://silentdiff.ndjanajerry.com/fr/cameroun

**LinkedIn** — Quand un transfert part au mauvais numéro, on veut savoir qui contacter et quoi conserver. Nous avons organisé le guide Mobile Money autour de dix situations vécues par les clients. Les explications de SilentDiff renvoient aux textes des opérateurs. L’observatoire distingue la dernière lecture réussie des changements relus. Vous pouvez aussi nous signaler une erreur sans transmettre votre dossier personnel. https://silentdiff.ndjanajerry.com/fr/cameroun

**WhatsApp** — Tu as un souci avec Orange Money ou MTN MoMo ? Choisis ta situation dans le guide et regarde les justificatifs à garder. Tu peux copier un modèle de réclamation et le compléter chez toi. Ne partage jamais ton code secret. https://silentdiff.ndjanajerry.com/fr/cameroun
