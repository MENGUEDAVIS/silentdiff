# Deploying SilentDiff on a Production Linux Server

This guide deploys SilentDiff on a single Linux server with a custom subdomain (for example, `radar.example.com`) and automatic Let's Encrypt HTTPS via Caddy.

## 1. Prerequisites

- A Linux server (Ubuntu 22.04+, Debian 12+, or similar) with a public IPv4 address.
- Docker Engine and Docker Compose v2 installed (`docker compose version`).
- Inbound firewall ports `80/tcp`, `443/tcp`, and `443/udp` open to the internet (required for Let's Encrypt ACME verification and HTTPS/HTTP3).

## 2. Configure DNS

In your DNS provider, create an `A` record pointing your chosen subdomain to your server's public IPv4 address:

| Type | Name | Value | TTL |
| --- | --- | --- | --- |
| `A` | `radar` (for `radar.example.com`) | `<YOUR_SERVER_IPV4>` | `300` |

Wait until DNS resolves before starting Caddy:

```bash
dig +short radar.example.com A
```

## 3. Clone and Create `.env`

Clone the repository onto the server and copy the environment template:

```bash
git clone https://github.com/MENGUEDAVIS/silentdiff.git
cd silentdiff
cp .env.example .env
```

Generate strong random secrets:

```bash
openssl rand -hex 32   # use for SESSION_SECRET
openssl rand -hex 24   # use for POSTGRES_PASSWORD
openssl rand -hex 24   # use for ADMIN_ACCESS_KEY
```

Edit `.env` and set the production values:

```env
NODE_ENV=production
APP_DOMAIN=radar.example.com
APP_BASE_URL=https://radar.example.com

# PostgreSQL 16 (used by docker-compose.prod.yml)
POSTGRES_USER=silentdiff
POSTGRES_PASSWORD=<generated-postgres-password>
POSTGRES_DB=silentdiff
DATABASE_URL=postgres://silentdiff:<generated-postgres-password>@postgres:5432/silentdiff

# Core security secrets
SESSION_SECRET=<generated-session-secret>
ADMIN_ACCESS_KEY=<generated-admin-access-key>

# Mode: set to "false" when using live Context.dev monitoring
SILENTDIFF_DEMO_MODE=false
CONTEXT_DEV_API_KEY=<your-context-dev-api-key>
CONTEXT_OAUTH_CLIENT_ID=<your-context-oauth-client-id>
CONTEXT_OAUTH_CLIENT_SECRET=<your-context-oauth-client-secret>
CONTEXT_DEV_MONTHLY_CREDIT_CAP=10000
CONTEXT_DEV_MAX_ACTIVE_MONITORS=85

# Feature flags (exact "true" or "false" only)
ENABLE_AI_EXPLAINER=false
ENABLE_GOOGLE_OAUTH=false
ENABLE_GLOBAL_KILL_SWITCH=false

# Email delivery (use Resend in production)
EMAIL_PROVIDER=resend
EMAIL_FROM=alerts@radar.example.com
RESEND_API_KEY=<your-resend-api-key>
```

Restrict file permissions on `.env`:

```bash
chmod 600 .env
```

## 4. Launch the Production Stack

Build and start PostgreSQL, the Next.js app, the background worker, and Caddy:

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

Check container health:

```bash
docker compose -f docker-compose.prod.yml ps
```

Caddy automatically provisions and renews a Let's Encrypt TLS certificate for `APP_DOMAIN` on first boot. Verify the health endpoint over HTTPS:

```bash
curl -fsS https://radar.example.com/api/health
```

Expected response:

```json
{"status":"ok","timestamp":"2026-12-06T18:00:00.000Z","service":"silentdiff"}
```

## 5. Run Database Migrations

Apply the PostgreSQL schema migrations inside the running `app` container:

```bash
docker compose -f docker-compose.prod.yml exec app pnpm db:migrate
```

Migrations are tracked in `schema_migrations` and are safe to re-run on subsequent deploys.

## 6. Seed and Verify the Operator Admin Account

The `admins` table is strictly isolated from the `users` table.

1. Seed your initial operator row in PostgreSQL (replace the email and scrypt hash, or sign in via the admin console):
   ```bash
   docker compose -f docker-compose.prod.yml exec postgres \
     psql -U silentdiff -d silentdiff -c \
     "SELECT id, email, display_name, created_at FROM admins;"
   ```
2. Visit `https://radar.example.com/en/admin` (or `/fr/admin`) and authenticate using your configured `ADMIN_ACCESS_KEY` and operator credentials.
3. Rotate the initial password immediately from the Admin Profile panel.

## 7. Update Context.dev OAuth Callback URL

In the Context.dev dashboard (`https://context.dev/dashboard/oauth-apps`), update your OAuth App redirect URI to match your custom subdomain:

```text
https://radar.example.com/api/auth/context/callback
```

If you configure Context.dev webhooks for monitored sources, point them to:

```text
https://radar.example.com/api/webhooks/context/<watchId>
```

## 8. Updating and Maintenance

To deploy a new release:

```bash
git pull --ff-only
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec app pnpm db:migrate
```

Inspect logs if anything fails to start:

```bash
docker compose -f docker-compose.prod.yml logs -f app caddy
```
