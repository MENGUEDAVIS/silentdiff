> **Context.dev soutient ces travaux** à travers son programme d'ambassadeur. Le programme fournit des crédits pour la découverte et la surveillance de pages publiques. Les nouveaux comptes Context.dev ont **25 % de réduction pendant 6 mois** avec le code `DAVIS25OFF` ou [ce lien](https://link.context.dev/davis-jerry).

<p align="center">
  <img src="./public/logo.png" alt="Logo SilentDiff" width="260" />
</p>

<h1 align="center">SilentDiff</h1>

<p align="center">
  <strong>Suivre les changements d'un document public</strong><br/>
  SilentDiff conserve le texte des pages que vous suivez et vous montre les lignes ajoutées ou retirées.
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

Quand un fournisseur change le prix d'une API ou les conditions de son service, on a souvent besoin de retrouver la formulation précédente. SilentDiff permet de relire les deux textes, ligne par ligne, depuis son espace privé.

Saisissez un domaine, choisissez jusqu'à deux thèmes, puis confirmez les pages à suivre. Si la recherche ne trouve pas le bon document, vous pouvez aussi renseigner son URL publique HTTPS. Une première lecture complète établit la référence. Les abonnés à la même URL partagent la collecte. Chacun choisit la langue de ses alertes et peut suspendre ou renouveler son suivi, fixé par défaut à 30 jours.

**Une page suivie et aucun e-mail reçu ?** Dans **Mes suivis**, vérifiez la date de la dernière lecture réussie et l’estimation du prochain passage. La première lecture sert de référence. En cas d’échec, SilentDiff la conserve et affiche la prochaine tentative. Après deux échecs automatiques consécutifs, les abonnés ayant activé les e-mails peuvent recevoir un avertissement distinct d’une modification du texte.

Les e-mails sont désactivés à l’inscription. Vous pouvez les activer pour tous vos suivis lors d’un ajout réussi ou dans **Profil & Paramètres**. Pour vérifier la réception à votre adresse confirmée, cliquez sur **Envoyer un e-mail de test**. Un essai est possible toutes les dix minutes. Il laisse vos préférences intactes.

Pour chaque changement observé, SilentDiff garde le texte normalisé et son empreinte SHA-256. Le diff reste disponible sans IA. Un résumé facultatif peut accompagner l'e-mail. Le contrôle des extraits cités ne garantit ni la justesse d'une interprétation ni les raisons de l'éditeur.

**Jusqu'où remonte la veille ?** Le suivi commence à la première observation réussie. Rejoindre un suivi existant ne donne pas accès aux anciennes alertes. L'[étude des CGU de X](./docs/X_REAL_WORLD_CASE_STUDY.md) montre pourquoi retrouver une version officielle antérieure exige encore une recherche séparée. Les heures indiquées sont celles des observations en UTC. La date d'effet d'un contrat peut être différente. SilentDiff ne fournit aucun avis juridique.

L'[audit fonctionnel et technique](./docs/PRODUCT_CAPABILITIES_AUDIT.md), l'[évaluation historique](./docs/HISTORICAL_MONITORING_ASSESSMENT.md) et la [feuille de route](./docs/TECHNICAL_ROADMAP.md) détaillent les essais, les limites et les coûts mesurés ou estimés.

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
- **Node.js** 22.13+ ou 24
- **pnpm** 11+
- **Docker et Docker Compose** (pour PostgreSQL 16)

### 1. Lancer en mode démo local (sans aucune clé payante)

```bash
git clone https://github.com/MENGUEDAVIS/silentdiff.git
cd silentdiff
cp .env.example .env
pnpm install --frozen-lockfile
pnpm test
pnpm dev
```

Ouvrez `http://localhost:3000/fr` ou `http://localhost:3000/en`. La démo simule les suivis sans envoyer d’e-mails. Les données restent en mémoire jusqu’au redémarrage.

### 2. Utiliser PostgreSQL 16

Dans votre fichier local `.env`, définissez `SILENTDIFF_DEMO_MODE=false`, un `SESSION_SECRET` aléatoire et stable, `DATABASE_URL` et `CONTEXT_DEV_API_KEY`. Les recherches externes et les suivis partagent les crédits de l’instance. La connexion OAuth sert à vérifier l’identité.

```bash
docker compose up -d --wait postgres
pnpm exec tsx --env-file=.env src/db/migrate.ts
pnpm dev
```

Lancez `pnpm exec tsx --env-file=.env src/worker/cli.ts --interval-ms=300000` dans un autre terminal. Le mode `EMAIL_PROVIDER=local` garde les messages de développement en mémoire. Pour recevoir les liens de confirmation et les alertes, configurez Resend et une adresse d’envoi vérifiée. Consultez le [guide de déploiement](./docs/DEPLOYMENT.md) pour créer un compte administrateur.

### 3. Autoriser la connexion avec Google

La connexion par mot de passe reste disponible. Pour proposer **Continuer avec Google** en français et en anglais, créez un client OAuth de type Application Web. Dans la configuration privée du serveur, renseignez `GOOGLE_OAUTH_CLIENT_ID` et `GOOGLE_OAUTH_CLIENT_SECRET`, puis passez `ENABLE_GOOGLE_OAUTH` à `true`. En développement, déclarez exactement `http://localhost:3000/api/auth/google/callback`. Le bouton reste masqué en démo ou si la configuration est incomplète.

Un premier passage crée un compte utilisateur si les inscriptions sont ouvertes. Si l'adresse appartient déjà à un compte SilentDiff, connectez-vous avec votre méthode habituelle puis associez Google dans **Profil et paramètres**. Vos suivis restent attachés au même compte. Le [guide de configuration Google](./docs/GOOGLE_AUTH_SETUP.md) donne les URI, la migration 0012 et la recette. Un testeur a retrouvé son tableau de bord avec un compte Google réel en local et sur le service hébergé. Il a aussi confirmé la réception de l’e-mail demandé depuis son profil en production.

### 4. Adapter les informations légales avant une installation publique

Les pages `/fr/terms`, `/fr/privacy` et `/fr/cookies` existent aussi sous `/en/` et se consultent sans compte. Elles décrivent le service hébergé sur `silentdiff.ndjanajerry.com`. Si vous exploitez votre propre instance, renseignez [votre identité et votre contact](./src/i18n/legal.ts) et adaptez les textes [français](./src/i18n/legal.fr.ts) et [anglais](./src/i18n/legal.en.ts) aux prestataires, aux durées de conservation et aux droits applicables chez vous.

### 5. Retrouver ou supprimer son compte

Un compte transféré sans mot de passe peut être récupéré depuis **Mot de passe oublié** avec l’adresse d’inscription. Le lien vaut une heure. Le nouveau mot de passe confirme l’adresse, ferme les anciennes sessions et conserve les suivis. Les alertes restent réglées comme avant. Vérifiez leur état dans **Mes suivis**. Désactiver les alertes annule les envois en attente. La réactivation s’applique aux prochains changements.

Pour fermer votre compte, ouvrez **Profil & Paramètres → Supprimer mon compte**. Demandez un code, saisissez-le dans la même session et confirmez la suppression définitive. Vous disposez de dix minutes et de cinq essais. Les autres abonnés conservent leurs suivis et les versions publiques partagées. Cette fonction nécessite PostgreSQL, une session récente enregistrée en base et un service de courrier opérationnel. Une installation publique doit configurer Resend. La boîte locale sert aux tests.

## Comment les pages sont lues

SilentDiff cherche d'abord les documents dans le catalogue et les liens publiés par l'entreprise. [Context.dev](https://www.context.dev/) peut compléter la découverte et signale les changements des pages suivies. Le serveur relit alors l'URL en HTTPS. Il compare le texte reçu avec la dernière copie complète. Une page refusée laisse la référence intacte.

Les nouveaux moniteurs sont quotidiens. Un passage du worker toutes les cinq minutes permet de reprendre les tâches en attente. Les pages qui dépendent d'une exécution JavaScript, les PDF et les variantes liées au pays peuvent échapper à la lecture. Les menus et les bannières peuvent produire du bruit dans la comparaison.

**Utiliser [Change Detection de Context.dev](https://docs.context.dev/scrape/changes).** Appliquez `pnpm db:migrate`, configurez `CONTEXT_DEV_API_KEY` et passez `ENABLE_CONTEXT_CHANGES=true` sur le serveur et le worker. Gardez un seul planificateur actif. L’option vaut `false` par défaut. Les nouveaux suivis sans moniteur distant utilisent alors `/web/scrape` avec `formats.changes` et un historique distinct par source partagée. Les anciens moniteurs conservent leurs webhooks. Aucune lecture payante supplémentaire ne leur est ajoutée.

Le mode planifié réserve un crédit par URL active et par jour UTC au maximum. [L’option est incluse dans le prix de la lecture](https://docs.context.dev/account/credits). Context.dev conserve une copie du texte. Dans l’admin, le dernier signal et les nombres de lignes disponibles décrivent sa lecture. La comparaison de SilentDiff repose toujours sur la page de l’éditeur. Un signal sans différence locale entraîne un nouveau contrôle après cinq minutes, sans frais Context.dev. Si le service de collecte ne répond plus ou si le budget est épuisé, la lecture directe prend le relais. Remettre le réglage sur `false` conserve cette lecture pour les suivis déjà planifiés.

---

## Bring Your Own Keys (BYOK)

En auto-hébergement, vous gérez les clés et les plafonds des services utilisés.

| Couche | Fournisseurs supportés | Variables d'environnement |
|---|---|---|
| **Connexion Google facultative** | Google OpenID Connect, client Web | `ENABLE_GOOGLE_OAUTH`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` |
| **Surveillance web** | Context.dev Monitors API, Mode Fixture hors-ligne | `CONTEXT_DEV_API_KEY`, `SILENTDIFF_DEMO_MODE`, `CONTEXT_DEV_MONTHLY_CREDIT_CAP`, `CONTEXT_DEV_MAX_ACTIVE_MONITORS` |
| **Analyse IA (optionnelle)** | **AWS Bedrock** (`amazon.nova-lite-v1:0`, Claude Haiku), **Anthropic** (Claude), **OpenAI**, **Google Gemini**, **xAI Grok**, ou `disabled` | `ENABLE_AI_EXPLAINER`, `AI_PROVIDER`, `AI_MODEL`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`, `AWS_REGION`, `AWS_BEARER_TOKEN_BEDROCK` |
| **Envoi d'emails** | **Resend** en production, **local** en mémoire pour les tests | `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM` |

---

## Avant de dire oui

Dans [Avant de dire oui](./docs/before-you-agree.md), collez un lien public ou cherchez WhatsApp. Choisissez la politique de confidentialité, puis « Comment mes données sont-elles utilisées ? ». Après confirmation, SilentDiff affiche les passages concernés. Hors démo, les pages sont conservées sans être rattachées à votre compte. Un suivi en pause ne bloque pas la lecture. Après votre accord, Context.dev peut chercher et lire les documents publics. L’administration indique les crédits utilisés. Les explications facultatives de Bedrock ont leur propre plafond quotidien.

`ENABLE_BEFORE_YOU_AGREE=false` retire les pages. Le lecteur est activé par défaut sur Lightsail et en mode démo. Ailleurs, activez-le dans la configuration. Les limites et la vérification locale sont dans [docs/before-you-agree.md](./docs/before-you-agree.md).

## Architecture

```text
src/
  domain/        Logique pure déterministe (URL/SSRF, diff LCS, cycle de vie, HMAC webhook, découverte)
  application/   Ports, authentification de session, ledger de budget atomique, mutualisation des moniteurs
  adapters/      Collecteur HTTPS, Context.dev, Google OIDC, fixtures, explicateur IA BYOK/Bedrock, email Resend/local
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
pnpm format:check               # Prettier
pnpm lint                       # ESLint strict + interdiction de process.env hors src/config/
pnpm typecheck                  # TypeScript strict + noUncheckedIndexedAccess
pnpm test                       # Suites Vitest (domaine, SSRF, HMAC, concurrence, prompt injection, cross-tenant)
pnpm audit --audit-level=high   # Audit des dépendances
pnpm build                      # Build production Next.js
```

Pour inclure les tests d'intégration, utilisez une base locale jetable nommée `silentdiff_test` sur `127.0.0.1` et exportez son URL PostgreSQL dans `SILENTDIFF_TEST_DATABASE_URL`. Sans cette variable, Vitest ignore les suites PostgreSQL. Les tests Google utilisent des clés de test locales.

---

## Communauté et contribution

- Guide complet de contribution : [CONTRIBUTING.md](./CONTRIBUTING.md)
- Code de conduite : [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)
- Politique de divulgation de sécurité : [SECURITY.md](./SECURITY.md)
- Journal des versions : [CHANGELOG.md](./CHANGELOG.md)
- Distribué sous licence [Apache 2.0](./LICENSE).
