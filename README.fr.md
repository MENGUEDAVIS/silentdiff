> **Context.dev soutient ces travaux** à travers son programme d'ambassadeur. SilentDiff utilise Context.dev pour lire les pages qui changent dans le temps. Les nouveaux comptes Context.dev ont **25 % de réduction pendant 6 mois** avec le code `DAVIS25OFF` ou [ce lien](https://link.context.dev/davis-jerry).

<p align="center">
  <img src="./public/logo.png" alt="Logo SilentDiff" width="260" />
</p>

<h1 align="center">SilentDiff</h1>

<p align="center">
  <strong>Le web évolue. Restez informé.</strong><br/>
  Plateforme open source de surveillance documentaire et de transparence pour les conditions d'utilisation, politiques de confidentialité, pages tarifaires et documentations API.
</p>

<p align="center">
  <a href="./README.md">Read in English</a> ·
  <a href="#démarrage-rapide">Démarrage rapide</a> ·
  <a href="#bring-your-own-keys-byok">BYOK et auto-hébergement</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="./SECURITY.md">Sécurité</a> ·
  <a href="./CONTRIBUTING.md">Contribuer</a>
</p>

---

## Présentation

Les services en ligne modifient régulièrement leurs conditions générales, leurs règles de confidentialité, leurs tarifs et leurs limites API sans préavis visible. **SilentDiff** surveille ces documents publics officiels, conserve des captures immuables vérifiées par empreinte SHA-256, calcule d'abord un diff déterministe, puis propose en option une explication IA appuyée sur les passages exacts avant et après.

SilentDiff repose sur une conviction simple : **rendre la complexité invisible, sans jamais la supprimer.**

- **Découverte orientée entreprise :** entrez un domaine (par exemple `stripe.com` ou `openai.com`), choisissez jusqu'à deux thèmes et confirmez les pages officielles vérifiées. SilentDiff n'invente jamais d'URL.
- **Diff déterministe d'abord :** la détection, le hachage et la comparaison fonctionnent sans aucune dépendance à un LLM. Si l'IA est désactivée ou indisponible, le diff exact reste intact.
- **Explications IA vérifiées sur preuves (optionnelles) :** chaque extrait cité par le modèle est vérifié contre les captures immuables ; toute hallucination ou tentative de prompt injection est rejetée automatiquement.
- **Parité complète hébergé / auto-hébergé :** les utilisateurs qui déploient SilentDiff sur leur propre infrastructure disposent exactement du même cœur open source, y compris la gestion des quotas, les plafonds de crédits et le tableau de bord d'administration.
- **Bilingue et accessible :** routes SSR natives en français (`/fr`) et en anglais (`/en`), thèmes clair et sombre dédiés, navigation clavier et objectif WCAG 2.2 AA.

> **Avertissement :** SilentDiff recense des changements textuels publics observés avec leur horodatage UTC. Il ne constitue **pas** un avis juridique, ne certifie **pas** la conformité légale, et la date d'observation n'est pas la date d'entrée en vigueur légale.

---

## Captures d'écran

<p align="center">
  <img src="./docs/screenshots/app-home-en.png" alt="Page d'accueil Radar Stage SilentDiff" width="100%" />
</p>

| Catalogue public des entreprises (FR) | Espace de travail authentifié (EN) |
|---|---|
| ![Catalogue entreprises SilentDiff](./docs/screenshots/app-companies-fr.png) | ![Workspace SilentDiff](./docs/screenshots/app-workspace-en.png) |

---

## Démarrage rapide

### Prérequis
- **Node.js** 20+ (vérifié sur Node.js 24 LTS)
- **pnpm** 11+
- **Docker et Docker Compose** (pour PostgreSQL 16 et la boîte mail locale Mailpit)

### 1. Lancer en mode démo local (sans aucune clé payante)

```bash
git clone https://github.com/MENGUEDAVIS/silentdiff.git
cd silentdiff
cp .env.example .env
pnpm install
pnpm test
pnpm dev
```

Ouvrez `http://localhost:3000/fr` ou `http://localhost:3000/en`. Avec `SILENTDIFF_DEMO_MODE=true`, vous pouvez tester la découverte Radar Stage, parcourir le catalogue public et ouvrir l'espace authentifié local adossé à des fixtures vérifiées par SHA-256.

### 2. Lancer avec PostgreSQL 16 et Mailpit

```bash
docker compose up -d
pnpm db:migrate
pnpm dev
```

L'interface Mailpit est accessible sur `http://localhost:8025` pour inspecter les emails bilingues générés en local sans envoyer de vrais messages.

---

## Conçu pour le web moderne (Context.dev & Qualité de capture)

Les sites web ne sont plus de simples documents statiques. Les tarifs, les politiques et les documentations techniques peuvent dépendre de JavaScript, d'API dynamiques et de composants interactifs.

SilentDiff utilise [Context.dev](https://www.context.dev/) comme infrastructure d'intelligence web (découverte de sources officielles, extraction de contenus dynamiques, surveillance programmée mutualisée et authentification OAuth 2.0 PKCE). SilentDiff conserve les versions observées, évalue la qualité de capture (`src/domain/capture-quality.ts`), calcule les diffs déterministes, explique les changements et informe les utilisateurs.

- **Transparence** : Context.dev nous fournit des crédits API dans le cadre de son programme ambassadeur.

---

## Bring Your Own Keys (BYOK)

Déployez SilentDiff sur votre propre infrastructure à vos frais avec les fournisseurs de votre choix :

| Couche | Fournisseurs supportés | Variables d'environnement |
|---|---|---|
| **Surveillance web** | Context.dev Monitors API, Mode Fixture hors-ligne | `CONTEXT_DEV_API_KEY`, `SILENTDIFF_DEMO_MODE`, `CONTEXT_DEV_MONTHLY_CREDIT_CAP`, `CONTEXT_DEV_MAX_ACTIVE_MONITORS` |
| **Analyse IA (optionnelle)** | **AWS Bedrock** (`amazon.nova-lite-v1:0`, Claude Haiku), **Anthropic** (Claude), **OpenAI**, **Google Gemini**, **xAI Grok**, ou `disabled` | `AI_PROVIDER`, `AI_MODEL`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`, `AWS_REGION` |
| **Envoi d'emails** | **Resend**, **SMTP**, ou **Local** (Mailpit) | `EMAIL_PROVIDER`, `RESEND_API_KEY`, `SMTP_URL`, `EMAIL_FROM` |

---

## Architecture

```text
src/
  domain/        Logique pure déterministe (URL/SSRF, diff LCS, cycle de vie, HMAC webhook, découverte)
  application/   Ports, authentification de session, ledger de budget atomique, mutualisation des moniteurs
  adapters/      Adaptateur Context.dev, adaptateur Fixture, explicateur IA BYOK/Bedrock, email Resend/local
  config/        Module unique de configuration validée (seul autorisé à lire process.env)
  db/            Migrations SQL PostgreSQL versionnées et runner transactionnel
  fixtures/      Registre immuable de fixtures vérifiées par SHA-256
  i18n/          Catalogues de traductions EN et FR centralisés
  components/    Composants React réutilisables (RadarLogo, RadarDiscovery, EditorialShowcase, ThemeToggle)
  app/           Routes Next.js App Router localisées, SEO (robots, sitemap), workspace protégé /app et routes API
tests/           Tests comportementaux, sécurité (OWASP A01/A10/LLM01), concurrence et contrats
docs/            ADR d'architecture, modèle de menaces, système de design, audit Context.dev, journal de build
```

---

## Qualité et sécurité

```bash
pnpm lint                       # ESLint strict + interdiction de process.env hors src/config/
pnpm typecheck                  # TypeScript strict + noUncheckedIndexedAccess
pnpm test                       # Suites Vitest (domaine, SSRF, HMAC, concurrence, prompt injection, cross-tenant)
pnpm audit --audit-level=high   # Audit des dépendances
pnpm build                      # Build production Next.js
```

---

## Communauté et contribution

- Guide complet de contribution : [CONTRIBUTING.md](./CONTRIBUTING.md)
- Code de conduite : [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)
- Politique de divulgation de sécurité : [SECURITY.md](./SECURITY.md)
- Journal des versions : [CHANGELOG.md](./CHANGELOG.md)
- Distribué sous licence [Apache 2.0](./LICENSE).
