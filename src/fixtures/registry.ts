import { createHash } from "node:crypto";
import {
  ATELIER_TEXTS,
  type AtelierTextId,
} from "@/fixtures/before-you-agree-texts";

export interface FrozenFixtureEntry {
  readonly versionId: string;
  readonly companyName: string;
  readonly companySlug: string;
  readonly sourceUrl: string;
  readonly category: "tos" | "privacy" | "pricing" | "api" | "other";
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
const NORTHSTAR_FIXTURES: readonly FrozenFixtureEntry[] = Object.freeze([
  Object.freeze({
    versionId: "northstar-pricing-v1",
    companyName: "Northstar Cloud",
    companySlug: "northstar-cloud",
    sourceUrl: "https://northstar-cloud.example/pricing",
    category: "pricing" as const,
    observedAtUtc: "2026-12-04T08:12:00Z",
    isSimulated: true as const,
    content: NORTHSTAR_PRICING_V1,
    sha256: "cc0c1e0136d0cbb55d6320e79cbb4480d53c10f0f0c74930b658194f694b22cb",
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
    sha256: "45a2a7a459597bdae047ae2d2bca3f6e836e144cbc93647d50e1b5df772a62de",
  }),
]);

const ATELIER_FIXTURE_META: Record<
  AtelierTextId,
  {
    readonly category: FrozenFixtureEntry["category"];
    readonly sourceUrl: string;
    readonly observedAtUtc: string;
    readonly sha256: string;
  }
> = {
  "atelier-pricing-fr": {
    category: "pricing",
    sourceUrl: "https://atelier-lumen.example/fr/pricing",
    observedAtUtc: "2026-11-03T09:00:00Z",
    sha256: "ee3f78b9dd6be0079a2555612e19f1d1a54ded778c4fd1aacbe9bd7186114bf5",
  },
  "atelier-pricing-en": {
    category: "pricing",
    sourceUrl: "https://atelier-lumen.example/en/pricing",
    observedAtUtc: "2026-11-03T09:00:00Z",
    sha256: "76240cfa78f39cfae55f5b65ba8a2e5b99d28ccea5c8e09ad3051383f1d26e38",
  },
  "atelier-terms-fr-v1": {
    category: "tos",
    sourceUrl: "https://atelier-lumen.example/fr/terms",
    observedAtUtc: "2026-10-02T09:00:00Z",
    sha256: "ff3aa1fb5f83d02ab9b905824c2f0f712207eee88aa24b050175299b26e85d3c",
  },
  "atelier-terms-fr-v2": {
    category: "tos",
    sourceUrl: "https://atelier-lumen.example/fr/terms",
    observedAtUtc: "2026-12-16T09:00:00Z",
    sha256: "01ad2bd41bb86b9dab1ea0daf3af403c0634cc6c7a67443fe655b1963974f28e",
  },
  "atelier-terms-en-v1": {
    category: "tos",
    sourceUrl: "https://atelier-lumen.example/en/terms",
    observedAtUtc: "2026-10-02T09:00:00Z",
    sha256: "cebeb62c5f14c3a39e8fd6e1ba6ebb8d27544ce238bb1831f4587d64ed1242e3",
  },
  "atelier-terms-en-v2": {
    category: "tos",
    sourceUrl: "https://atelier-lumen.example/en/terms",
    observedAtUtc: "2026-12-16T09:00:00Z",
    sha256: "893788361315168a64fc4d9a16334b557dc86e230d8a46e0c8592e05a914be61",
  },
  "atelier-privacy-fr": {
    category: "privacy",
    sourceUrl: "https://atelier-lumen.example/fr/privacy",
    observedAtUtc: "2026-11-03T09:00:00Z",
    sha256: "babd0c215ae2cdd74b9f6531b691de8e154da1ced525fa135d5403461244f6ac",
  },
  "atelier-privacy-en": {
    category: "privacy",
    sourceUrl: "https://atelier-lumen.example/en/privacy",
    observedAtUtc: "2026-11-03T09:00:00Z",
    sha256: "e36cf2ac3f670fe1194f29c86e80f422f6c22174c2e6286e5d576d5a05e1d0cb",
  },
  "atelier-help-fr": {
    category: "other",
    sourceUrl: "https://atelier-lumen.example/fr/help",
    observedAtUtc: "2026-12-16T09:04:00Z",
    sha256: "b1fc68ab29c3131c8400884e1866ed55186f3d871588cf6847e1bc02d6d1402f",
  },
  "atelier-help-en": {
    category: "other",
    sourceUrl: "https://atelier-lumen.example/en/help",
    observedAtUtc: "2026-12-16T09:04:00Z",
    sha256: "b81104312a25996d2e20a28c4efca184be65b3813d599070b257d8ffe76e44a1",
  },
  "atelier-addendum-fr": {
    category: "pricing",
    sourceUrl: "https://atelier-lumen.example/fr/billing-addendum",
    observedAtUtc: "2026-09-01T09:00:00Z",
    sha256: "078ea1346f8e11237a2bc9ae243a5824bc5c10c0b4851ad440f83d63af326f82",
  },
  "atelier-addendum-en": {
    category: "pricing",
    sourceUrl: "https://atelier-lumen.example/en/billing-addendum",
    observedAtUtc: "2026-09-01T09:00:00Z",
    sha256: "a193f0ab322636f1955157ecb57269778057560ff7de2b692113c3110fc2b652",
  },
  "atelier-cookies-fr": {
    category: "privacy",
    sourceUrl: "https://atelier-lumen.example/fr/cookies",
    observedAtUtc: "2026-09-01T09:00:00Z",
    sha256: "453d972602ab59c41a2335e5a797478792fef8975baabe8cca6ee4b9efb93fd9",
  },
  "atelier-cookies-en": {
    category: "privacy",
    sourceUrl: "https://atelier-lumen.example/en/cookies",
    observedAtUtc: "2026-09-01T09:00:00Z",
    sha256: "de3e59b22ad98cd2a275249a46db510b81193897d23d12f0ce2886642e236f3a",
  },
  "atelier-restricted-fr": {
    category: "tos",
    sourceUrl: "https://atelier-lumen.example/fr/internal-schedule",
    observedAtUtc: "2026-09-01T09:00:00Z",
    sha256: "08233a9a72ff39cd855890a6d7c90c33bc5be15c9012f3a3cfa46102d28a1bee",
  },
  "atelier-restricted-en": {
    category: "tos",
    sourceUrl: "https://atelier-lumen.example/en/internal-schedule",
    observedAtUtc: "2026-09-01T09:00:00Z",
    sha256: "f3f32c39c332b824df3b32f2448e4c01317c26fb13efe9f5fa9c3fc9405b8b09",
  },
  "atelier-promo-fr": {
    category: "pricing",
    sourceUrl: "https://atelier-lumen.example/fr/promo",
    observedAtUtc: "2026-05-01T09:00:00Z",
    sha256: "b9a9b6a6441d319c6cdb5817c4df68cf5808176bb20151ed4ee7c74d41912da3",
  },
  "atelier-promo-en": {
    category: "pricing",
    sourceUrl: "https://atelier-lumen.example/en/promo",
    observedAtUtc: "2026-05-01T09:00:00Z",
    sha256: "1488d3c300257e65ecd3cd0eefd0cc159902e4ec3e0b6b265e425e61a3c88514",
  },
  "atelier-status-fr": {
    category: "other",
    sourceUrl: "https://atelier-lumen.example/fr/status",
    observedAtUtc: "2026-12-17T09:00:00Z",
    sha256: "5d91fab835cefcadbe2aebb916c2443dfe0eecb23fc98a116d91992ac0fcb820",
  },
  "atelier-status-en": {
    category: "other",
    sourceUrl: "https://atelier-lumen.example/en/status",
    observedAtUtc: "2026-12-17T09:00:00Z",
    sha256: "fc595012e24a5d38d9d9b2a5c25740365204f7191157a2206ed477abfd9c5ec5",
  },
};

export const IMMUTABLE_FIXTURE_REGISTRY: readonly FrozenFixtureEntry[] =
  Object.freeze([...NORTHSTAR_FIXTURES, ...atelierFixtures()]);

function atelierFixtures(): readonly FrozenFixtureEntry[] {
  return (Object.keys(ATELIER_FIXTURE_META) as AtelierTextId[]).map(
    (versionId) => {
      const meta = ATELIER_FIXTURE_META[versionId];
      return Object.freeze({
        versionId,
        companyName: "Atelier Lumen",
        companySlug: "atelier-lumen",
        sourceUrl: meta.sourceUrl,
        category: meta.category,
        observedAtUtc: meta.observedAtUtc,
        isSimulated: true as const,
        content: ATELIER_TEXTS[versionId],
        sha256: meta.sha256,
      });
    },
  );
}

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
