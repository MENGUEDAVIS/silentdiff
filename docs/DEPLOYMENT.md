# Deploying SilentDiff on a Production Linux Server

> **Context.dev supports this work** through its ambassador program. SilentDiff uses Context.dev to read pages that change over time. New Context.dev accounts get **25% off for 6 months** with the code `DAVIS25OFF` or [this link](https://link.context.dev/davis-jerry).


This guide deploys SilentDiff on a single Linux server with a custom subdomain (for example, `radar.example.com`) and automatic Let's Encrypt HTTPS via Caddy.

## 1. Prerequisites

- A Linux server (Ubuntu 22.04+, Debian 12+, or similar) with a public IPv4 address.
- Docker Engine and Docker Compose v2 installed (`docker compose version`).
- Inbound firewall ports `80/tcp`, `443/tcp`, and `443/udp` open to the internet (required for Let's Encrypt ACME verification and HTTPS/HTTP3).

## 2. Configure DNS

In your DNS provider, create an `A` record pointing your chosen subdomain to your server's public IPv4 address:

| Type | Name                              | Value                | TTL   |
| ---- | --------------------------------- | -------------------- | ----- |
| `A`  | `radar` (for `radar.example.com`) | `<YOUR_SERVER_IPV4>` | `300` |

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

# Mode: set to "false" when using live Context.dev monitoring
SILENTDIFF_DEMO_MODE=false
SILENTDIFF_RUN_WORKER=false
CONTEXT_DEV_API_KEY=<your-context-dev-api-key>
CONTEXT_OAUTH_CLIENT_ID=<your-context-oauth-client-id>
CONTEXT_OAUTH_CLIENT_SECRET=<your-context-oauth-client-secret>
CONTEXT_DEV_MONTHLY_CREDIT_CAP=10000
CONTEXT_DEV_MAX_ACTIVE_MONITORS=85

# Feature flags (exact "true" or "false" only)
ENABLE_AI_EXPLAINER=false
ENABLE_GLOBAL_KILL_SWITCH=false
# Optional. Defaults to false when SILENTDIFF_DEMO_MODE=false.
ENABLE_BEFORE_YOU_AGREE=false
BYA_BEDROCK_DAILY_CAP=0

# Email delivery (use Resend in production)
EMAIL_PROVIDER=resend
EMAIL_FROM=alerts@radar.example.com
RESEND_API_KEY=<your-resend-api-key>
```

Compose starts one dedicated worker. After each cycle, it waits five minutes
before the next run. Set `SILENTDIFF_RUN_WORKER=true` only when running the
app without a separate worker or cron trigger.

AI summaries are optional. To use Bedrock, set `ENABLE_AI_EXPLAINER=true`,
`AI_PROVIDER=bedrock`, `AI_MODEL`, `AWS_REGION` and `AWS_BEARER_TOKEN_BEDROCK`.
The admin test makes one billable request using fictional data. If AWS returns
`Operation not allowed`, ask [AWS Support](https://repost.aws/knowledge-center/bedrock-invokemodel-api-error)
to check account restrictions. SilentDiff falls back to the exact diff when
a summary cannot be verified.

Under **Shared Sources** in the admin console, choose which popular pages to
publish. To import the whole selection into PostgreSQL at deployment, set
`SILENTDIFF_IMPORT_POPULAR_SOURCES=true` for the migration run, then unset it.
Existing URLs, including paused and private sources, keep their current state.
Importing pages creates no subscriptions or upstream monitors.

For production mail, configure Resend and a verified sender. The local inbox
is for in-memory development previews.

Restrict file permissions on `.env`.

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
{
  "status": "ok",
  "timestamp": "2026-12-06T18:00:00.000Z",
  "service": "silentdiff"
}
```

## 5. Verify Database Migrations

The app container runs the bundled migration command before starting Next.js. The first
container startup applies pending PostgreSQL migrations; if the database is
unreachable or a migration fails, the app does not start. Migrations are tracked
in `schema_migrations` and are safe to re-run.

To run them manually when troubleshooting:

```bash
docker compose -f docker-compose.prod.yml exec app ./node_modules/.bin/tsx src/db/migrate.ts
```

## 6. Seed and Verify the Operator Admin Account

Create the operator in PostgreSQL after the app is healthy. From the repository
root, run these commands in Bash. Use a unique password of at least 10 characters.
The setup script is mounted read-only for this one command.

```bash
read -r -p 'Operator email > ' operator_email
read -r -s -p 'Operator password > ' operator_password
printf '\n'
printf '%s\n' "$operator_password" | docker compose -f docker-compose.prod.yml \
  run --rm -T --no-deps -v "$PWD/scripts/seed-admin.ts:/app/scripts/seed-admin.ts:ro" \
  app ./node_modules/.bin/tsx scripts/seed-admin.ts --email "$operator_email" --password-stdin
unset operator_password
```

Open `https://radar.example.com/en/admin/login` or `/fr/admin/login` and sign in
with that email and password. Running the command again leaves the account
unchanged unless you pass `--update`. `ADMIN_ACCESS_KEY` applies only to the
demo. The `admins` and `users` tables hold separate accounts.

## 7. Update Context.dev OAuth Callback URL

OAuth sign-in is optional. Monitoring and discovery use the instance’s API key and credit allowance. In the Context.dev dashboard (`https://context.dev/dashboard/oauth-apps`), update your OAuth App redirect URI to match your custom subdomain:

```text
https://radar.example.com/api/auth/context/callback
```

The app configures a signed webhook URL when it creates each Context.dev monitor.
It generates a monitor-specific callback path:

```text
https://radar.example.com/api/webhooks/context/<watchId>
```

For production monitoring:

1. Set `APP_BASE_URL` to the public HTTPS origin and configure `CONTEXT_DEV_API_KEY`.
   `SESSION_SECRET` must be a strong, persistent secret because it encrypts each
   monitor's webhook secret in PostgreSQL; do not rotate it without a planned
   secret re-encryption procedure.
2. Keep PostgreSQL available. The server looks up candidate IDs, validates
   URLs, and stores monitor bindings, baselines, and webhook events. Operator
   additions become searchable by domain. Direct submissions and historical
   entries with unknown provenance stay out of domain search.
3. Discovery alone does not start monitoring. The signed-in user explicitly
   selects up to three verified pages. SilentDiff creates or reuses one
   Context.dev monitor per canonical URL, captures a complete baseline, and
   records the user's subscription.
4. If the first capture is incomplete, the new subscription and monitor are
   paused and the activation request reports failure. The dashboard exposes a
   paused-monitor status; investigate the source before resuming.
5. SilentDiff verifies the signature over the raw body. A `204` response
   confirms durable receipt or a duplicate delivery. Processing continues
   after the response. The worker retries unfinished events and makes up to
   five attempts per email. Check worker logs for delivery failures.
6. Each account can have ten active subscriptions, including up to three
   pages outside the built-in and operator catalogues. After expiry, existing
   watches can stay active for 24 hours without a subscriber. Expired
   subscriptions receive no alerts.
7. The budget ledger reserves one daily check per monitored URL through
   the end of the UTC month. An uncertain creation keeps its reservation
   while the worker checks for a matching monitor. The ledger estimates
   commitments and cannot report a provider account balance.

## 8. Updating and Maintenance

To deploy a new release:

```bash
git pull --ff-only
docker compose -f docker-compose.prod.yml up -d --build
```

Inspect logs if anything fails to start:

```bash
docker compose -f docker-compose.prod.yml logs -f app caddy
```

## 9. AWS Lightsail Container Service with Managed PostgreSQL

The GitHub Actions workflow deploys the web container to Lightsail Container
Service in `us-east-1`. It does not create a database. Create a Lightsail
Managed PostgreSQL database separately in the same region; do not run
PostgreSQL as a sidecar in the container service.

Before deploying:

1. Create the managed PostgreSQL database and database/schema credentials, and
   configure its network access for the Lightsail container service.
2. Add a `DATABASE_URL` string to the AWS Secrets Manager secret
   `silentdiff/prod`, for example:

   ```text
   postgres://USER:PASSWORD@DATABASE_ENDPOINT:5432/DATABASE_NAME?sslmode=verify-full
   ```

   The `lightsail` Docker target includes the [AWS regional CA bundle](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html).
   For hosts under `.us-east-1.rds.amazonaws.com`, the workflow sets
   `sslmode=verify-full` and `sslrootcert=/app/rds-us-east-1.pem` in the
   container's connection URL. Both migrations and the app verify the server
   name and certificate. The secret in AWS stays unchanged. When AWS updates
   the bundle, verify its roots before updating the Dockerfile checksum.

   URL-encode reserved characters in the username or password. Use a database
   endpoint reachable from Lightsail. The local hostname and Compose service
   names in the examples only work in their original environments. The sync
   script rejects them before updating Secrets Manager. The deployment job
   rejects them before creating a Lightsail deployment. The sync script uses
   `tsx` from the project dependencies installed by `pnpm install`.

3. Keep the existing production settings in the same secret, including
   `SESSION_SECRET` and `CONTEXT_DEV_API_KEY`. For real email delivery, also set
   `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, and `EMAIL_FROM`.
4. Deploy through the existing GitHub Actions workflow. It requires a
   non-empty `DATABASE_URL` and passes it to the Lightsail container. On
   container startup, the migration runner applies the schema before serving
   requests. A missing or unreachable database prevents the app from starting.
5. Lightsail runs the scheduler in the web container. The deploy job checks the
   Lightsail deployment state and requires two successful `GET /api/health`
   responses with `X-SilentDiff-Revision` matching the full Git commit ID.
   If the role cannot read deployment status, the job warns and uses the public
   check alone. On failure it requests startup error counts without printing
   container logs.

Pushes to `main` deploy changes to `src/`, `public/` or the build inputs listed
in `.github/workflows/deploy-aws.yml`. Documentation, test and workflow changes
alone run CI without replacing the container. To check the active and failed
revisions without building or deploying an image, run:

```bash
gh workflow run deploy-aws.yml --ref main -f operation=inspect
```

Manual runs default to `inspect`. Choose `deploy` to publish a revision, including
a change to deployment settings alone. The inspection uses
`lightsail:GetContainerServiceDeployments`. For a failed deployment, it checks
the PostgreSQL URL on the runner without showing its value or attempting a
database connection. The optional startup counts also
require `lightsail:GetContainerLog`.

Deployments from `main` pause before publishing an image if the active
container lacks the workflow's `SILENTDIFF_STORAGE=postgresql` marker.
CI still runs. Preserve the accounts, subscriptions and settings held in
memory. Check the imported data and operator access before replacing the old
container. PostgreSQL migrations cannot read another process's memory.
Redeploying its image will not restore that data.

After checking the transfer, run the workflow manually on `main` with
`operation=deploy` and set `migrated_version` to the active Lightsail version
number you checked. A different version keeps the deployment paused.
Subsequent deployments use the PostgreSQL marker automatically.

PostgreSQL stores user accounts, profile changes, OAuth-created user records,
verification/reset/unsubscribe tokens, the public-signup setting, discovered
documents, subscriptions, shared sources, monitoring baselines, and webhook
events. Back up the database before schema upgrades and protect the persistent
`SESSION_SECRET` used to decrypt monitor webhook credentials.

### Before You Agree and billing

Apply migrations through `0023_library_watches.sql` before restarting both the app and scheduler. The worker checks shared policies when Before You Agree is enabled. Check available Context.dev capacity and the monthly credit cap before enabling this feature. Set `ENABLE_BEFORE_YOU_AGREE=true` for the workspace and public reader. The Lightsail workflow already sets this flag. Set BYA_BEDROCK_DAILY_CAP in the deployment secret to allow hosted readings to use Bedrock. The workflow defaults to zero. To enable Bedrock explanations outside demo mode, configure the Bedrock provider, region, model and bearer token, then set a positive `BYA_BEDROCK_DAILY_CAP`. An explicit `ENABLE_AI_EXPLAINER=false` blocks calls. With this flag unset, the reading budget only enables reading explanations. Setting it to true also enables monitoring summaries, which are outside the reading cap. Check the separate reading status and remaining daily capacity in the admin dashboard.
