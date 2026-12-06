# SilentDiff

> **Le web évolue. Restez informé.**  
> Plateforme open source de surveillance documentaire et de transparence pour les conditions d'utilisation, politiques de confidentialité, pages tarifaires et documentations API.

[Read in English (README.md)](./README.md)

## Pourquoi SilentDiff existe

Les services en ligne modifient régulièrement leurs conditions légales, règles de confidentialité, grilles tarifaires et limites API sans préavis visible. SilentDiff conserve des captures immuables, calcule d'abord un diff textuel déterministe, puis propose en option une explication IA fondée sur les passages exacts avant et après.

SilentDiff ne constitue **pas** un avis juridique et ne certifie pas la conformité légale. La date d'observation n'est pas une date d'entrée en vigueur légale.

## Démarrage rapide (Mode démo, sans clé payante)

Prérequis : Node.js 20+ (testé sur Node 24 LTS), `pnpm` 11+, Docker (optionnel pour PostgreSQL et Mailpit).

```bash
git clone https://github.com/MENGUEDAVIS/silentdiff.git
cd silentdiff
cp .env.example .env
pnpm install
pnpm test
pnpm dev
```

Ouvrez `http://localhost:3000/fr` (ou `http://localhost:3000/en`). Avec `SILENTDIFF_DEMO_MODE=true`, vous pouvez parcourir la landing Radar Stage, le catalogue vérifié et ouvrir l'espace authentifié local avec des fixtures déterministes vérifiées par SHA-256.

### Exécution avec PostgreSQL et Mailpit

```bash
docker compose up -d
pnpm db:migrate
pnpm dev
```

## Mode Bring Your Own Keys (BYOK)

La version hébergée et la version auto-hébergée partagent exactement le même code open source :

| Capacité | Fournisseurs supportés | Variables d'environnement |
|---|---|---|
| Surveillance web | Context.dev Monitors API, Mode Fixture hors-ligne | `CONTEXT_DEV_API_KEY`, `SILENTDIFF_DEMO_MODE` |
| Analyse IA (optionnelle) | AWS Bedrock (`amazon.nova-lite-v1:0`, Claude Haiku), Anthropic Claude, OpenAI, Google Gemini, xAI Grok, Désactivé | `AI_PROVIDER`, `AI_MODEL`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`, `AWS_REGION` |
| Envoi d'emails | Resend, SMTP, Mailpit local | `EMAIL_PROVIDER`, `RESEND_API_KEY`, `SMTP_URL`, `EMAIL_FROM` |

## Vérifications qualité

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## Sécurité, contribution et licence

- Divulgation responsable : [SECURITY.md](./SECURITY.md)
- Guide de contribution : [CONTRIBUTING.md](./CONTRIBUTING.md)
- Code de conduite : [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)
- Journal des versions : [CHANGELOG.md](./CHANGELOG.md)
- Licence proposée : **Apache-2.0** (en attente de confirmation finale avant publication).
