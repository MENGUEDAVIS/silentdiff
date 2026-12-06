import fs from "node:fs";
import path from "node:path";
import { ByokChangeExplainer } from "@/adapters/ai-explainer";
import { loadConfig } from "@/config";
import { computeDeterministicDiff } from "@/domain/diff";

function loadEnv(): Record<string, string | undefined> {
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

function htmlToPlainLines(html: string): string {
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, "\n")
    .replace(/<style[\s\S]*?<\/style>/gi, "\n")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#36;/g, "$");
  return stripped
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && /\$|month|year|plan|free|pro|plus|team|enterprise|seat|member|price|pricing|billing/i.test(l))
    .slice(0, 60)
    .join("\n");
}

async function fetchWaybackCapture(targetUrl: string, year: string): Promise<{ timestamp: string; archiveUrl: string; text: string }> {
  const cdx = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(targetUrl)}&from=${year}0101&to=${year}1231&output=json&filter=statuscode:200&limit=1&fl=timestamp,original`;
  const res = await fetch(cdx);
  if (!res.ok) throw new Error(`CDX HTTP ${res.status}`);
  const rows = (await res.json()) as string[][];
  const row = rows[1];
  if (!row || !row[0] || !row[1]) throw new Error(`No ${year} Wayback capture for ${targetUrl}`);
  const archiveUrl = `https://web.archive.org/web/${row[0]}id_/${row[1]}`;
  const pageRes = await fetch(archiveUrl);
  if (!pageRes.ok) throw new Error(`Archive fetch HTTP ${pageRes.status}`);
  const html = await pageRes.text();
  return { timestamp: row[0], archiveUrl, text: htmlToPlainLines(html) };
}

async function main() {
  const cfg = loadConfig(loadEnv());
  const target = "https://linear.app/pricing";
  console.log(`=== Live Wayback Machine + Deterministic Diff + AWS Bedrock Eval ===`);
  console.log(`Target: ${target}`);

  const oldCap = await fetchWaybackCapture(target, "2023");
  const newCap = await fetchWaybackCapture(target, "2025");
  console.log(`Old capture (${oldCap.timestamp}): ${oldCap.archiveUrl} (${oldCap.text.split("\n").length} pricing lines)`);
  console.log(`New capture (${newCap.timestamp}): ${newCap.archiveUrl} (${newCap.text.split("\n").length} pricing lines)`);

  const diff = computeDeterministicDiff(oldCap.text, newCap.text);
  console.log(`Deterministic diff: hasChanges=${diff.hasChanges}, +${diff.addedCount} / -${diff.removedCount} lines`);

  if (!cfg.awsBearerTokenBedrock) {
    console.log("Skipping Bedrock call: AWS_BEARER_TOKEN_BEDROCK not set");
    return;
  }

  const explainer = new ByokChangeExplainer({
    provider: "bedrock",
    model: cfg.aiModel,
    awsRegion: cfg.awsRegion,
    awsBearerTokenBedrock: cfg.awsBearerTokenBedrock,
  });

  const explained = await explainer.explain({
    oldText: oldCap.text,
    newText: newCap.text,
    diff,
    language: "fr",
    documentTitle: "Linear Pricing (Wayback 2023 vs 2025)",
    sourceUrl: target,
  });

  console.log(`\n[AWS Bedrock Result] status=${explained.analysisStatus}, impact=${explained.potentialImpact}, model=${explained.model}`);
  console.log(`Summary: ${explained.summary}`);
  console.log(`Claims (${explained.claims.length}):`);
  for (const c of explained.claims) {
    console.log(`  - ${c.title}: ${c.detail}`);
    if (c.oldQuote) console.log(`    oldQuote (verified): "${c.oldQuote}"`);
    if (c.newQuote) console.log(`    newQuote (verified): "${c.newQuote}"`);
  }
  console.log(`Uncertainties: ${explained.uncertainties.join(" | ")}`);
}

main().catch((err: unknown) => {
  console.error("Eval failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
