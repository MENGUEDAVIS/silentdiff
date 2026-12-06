import { createHash } from "node:crypto";

export interface FrozenFixtureEntry {
  readonly versionId: string;
  readonly companyName: string;
  readonly companySlug: string;
  readonly sourceUrl: string;
  readonly category: "tos" | "privacy" | "pricing" | "api";
  readonly observedAtUtc: string;
  readonly isSimulated: true;
  readonly content: string;
  readonly sha256: string;
}

export class FixtureIntegrityError extends Error {
  public readonly code = "FIXTURE_INTEGRITY_ERROR";
  constructor(message: string) {
    super(message);
    this.name = "FixtureIntegrityError";
  }
}

export function computeContentSha256(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

const NORTHSTAR_PRICING_V1 = [
  "Section 4.2, Plan Billing and Unused Credits",
  "All paid workspaces are billed monthly in USD unless a written annual order applies.",
  "The Starter plan is priced at $9 per seat per month and includes 10,000 monthly requests.",
  "Unused monthly request credits roll over for 30 days.",
].join("\n");

const NORTHSTAR_PRICING_V2 = [
  "Section 4.2, Plan Billing and Unused Credits",
  "All paid workspaces are billed monthly in USD unless a written annual order applies.",
  "The Starter plan is priced at $19 per seat per month and includes 10,000 monthly requests.",
  "Unused monthly request credits expire at the end of each billing cycle.",
].join("\n");

/**
 * Single immutable fixture registry with mandatory SHA-256 digests.
 * Uses strictly fictional companies ("Northstar Cloud") so simulated changes
 * are never confused with observed real-company policies.
 */
export const IMMUTABLE_FIXTURE_REGISTRY: readonly FrozenFixtureEntry[] =
  Object.freeze([
    Object.freeze({
      versionId: "northstar-pricing-v1",
      companyName: "Northstar Cloud",
      companySlug: "northstar-cloud",
      sourceUrl: "https://northstar-cloud.example/pricing",
      category: "pricing" as const,
      observedAtUtc: "2026-12-04T08:12:00Z",
      isSimulated: true as const,
      content: NORTHSTAR_PRICING_V1,
      sha256:
        "cc0c1e0136d0cbb55d6320e79cbb4480d53c10f0f0c74930b658194f694b22cb",
    }),
    Object.freeze({
      versionId: "northstar-pricing-v2",
      companyName: "Northstar Cloud",
      companySlug: "northstar-cloud",
      sourceUrl: "https://northstar-cloud.example/pricing",
      category: "pricing" as const,
      observedAtUtc: "2026-12-05T08:14:00Z",
      isSimulated: true as const,
      content: NORTHSTAR_PRICING_V2,
      sha256:
        "45a2a7a459597bdae047ae2d2bca3f6e836e144cbc93647d50e1b5df772a62de",
    }),
  ]);

/**
 * Loads and verifies a fixture entry by versionId from an explicit registry.
 * Rejects unknown versions and tampered content regardless of load order.
 */
export function loadVerifiedFixture(
  versionId: string,
  registry: readonly FrozenFixtureEntry[] = IMMUTABLE_FIXTURE_REGISTRY,
): FrozenFixtureEntry {
  const entry = registry.find((item) => item.versionId === versionId);
  if (!entry) {
    throw new FixtureIntegrityError(`Unknown fixture version: ${versionId}`);
  }
  if (!/^[a-f0-9]{64}$/.test(entry.sha256)) {
    throw new FixtureIntegrityError(
      `Fixture ${versionId} is missing a valid SHA-256 integrity digest.`,
    );
  }
  const actual = computeContentSha256(entry.content);
  if (actual !== entry.sha256) {
    throw new FixtureIntegrityError(
      `SHA-256 mismatch for fixture ${versionId}: expected ${entry.sha256}, computed ${actual}`,
    );
  }
  return entry;
}
