import fs from "node:fs";
import path from "node:path";
import { ByokChangeExplainer } from "@/adapters/ai-explainer";
import { ContextDevMonitorProvider } from "@/adapters/monitor-context-dev";
import { listWaybackHistory } from "@/adapters/wayback";
import { loadConfig } from "@/config";
import { computeDeterministicDiff } from "@/domain/diff";
import { loadVerifiedFixture } from "@/fixtures/registry";

function loadDotEnvIntoRecord(): Record<string, string | undefined> {
  const merged: Record<string, string | undefined> = { ...process.env };
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#") || !line.includes("=")) continue;
      const idx = line.indexOf("=");
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
      if (k && !(k in process.env)) merged[k] = v;
    }
  }
  return merged;
}

async function main() {
  const cfg = loadConfig(loadDotEnvIntoRecord());
  console.log("=== SilentDiff Live Smoke Test ===");

  // 1. Context.dev read-only monitor limits (0 credits)
  if (cfg.contextDevApiKey) {
    const provider = new ContextDevMonitorProvider({ apiKey: cfg.contextDevApiKey });
    const limits = await provider.getActiveMonitorCount();
    console.log(`[Context.dev] Connected OK (monitors_used=${limits.used}, monitors_limit=${limits.limit}, 0 credits used)`);
  } else {
    console.log("[Context.dev] Skipped (CONTEXT_DEV_API_KEY not set)");
  }

  // 2. Wayback Machine CDX lookup (0 credits, public archive)
  const history = await listWaybackHistory({ rawUrl: "https://stripe.com/pricing", limit: 3 });
  console.log(`[Wayback CDX] Found ${history.length} historical captures for stripe.com/pricing`);
  for (const h of history) {
    console.log(`  - ${h.capturedAtUtc} (${h.source})`);
  }

  // 3. AWS Bedrock Converse API (if AWS_BEARER_TOKEN_BEDROCK is set)
  if (cfg.aiProvider === "bedrock" && cfg.awsBearerTokenBedrock) {
    const v1 = loadVerifiedFixture("northstar-pricing-v1");
    const v2 = loadVerifiedFixture("northstar-pricing-v2");
    const diff = computeDeterministicDiff(v1.content, v2.content);
    const explainer = new ByokChangeExplainer({
      provider: "bedrock",
      model: cfg.aiModel,
      awsRegion: cfg.awsRegion,
      awsBearerTokenBedrock: cfg.awsBearerTokenBedrock,
    });
    const explained = await explainer.explain({
      oldText: v1.content,
      newText: v2.content,
      diff,
      language: "fr",
      documentTitle: "Tarifs Northstar Cloud",
      sourceUrl: v2.sourceUrl,
    });
    console.log(`[AWS Bedrock] status=${explained.analysisStatus}, model=${explained.model}`);
    console.log(`[AWS Bedrock] summary: ${explained.summary}`);
  } else {
    console.log("[AWS Bedrock] Skipped (set AI_PROVIDER=bedrock and AWS_BEARER_TOKEN_BEDROCK in .env)");
  }
}

main().catch((err: unknown) => {
  console.error("Smoke test failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
