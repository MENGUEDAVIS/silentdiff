import { describe, expect, it } from "vitest";
import {
  FixtureIntegrityError,
  IMMUTABLE_FIXTURE_REGISTRY,
  loadVerifiedFixture,
} from "@/fixtures/registry";

describe("Immutable SHA-256 fixture registry", () => {
  it("loads verified fixtures identically regardless of registry order", () => {
    const forward = loadVerifiedFixture(
      "northstar-pricing-v1",
      IMMUTABLE_FIXTURE_REGISTRY,
    );
    const reversed = loadVerifiedFixture(
      "northstar-pricing-v1",
      [...IMMUTABLE_FIXTURE_REGISTRY].reverse(),
    );
    expect(forward).toEqual(reversed);
    expect(forward.isSimulated).toBe(true);
  });

  it("rejects unknown fixture version IDs", () => {
    expect(() => loadVerifiedFixture("nonexistent-v99")).toThrow(
      FixtureIntegrityError,
    );
  });

  it("rejects tampered fixture content with SHA-256 mismatch", () => {
    const base = IMMUTABLE_FIXTURE_REGISTRY[0];
    if (!base) throw new Error("Expected base fixture");
    const tampered = [{ ...base, content: base.content + "\nTampered line" }];
    expect(() => loadVerifiedFixture(base.versionId, tampered)).toThrow(
      FixtureIntegrityError,
    );
  });

  it("rejects fixtures with missing or malformed SHA-256 digests", () => {
    const base = IMMUTABLE_FIXTURE_REGISTRY[0];
    if (!base) throw new Error("Expected base fixture");
    const badDigest = [{ ...base, sha256: "not-a-sha256" }];
    expect(() => loadVerifiedFixture(base.versionId, badDigest)).toThrow(
      FixtureIntegrityError,
    );
  });
});
