# Livraison, incidents et reprise

## Chemin de livraison observé

La CI sur PR vers main et push sur main utilise Node 24, pnpm 11, le lockfile figé, PostgreSQL 16, formatage, lint, typage, tests et build. Les actions de ci.yml ont des références immuables et le jeton déclare contents en lecture. pnpm-workspace.yaml autorise le build esbuild. Revoir tout ajout de script, la provenance et la nécessité de chaque dépendance, y compris transitive. Planifier une revue hebdomadaire des avis officiels, des PR de mise à jour groupées par compatibilité, un inventaire SBOM de l’image et un contrôle de dépendances avant fusion. Aucun changement de version dans cette passe.

Le workflow AWS est distinct. Une PR ou un changement limité à la documentation ne correspond pas à son déclencheur automatique. La livraison automatique après modification applicative validée sur main est intentionnelle. Les chemins docs/, README, SECURITY.md, tests/ et scripts/ seuls ne la déclenchent pas. Un document servi par l’application, par exemple public/llms.txt, entre dans l’image et justifie une livraison. Les motifs src/** et public/** sont plus larges que la sélection Docker. Un fichier exclu de l’image dans ces répertoires peut entraîner une reconstruction inutile. Le déclenchement manuel reste distinct. La CI de qualité peut s’exécuter sur la documentation. La livraison décrit des tests, une image ECR et une mise en service Lightsail, avec contrôle du stockage. Vérifier les références de toutes les actions de livraison et tester le retour à une image compatible avant toute modification de pipeline.

Dockerfile utilise plusieurs étapes Node 22 Alpine, dépendances de production séparées, utilisateur silentdiff et HEALTHCHECK. .dockerignore fonctionne par sélection explicite. Vérifier sur l’image réelle les permissions, l’utilisateur effectif, les fichiers embarqués, les limites CPU et mémoire, l’état de santé et les correctifs de base.

## Vérifications administratives à consigner en privé

- [ ] Séparer les comptes ou rôles par environnement, limiter ECR et Lightsail aux ressources nécessaires, Bedrock aux opérations et modèles approuvés. Examiner une fédération OIDC restreinte au dépôt, à la branche et à l’environnement.
- [ ] Contrôler rotation et révocation des secrets, chiffrement en transit et au repos, droits distincts pour migration, application et sauvegarde. Vérifier les accès à PostgreSQL et la journalisation des changements.
- [ ] Contrôler approbation de production, protection des branches, droits d’artefacts, conservation, présence d’une image précédente et stratégie de migration compatible.
- [ ] Confirmer rétention, restauration ponctuelle, alertes de dépense et inventaire de ressources inutilisées. Mesurer un exercice hors production avant de promettre un délai de reprise.

## Incident

Le scheduler consigne des compteurs d’échecs et le webhook persistant indique une interruption sans recopier le corps. Pour compléter ces traces, associer un identifiant aléatoire de corrélation, une date UTC, l’opération, une catégorie de résultat et un niveau. Proscrire les URL complètes, questions, listes de services, cookies, adresses brutes et messages fournisseur. Restreindre la consultation à l’exploitation habilitée. Proposition à valider : 30 jours de rétention et effacement automatique, sauf conservation d’incident autorisée.

| Signal | Réaction proposée |
|---|---|
| Échecs de connexion répétés ou quota atteint | Avertissement agrégé, vérifier tendance et limites sans identifier une personne dans l’alerte |
| Changement de droits, réglage, publication ou suppression de compte | Événement d’audit minimal, contrôle par un second opérateur si inattendu |
| Échec fournisseur, collecte interrompue, cycle incomplet | Surveiller durée et répétition, alerter après deux cycles consécutifs, contrôler les réservations |
| Suspicion de divulgation ou perte de données | Alerte immédiate en canal privé, contenir, conserver les preuves minimales, faire décider la notification par le responsable habilité |

### Continuité

1. Identifier le premier événement, la dernière version valide et le périmètre affecté. Suspendre les écritures concernées avec autorisation. Documenter heure et décision.
2. Si Context est indisponible, conserver la dernière version et reporter les opérations payantes. Pour Bedrock, garder les preuves et la comparaison déterministe. Pour Resend, conserver les livraisons et revérifier consentement et clé avant reprise.
3. Si PostgreSQL est indisponible, interrompre les opérations exigeant une autorisation ou un budget persistant. Ne pas basculer les comptes en démo. Après un échec de migration, examiner la transaction et la version du schéma avant correction ou restauration isolée.
4. En cas de perte d’instance ou d’échec de déploiement, repartir de l’image validée compatible, rattacher le stockage restauré, vérifier santé et accès, puis rouvrir un seul planificateur. Une ancienne image ne restaure aucune donnée.
5. Vérifier les comptes synthétiques, les suppressions intervenues depuis la sauvegarde, la dernière référence documentaire, les réservations et les notifications en attente avant réouverture. Consigner le temps réel et la perte éventuelle.

Objectifs à valider avec l’exploitation : RPO de 24 h si une sauvegarde quotidienne est confirmée, RTO de 4 h si l’image et une base restaurable sont disponibles. Réduire le RPO pour les suppressions et consentements ou bloquer la reprise des envois jusqu’à rapprochement. Ces délais ne sont pas mesurés en production.

### Exercice local du 28 décembre 2026

Sur une instance PostgreSQL 16 jetable en mémoire, après Vitest, créer une base vide recovered. Transférer uniquement les données synthétiques par flux au sein du conteneur. Arrêter au premier échec et ne conserver aucun dump.

```sh
set -o pipefail
createdb -U postgres recovered
pg_dump -U postgres -Fc --no-owner silentdiff_test |
  pg_restore -U postgres --exit-on-error --no-owner -d recovered
```

Comparer pour les deux bases les noms qualifiés et le nombre de lignes de chaque table utilisateur, dans le même ordre. Sur cette exécution, les 285 tables correspondaient, soit 1 004 lignes au total, schémas de tests inclus. Le contrôle ne compare pas les valeurs individuelles. Au prochain exercice, rejouer aussi des lectures métier sur la copie restaurée et chronométrer chaque étape. Aucun test de sauvegarde cloud.
