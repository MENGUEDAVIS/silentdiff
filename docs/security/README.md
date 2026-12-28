# Sécurité de SilentDiff

Une personne peut consulter une politique publique, poser une question sur son activité et enregistrer la réponse. La version du texte peut servir à un autre lecteur. La question, le choix du service et la réponse personnalisée restent attachés à leur contexte privé. Cette séparation guide la revue du 28 décembre 2026.

- [Quatrième lot, réglages, facturation et reprise](lot-04.md)
- [Consolidation, troisième lot et contrat Flutter](lot-03.md)
- [Données envoyées aux modèles et fournisseurs](model-data.md)
- [Deuxième lot et résultats](lot-02.md)
- [État initial, contrôles et limites](security-baseline.md)
- [Architecture, flux, données et interfaces](architecture.md)
- [Droits, sessions et confidentialité](access-control-matrix.md)
- [Collecte, IA, preuves et coûts](ai-security.md)
- [Livraison, incidents et reprise](operations.md)
- [Lots, vérifications et retour arrière](security-roadmap.md)
- [Modèle de menaces historique](threat-model.md). Il contient aussi des objectifs de conception. Pour savoir ce qui a été testé, utiliser la matrice.
- [Signalement privé](../../SECURITY.md)

Les preuves portent sur du code local et des données synthétiques. Les noms de lots servent à préparer des revues séparées. Aucune certification, homologation ou validation de la production ne découle de ces tests.

## Référentiels consultés le 28 décembre 2026

Les documents ci-dessous orientent les contrôles. La consultation porte sur les pages citées, sans audit exhaustif des exigences. Les numéros du modèle historique restent ceux de sa rédaction.

| Source primaire | Usage dans le programme |
|---|---|
| [OWASP ASVS 5.0.0](https://asvs.owasp.org/) | Vérifications de session, droits côté serveur et données renvoyées par le profil |
| [OWASP Top 10 2025](https://owasp.org/Top10/2025/0x00_2025-Introduction) | Prioriser les contrôles d’accès et la configuration de déploiement |
| [OWASP API Security Top 10 2023](https://api-security.owasp.org/editions/2023/en/0x03-introduction/) | Distinguer propriétaire, objet demandé et propriétés modifiables |
| [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) | Renouveler la session après changement de mot de passe et invalider les anciennes sessions |
| [OWASP MCP Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/MCP_Security_Cheat_Sheet.html) | Limiter les permissions des outils, vérifier les serveurs et les autorisations avant intégration |
| [OWASP Top 10 for LLM Applications 2025](https://genai.owasp.org/resource/owasp-top-10-for-llm-applications-2025/) | Séparer instructions et documents, limiter le contexte et contrôler les sorties |
| [NIST SP 800-218 SSDF 1.1](https://csrc.nist.gov/pubs/sp/800/218/final) | Conserver les preuves de revue, les résultats de tests et la procédure de retour arrière |
| [AWS Startup Security Baseline](https://docs.aws.amazon.com/prescriptive-guidance/latest/aws-startup-security-baseline/introduction.html) | Séparer contrôles du compte et de la charge applicative |
| [AWS Well-Architected Security Pillar](https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html) | Vérifier le moindre privilège, la traçabilité et la protection des données |
| [PostgreSQL 16, SQL Dump](https://www.postgresql.org/docs/16/backup-dump.html) | Tester une restauration isolée par pg_dump et pg_restore et vérifier les données |
| [Next.js 15, Caching](https://nextjs.org/docs/15/app/guides/caching) | Distinguer les caches de données, de routes et de navigation côté client |
| [GitHub Actions, Secure use reference](https://docs.github.com/en/actions/reference/security/secure-use) | Limiter le jeton et privilégier des références d’actions immuables |
| [Docker, Building best practices](https://docs.docker.com/build/building/best-practices) | Réduire le contexte, séparer les étapes et revoir les images de base |
