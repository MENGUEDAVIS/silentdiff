# Deuxième lot du 28 décembre 2026

Une personne change son mot de passe depuis son téléphone. Elle veut continuer à utiliser SilentDiff et fermer les accès des autres appareils. La modification du profil persistant réunit désormais le changement de mot de passe, l’invalidation des anciens accès et la création de la nouvelle session dans une transaction PostgreSQL. Le navigateur reçoit son cookie après validation de la transaction.

## Progression depuis le premier lot

| Contrôle | Départ | Preuve et changement | État local | À vérifier |
|---|---|---|---|---|
| S02, sessions utilisateur | Révocation déjà testée après récupération | google-postgres vérifie changement ordinaire, deux appareils, cookie historique, lien de récupération et annulation en cas d’échec d’émission | Vérifié en intégration pour PostgreSQL | Sessions opérateur et démo distinctes, connexions simultanées à approfondir |
| S04, retour arrière | Règles HTTP et service worker | PrivatePageHistory masque l’espace personnel, la console et la lecture lors de la mise en cache de l’historique. Le retour depuis cet état recharge la page côté serveur | Chromium mobile en démo, deux onglets, déconnexion et retour arrière. Événements persistants aussi simulés explicitement | Safari, PWA installée, onglets qui restent affichés et navigation interne sans restauration |
| S06, minimisation IA | Extraits déjà bornés et citations contrôlées | ai-usage inspecte les requêtes simulées Bedrock, Anthropic, OpenAI, Grok et Gemini. Le champ sourceUrl quitte le prompt d’explication de changement. Les preuves conservent la source | Vérifié sur les cinq doubles, sans appel de modèle réel | Les URL éventuellement présentes dans le corps d’un extrait ou le titre sont distinctes. Étendre aux autres agents et à Context |
| S08, empreinte | Tests de domaine et PostgreSQL | footprint-check teste de 320 à 1 440 px, sélection, import, effacement, autre onglet, mode hors ligne et question limitée au service choisi | Chromium en émulation mobile | Service workers bloqués dans ce scénario. Vérifier la PWA sur appareil réel |
| S10, livraison | Filtrage par branche et chemins | Les documents non servis ne déclenchent pas le déploiement. Deux fichiers de l’empreinte réintégrés au contexte Docker conformément à origin/main | Configuration comparée, build Next local | Construction de l’image et CI non exécutées. Détails AWS en rapport privé |
| S12, références | Recherche anonyme limitée | [13 pages officielles](README.md) consultées | Rapprochement thématique | Aucune certification |

## Livraison et migration

Le déclencheur de déploiement reste inchangé. Le workflow vérifie le stockage et la suite applicative avant construction et déploiement. Un changement inclus dans l’image peut modifier le produit, même si son extension est documentaire. Le site peut servir un fichier sous public/ ou rendre une page de documentation définie sous src/. Les documents internes de docs/ restent hors du déclencheur.

Au moment de la comparaison, `git rev-list --left-right --count HEAD...origin/main` indiquait deux commits propres à la branche et quatre propres à la référence distante locale. Les modifications de livraison de cette passe se limitent à .dockerignore, pour le sprite WebP et les données JSON importés par le code. Le fichier correspond ensuite à origin/main. Aucune fusion ni publication. Conserver les évolutions régionales de main lors de l’intégration.

Appliquer la migration additive 0032 avant tout nouveau serveur ou worker utilisant ce code, après les migrations antérieures, dont 0031 sur cette branche. Le démarrage Lightsail défini dans Dockerfile lance les migrations avant Next. Le champ nullable password_changed_at reste vide pour les comptes préexistants. Le test migration-preservation compare les données avant et après deux mises à niveau parallèles. Un premier échec de comparaison provenait de la nouvelle colonne. La comparaison exige désormais la valeur nulle pour chaque ancienne ligne.

Retour arrière : conserver la colonne et les révocations, éviter les écritures pendant la transition et revenir à une image compatible. Une ancienne version ne consulte pas la date de changement pour les cookies historiques. Garantir leur expiration ou maintenir le contrôle avant réouverture. Pour les autres lots, retirer séparément le composant d’historique en cas de régression en conservant les directives HTTP. Si un fournisseur exige davantage de contexte, conserver la comparaison déterministe pendant la revue du contrat. Ne pas retirer du build les actifs nécessaires à l’écran d’empreinte.

## Exécution locale

Même environnement isolé que le premier lot. Les scripts navigateur ont utilisé un port local libre, un profil temporaire et une compilation de démonstration distincte des serveurs existants.

| Commande | Résultat |
|---|---|
| `pnpm test --maxWorkers=2` avec PostgreSQL 16.16 jetable | 1 076 réussis, 1 ignoré (E5 et pgvector), 67 fichiers, 13,73 s |
| `pnpm typecheck --incremental false`, `pnpm lint`, `pnpm format:check`, `git diff --check` | Succès |
| `node node_modules/next/dist/bin/next build` | 44 pages statiques générées, compilation 9,4 s |
| `node scripts/footprint-check.mjs chromium "$PLAYWRIGHT" "$CHROMIUM" 43177` | Succès, aucune requête observée dans les fenêtres de sélection et d’usage hors ligne, soumission simulée après confirmation |
| `node scripts/shared-device-check.mjs "$PLAYWRIGHT" "$CHROMIUM" 43177` | Succès après ouverture du menu mobile dans les deux onglets. Un premier essai attendait un bouton masqué. L’import URL du script a été explicité après le lint |

PLAYWRIGHT et CHROMIUM représentent les chemins locaux du module et du navigateur présents sur la machine. Le serveur de test écoute uniquement sur la boucle locale. Le port habituel était occupé. Les vérifications du navigateur ont utilisé un contexte neuf avec les service workers bloqués. Les images de tests sont synthétiques. Aucun compte utilisateur réel utilisé.

Le changement de mot de passe ajoute des écritures transactionnelles et le retour depuis une page privée conservée en historique entraîne une nouvelle navigation réseau. Aucun appel payant supplémentaire prévu par le code. Les temps de réponse en production restent à mesurer. La recherche documentaire a utilisé 13 recherches et 13 lectures, pour 26 crédits Context.dev déclarés par la CLI.

## Fichiers et revue

- Sessions : src/app/api/app/profile/route.ts, src/application/request-session.ts, src/application/user-auth-store.ts, src/db/repository.ts, src/db/user-sessions.ts, src/db/migrations/0032_password_change.sql, tests/google-postgres.test.ts, tests/migration-preservation.test.ts.
- Navigateur : src/app/layout.tsx, src/components/PrivatePageHistory.tsx, scripts/footprint-check.mjs et scripts/shared-device-check.mjs.
- IA et livraison : src/adapters/ai-explainer.ts, tests/ai-usage.test.ts et .dockerignore.
- Documentation : index, architecture, opérations, registre, journal et présent rapport sous docs/security.

Revue statique indépendante du lot, auto-revue des scripts et vérifications locales. Aucune dépendance ajoutée. Prochaine priorité : étendre les garanties de révocation à l’administration, tester les opérations de lecture IA avec données synthétiques et confirmer les procédures de continuité dans l’environnement autorisé.
