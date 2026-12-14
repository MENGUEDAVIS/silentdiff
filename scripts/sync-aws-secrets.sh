#!/usr/bin/env bash
set -euo pipefail

# Syncs local .env secrets into AWS Secrets Manager (silentdiff/prod)
# without printing any secret values to stdout.
REGION="${AWS_REGION:-us-east-1}"
SECRET_NAME="${AWS_SECRET_NAME:-silentdiff/prod}"
ENV_FILE="${1:-.env}"

if [ ! -f "$ENV_FILE" ]; then
  echo "Error: $ENV_FILE not found." >&2
  exit 1
fi

TMP_JSON=$(mktemp)
trap 'rm -f "$TMP_JSON"' EXIT

(
  cd "$(dirname "$0")/.."
  node --import tsx -e '
const fs = require("node:fs");
const crypto = require("node:crypto");
const { parseEnv } = require("node:util");
const { lightsailDatabaseIssue } = require("./scripts/lightsail-database.ts");
const lines = fs.readFileSync(0, "utf8").split("\n");
const out = {};
for (const raw of lines) {
  const line = raw.trim();
  if (!line || line.startsWith("#")) continue;
  const idx = line.indexOf("=");
  if (idx <= 0) continue;
  const key = line.slice(0, idx).trim();
  const val = key === "DATABASE_URL" ? parseEnv(line).DATABASE_URL : line.slice(idx + 1).trim();
  if (val !== "") out[key] = val;
}
const issue = lightsailDatabaseIssue(out.DATABASE_URL);
if (issue) throw new Error(issue);
// Ensure production-safe defaults for required secrets if still placeholders
if (!out.SESSION_SECRET || out.SESSION_SECRET.startsWith("dev-only-") || out.SESSION_SECRET.startsWith("replace-")) {
  out.SESSION_SECRET = crypto.randomBytes(32).toString("hex");
}
if (!out.CRON_SECRET || out.CRON_SECRET.startsWith("replace-")) {
  out.CRON_SECRET = crypto.randomBytes(32).toString("hex");
}
if (!out.CONTEXT_DEV_WEBHOOK_SECRET) {
  out.CONTEXT_DEV_WEBHOOK_SECRET = crypto.randomBytes(24).toString("hex");
}
fs.writeFileSync(process.argv[1], JSON.stringify(out), { mode: 0o600 });
console.log("Prepared", Object.keys(out).length, "keys for AWS Secrets Manager.");
' "$TMP_JSON"
) < "$ENV_FILE"

if aws secretsmanager describe-secret --secret-id "$SECRET_NAME" --region "$REGION" >/dev/null 2>&1; then
  aws secretsmanager put-secret-value \
    --secret-id "$SECRET_NAME" \
    --secret-string "file://$TMP_JSON" \
    --region "$REGION" >/dev/null
  echo "Updated AWS Secrets Manager secret: $SECRET_NAME ($REGION)"
else
  aws secretsmanager create-secret \
    --name "$SECRET_NAME" \
    --description "SilentDiff production runtime secrets" \
    --secret-string "file://$TMP_JSON" \
    --region "$REGION" >/dev/null
  echo "Created AWS Secrets Manager secret: $SECRET_NAME ($REGION)"
fi
