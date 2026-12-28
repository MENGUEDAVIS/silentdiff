# Journal de sécurité et lots de revue

Le 28 décembre 2026, les changements ci-dessous sont locaux sur feat/voluntary-footprint. Les numéros désignent un découpage de revue, aucune PR n’a été publiée. La [baseline](security-baseline.md) rassemble les commandes, résultats avant et après et limites de couverture. Les hypothèses sur la production doivent rester dans un espace privé.

| Lot et objectif | Changement, fichiers et tests | Impact et retour arrière |
|---|---|---|
| S00 Établir les preuves | SECURITY.md et docs/security regroupent l’inventaire, les décisions, la matrice et l’exercice local | Documentation uniquement. Conserver les mesures datées si la présentation change |
| S01 et S03 Autoriser et valider les écritures | src/app/api/admin/{profile,regional,settings,suggestions}/route.ts, src/app/api/app/profile/route.ts, src/application/{admin,suggestions,webhook-body}.ts et src/db/repository.ts. Tests admin-settings-persistence et google-postgres | La console et le profil utilisent déjà du JSON. Clients directs à adapter. Lecture bornée, aucun appel fournisseur ajouté. Revenir ensemble sur garde, schémas et handlers si le contrat doit être révisé après décision de sécurité |
| S02 Unifier les cookies | src/application/request-session.ts, src/app/api/auth/{admin-login,demo-login}/route.ts. Tests admin-settings-persistence et auth-rbac-oauth | Cookie Secure aussi en HTTPS hors production. Durée inchangée. Revenir ensemble sur les émetteurs et leur helper en conservant les options HTTPS |
| S04 Protéger les espaces personnels | next.config.mjs, next.config.d.mts et tests/private-cache.test.ts. Neuf chemins privés et un contrôle des ressources publiques | Une navigation peut nécessiter une nouvelle requête. Aucun changement graphique. Vérifier le proxy avant de modifier une règle, préserver no-store sur les réponses privées |
| S08 Vérifier le cycle de vie de l’empreinte | tests/google-postgres.test.ts couvre les deux exports et suppressions successives, y compris la sélection du compte restant | Assertions supplémentaires sur données synthétiques, aucun effet sur le produit. Maintenir ces contrôles si le format de l’export évolue |
| S11 Répéter une restauration | operations.md et comparaison des effectifs après restauration locale | Deux bases synthétiques jetables sur le même serveur. Aucun dump conservé, aucun changement d’infrastructure |
| S12 Pérenniser les vérifications | .github/pull_request_template.md et proposition ci-dessous | Aucun workflow ajouté. Ajuster le modèle après retour des contributeurs |

Le premier lot ne nécessite aucune migration, nouvelle dépendance ou modification de production. Le [deuxième lot](lot-02.md) ajoute la migration 0032. Aucun échec restant dans les tests exécutés. Le temps de réponse mobile et l’expérience hors ligne n’ont pas été mesurés. Les clients qui omettent Origin, utilisent un autre type de corps ou ajoutent des champs sont volontairement refusés sur les écritures concernées. Une revue indépendante statique du premier diff TypeScript a vérifié les appels des composants. La longueur maximale d’URL a été alignée sur la constante du domaine. Les ajouts de session, de routage et les documents ont ensuite fait l’objet d’une auto-revue.

## Ordre recommandé

1. Terminer S01, S02 et S08 sur deux comptes synthétiques et un navigateur partagé. Vérifier export, préférences, révocation et navigation arrière après changement de compte. Recenser les opérations administratives exigeant une nouvelle authentification et l’événement d’audit correspondant.
2. Poursuivre S05 et S06 sur doubles de fournisseurs. Enregistrer uniquement les catégories de champs transmis et les assertions. Vérifier les redirections, les limites de temps et d’octets, le produit, la date, le marché et la conservation de la dernière version. Tester séparément les erreurs de sortie et le retrait d’une source.
3. Étendre S07 et S11 aux interruptions entre réservation, requête fournisseur, validation et livraison. Exiger un rapprochement du ledger et de la file après restauration. Définir les seuils d’alerte avec l’exploitation.
4. Achever S03 et S04 par les formulaires restants, la recette PWA et les politiques de rendu. Relever les contraintes OAuth avant de renforcer la CSP. Valider le cache effectif avec le proxy autorisé.
5. Faire valider S09 et S10 avant toute livraison. Examiner les avis officiels, produire le SBOM, vérifier les protections du dépôt et la procédure de retour à une image compatible. Faire intervenir l’administrateur pour IAM, rétention et rôles SQL.
6. Fermer S12 après rapprochement avec les éditions officielles et publication des seules preuves non sensibles. Ne créer de PR que pour un changement concret.

## Security Engineering Rules proposées pour AGENTS.md

- Treat client input, retrieved documents and model outputs as untrusted. Bound and validate each payload. Authorize each operation on the server using the current actor and owner.
- Return only required fields. Keep personal relationships, questions and preferences separate from public evidence. Keep private responses out of shared caches, service workers and logs.
- Use established security libraries. Keep secrets out of fixtures, prompts, reports and build artifacts. Limit outbound destinations, redirects, time, bytes and concurrency.
- Give models only the tools and context required for their task. Validate actions, links and cited passages against the exact source version. Preserve the last valid capture.
- Reserve costs atomically. Bound retries and test idempotence, recovery and isolation with synthetic accounts and simulated providers.
- Document sensitive changes, executed tests, deployment triggers and rollback. Keep operational details private and require approval for production changes.
