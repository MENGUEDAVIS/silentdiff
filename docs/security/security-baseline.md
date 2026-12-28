# État initial et registre des contrôles

Le 28 décembre 2026, le dossier de travail unique était propre sur `feat/voluntary-footprint`, révision `aed638226f06024430eb5a5bb08e4587dea7fd1d` du 25 décembre. La seconde mesure porte sur le premier lot décrit dans le [journal](security-roadmap.md). Les résultats ultérieurs figurent dans le [lot 02](lot-02.md). Aucun push, déploiement ou changement de compte cloud.

## Exécution

macOS 27.2.1, Node 24.20.0, pnpm 11.25.0, TypeScript 5.9.3, Next 15.5.29, React 19.3.1, Vitest 5.1.2, Zod 4.6.7 et pg 8.23.1. Dépendances déjà installées. Environnement vidé, télémétrie Next coupée, démo activée, fichiers .env masqués par sandbox-exec. Réseau de l’application refusé sauf le port éphémère dédié à PostgreSQL en intégration. Image postgres:16-alpine déjà locale, version 16.16, 2 CPU, mémoire 768 Mio, données temporaires en tmpfs. Les tests remplacent les identités et services tiers par des données synthétiques et des doubles.

| Commande dans cet environnement | Initial | Après modifications |
|---|---|---|
| `pnpm typecheck --incremental false` | Succès | Succès |
| `pnpm lint` | Succès | Succès |
| `pnpm format:check` | Succès | Succès |
| `pnpm test --maxWorkers=2` sans PostgreSQL | 961 réussis, 95 ignorés | Voir suite complète avec PostgreSQL |
| `pnpm test --maxWorkers=2` avec SILENTDIFF_TEST_DATABASE_URL vers silentdiff_test sur 127.0.0.1 | 1 055 réussis, 1 ignoré, 66 fichiers, 19,31 s | 1 069 réussis, 1 ignoré, 67 fichiers, 17,56 s |
| `node node_modules/next/dist/bin/next build` | Compilation 16,8 s, 44/44 pages | Compilation 16,7 s, 44/44 pages |
| E2E navigateur | Scripts Playwright non repérés lors de la première passe | Non exécuté |
| Restauration locale | Non mesurée | Effectifs identiques pour 285 tables |

Deux serveurs Next utilisaient le dossier. Pour chaque build un préchargement Node temporaire a dirigé distDir et le tsconfig vers une sortie distincte, fixé deux CPU et fourni un secret synthétique éphémère. La référence générée de next-env.d.ts a été rétablie. Aucun remplacement du .next actif. Il s’agit d’une compilation locale de démo, sans installation neuve ni build Docker ou CI. Le build final précède la dernière extension du test d’export, sans changement applicatif ultérieur. Les temps sont ceux des exécutions indiquées et ne constituent pas un benchmark.

Aucun échec initial dans les contrôles exécutés. Le test conditionnel de classement réel E5 et pgvector exige le socket local et la base. Il est resté ignoré. La suite PostgreSQL inclut aussi les tests unitaires. Ne pas additionner les deux lignes. Les deux nouvelles attentes administratives échouaient avant la correction. Les erreurs TypeScript rencontrées pendant l’écriture des tests concernaient les en-têtes de test et le type de la configuration Next. Elles sont corrigées. La consultation des référentiels a abouti au deuxième lot. L’audit en ligne des dépendances reste à faire.

## Matrice consolidée

V = vérifié sur les cas indiqués. P = partiellement vérifié. C = à compléter. I = non vérifiable localement. NA = non applicable. Les statuts finaux décrivent la preuve locale, jamais un état de production. Les noms de tests sans extension correspondent à tests/*.test.ts. Les PR sont des lots proposés.

| ID et domaine | Contrôle attendu | Initial | Preuve et test associé | Priorité motivée | Correction ou suite | Lot | Final | Limite |
|---|---|---|---|---|---|---|---|---|
| 00 Inventaire | Distinguer code, option et service actif | P | architecture, 43 routes API et 31 migrations | P3 éviter les hypothèses | Actualiser à chaque migration | S00 | V | Déploiement inconnu |
| 01 Console | Autoriser les écritures côté serveur, origine et JSON | P | requireAdminMutation, admin-settings-persistence, 7 méthodes | P1 réglages globaux, rôle déjà contrôlé | Garde commune avant lecture | S01 | V | Navigateur réel à vérifier |
| 02 Profil | Modifier uniquement son propre compte | P | profil PATCH, google-postgres avec deux comptes | P1 données privées, session existante | Origine, schéma strict, réponses privées | S01 | V | Scénario de profil ciblé |
| 03 Relations | Isoler réponses, suivis, export, consentements | P | postgres-monitoring, before-you-agree-flow, footprint-save | P1 plusieurs contextes privés | Couvrir aussi les historiques et l’ensemble des rôles | S01 | P | Couverture par méthode incomplète |
| 04 Session | Durée et options de cookie communes | P | request-session, admin-settings-persistence, auth-rbac-oauth | P2 cohérence HTTPS hors production | Mutualiser l’émission | S02 | V | Révocation opérateur distincte |
| 05 Identité | Liaison, expiration et récupération | P | google-oidc, google-postgres, auth-tokens-and-health | P1 continuité de compte | Vérifier rotation, réponses génériques et révocation | S02 | P | Fournisseurs simulés |
| 06 Contrats | Corps bornés et champs explicites sur les écritures revues | P | readBoundedJson, admin-settings-persistence, suggestions | P2 mémoire et stabilité des contrats | Bornes et Zod strict | S03 | V | Autres JSON et formulaires à inventorier |
| 07 Web | Cache privé et absence de copie PWA | P | next.config.mjs, private-cache, public/sw.js | P1 appareil partagé et réponses personnelles | Règles de routage, recette mobile | S04 | P | Proxy et historique navigateur |
| 08 Rendu | Texte et citations sûrs, en-têtes adaptés | P | phase6-security-ai-email, next.config.mjs | P2 rendu de sources externes | Recette Markdown, CSP en observation et HSTS après validation TLS | S04 | P | Pas de mesure HTTP déployée |
| 09 Sorties | Destination publique, volume et délais | P | domain-security, public-document, research-destination | P1 entrées provenant de tiers | Tester tous les adaptateurs sur doubles | S05 | P | Garanties distantes inconnues |
| 10 IA | Limiter actions, contexte et citations | P | document-agent, research-agent, legal-research, phase6-security-ai-email | P1 interprétation et contexte personnel | Assertions sur les données exactes transmises | S06 | P | Fidélité sémantique à évaluer |
| 11 Versions | Garder une référence valide si collecte incomplète | P | capture-quality, postgres-monitoring, migration 0022 | P1 réutilisation par plusieurs lecteurs | Tester correction, territoire et concurrence ensemble | S06 | P | Cas combinés à compléter |
| 12 Quotas | Réserver atomiquement, dédupliquer événement et courrier | P | postgres-monitoring, phase4-provider-webhook-budget, pipeline-webhook-worker | P1 coûts et doublons | Tester reprise après interruption et rapprochement | S07 | P | Pas de facture ni fournisseur réel |
| 13 Paiement | Encaissement et attribution de droits | NA | Routes et migrations, payment-incident traite des questions documentaires | Sans objet | Réexaminer si encaissement ajouté | S07 | NA | Périmètre actuel |
| 14 Empreinte | Consentement, isolation et révision | P | footprint-save, google-postgres, migration 0031 | P1 sélection sensible, enregistrement volontaire | Rejouer l’import hors ligne et la suppression sur mobile | S08 | P | Réseau navigateur non observé |
| 15 Dépendances | Lockfile, provenance, avis et SBOM | P | pnpm-workspace, lockfile et ci.yml | P2 chaîne de livraison | Examiner avis et versions via PR ciblées | S09 | P | Audit distant non effectué |
| 16 Livraison | Séparer PR et production | P | Déclencheurs ci.yml et deploy-aws.yml | P1 impact global lors d’une fusion | Valider approbations et références immuables | S10 | P | Aucune Actions déclenchée |
| 17 Infrastructure | IAM, chiffrement, droits SQL et rétention | I | Liste administrative operations.md | P1 accès aux données persistantes | Revue habilitée avec preuves privées | S10 | I | Aucun accès AWS |
| 18 Reprise | Restaurer des données synthétiques | C | pg_dump, pg_restore, comptages | P2 reprise déjà testable localement | Exercice local puis recette métier | S11 | P | Ni valeur individuelle ni RTO validé |
| 19 Suivi | Maintenir preuves et décisions dans les PR | C | Modèle de PR et journal | P3 pérenniser les tests | Revue du modèle par les contributeurs | S12 | P | Règles proposées à adopter |

Aucune observation de cette passe ne justifie une qualification P0. Cela ne permet pas d’exclure un incident ou un risque hors des contrôles examinés.
