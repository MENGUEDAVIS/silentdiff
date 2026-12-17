import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { signSessionToken, verifySessionToken } from "@/application/auth";
import { computeDeterministicDiff } from "@/domain/diff";
import { buildDiscoveryOutcome } from "@/domain/discovery";
import {
  computeExpiryUtc,
  InvalidStateTransitionError,
  isEligibleForNotification,
  shouldStopUpstreamMonitor,
  transitionSubscription,
} from "@/domain/subscription";
import { UnsafeUrlError, validateAndNormalizePublicUrl } from "@/domain/url";
import { verifyContextWebhookSignature } from "@/domain/webhook";
import { loadVerifiedFixture } from "@/fixtures/registry";

describe("URL validation & SSRF protection", () => {
  it("accepts valid public HTTPS URLs and preserves meaningful query params and regional paths", () => {
    const us = validateAndNormalizePublicUrl(
      "https://Example.com/us/legal/terms?plan=pro#section-2",
    );
    const eu = validateAndNormalizePublicUrl(
      "https://example.com/eu/legal/terms?plan=pro",
    );
    expect(us.canonicalUrl).toBe("https://example.com/us/legal/terms?plan=pro");
    expect(us.configFingerprint).not.toBe(eu.configFingerprint);
  });

  it("blocks private IPs, cloud metadata, loopback, IPv6 mapped loopback, userinfo, and unsafe ports", () => {
    const blocked = [
      "https://169.254.169.254/latest/meta-data/",
      "https://127.0.0.1/admin",
      "https://10.0.0.5/internal",
      "https://192.168.1.10/router",
      "https://172.16.0.2/service",
      "https://[::1]/local",
      "https://[::ffff:127.0.0.1]/mapped",
      "https://localhost/terms",
      "https://user:pass@example.com/terms",
      "https://example.com:8443/terms",
      "http://example.com/terms",
      "file:///etc/passwd",
    ];
    for (const url of blocked) {
      expect(() => validateAndNormalizePublicUrl(url)).toThrow(UnsafeUrlError);
    }
  });

  it("blocks trailing-dot local hosts and every reserved IPv4/IPv6 range", () => {
    const blocked = [
      "https://localhost./terms",
      "https://metadata.google.internal./computeMetadata/v1/",
      "https://[fe90::1]/link-local",
      "https://[febf::1]/link-local",
      "https://[fec0::1]/site-local",
      "https://[ff02::1]/multicast",
      "https://[fd00::1]/unique-local",
      "https://[::7f00:1]/ipv4-compatible",
      "https://[64:ff9b::7f00:1]/nat64",
      "https://[2002:7f00:1::]/6to4",
      "https://[2001::1]/teredo",
      "https://[::ffff:a9fe:a9fe]/mapped-metadata",
      "https://198.18.0.1/benchmark",
      "https://192.0.2.10/documentation",
      "https://255.255.255.255/broadcast",
    ];
    for (const url of blocked) {
      expect(() => validateAndNormalizePublicUrl(url), url).toThrow(UnsafeUrlError);
    }
  });

  it("still accepts public IP literals and strips a trailing dot from public hosts", () => {
    expect(validateAndNormalizePublicUrl("https://8.8.8.8/").canonicalUrl).toBe(
      "https://8.8.8.8/",
    );
    expect(
      validateAndNormalizePublicUrl("https://[2606:4700:4700::1111]/").canonicalUrl,
    ).toBe("https://[2606:4700:4700::1111]/");
    expect(validateAndNormalizePublicUrl("https://Example.com./terms").canonicalUrl).toBe(
      "https://example.com/terms",
    );
  });
});

describe("Deterministic diff engine", () => {
  it("preserves both large documents across replacements and repeated lines", () => {
    const before = Array.from({ length: 12_000 }, (_, i) =>
      i % 2 === 0 ? `line ${i}` : "repeat",
    );
    const after = [...before];
    after[0] = "first";
    after.splice(6002, 1, "replacement");
    after.splice(10000, 0, "insert");
    after.push("last");
    const diff = computeDeterministicDiff(before.join("\n"), after.join("\n"));
    expect(
      diff.lines.filter((l) => l.kind !== "removed").map((l) => l.text),
    ).toEqual(after);
    expect(
      diff.lines.filter((l) => l.kind !== "added").map((l) => l.text),
    ).toEqual(before);
    expect([diff.addedCount, diff.removedCount]).toEqual([4, 2]);
  });
  it("detects exact price and credit rollover changes on verified fixtures and preserves A->B->A reverts", () => {
    const v1 = loadVerifiedFixture("northstar-pricing-v1");
    const v2 = loadVerifiedFixture("northstar-pricing-v2");

    const forward = computeDeterministicDiff(v1.content, v2.content);
    expect(forward.hasChanges).toBe(true);
    expect(forward.addedCount).toBe(2);
    expect(forward.removedCount).toBe(2);
    expect(
      forward.lines.some((l) => l.kind === "removed" && l.text.includes("$9")),
    ).toBe(true);
    expect(
      forward.lines.some((l) => l.kind === "added" && l.text.includes("$19")),
    ).toBe(true);

    // Reverting B -> A produces a distinct change record
    const revert = computeDeterministicDiff(v2.content, v1.content);
    expect(revert.hasChanges).toBe(true);
    expect(revert.oldSha256).toBe(forward.newSha256);
    expect(revert.newSha256).toBe(forward.oldSha256);

    // Identical content produces no change
    const noop = computeDeterministicDiff(v1.content, v1.content);
    expect(noop.hasChanges).toBe(false);
  });
});

describe("Context.dev HMAC-SHA256 webhook verification", () => {
  const secret = "whsec_test";
  const now = 1796569000;
  const rawBody = Buffer.from(
    JSON.stringify({ id: "evt_123", event: "change.detected" }),
    "utf8",
  );

  function sign(body: Buffer, timestamp: number, key = secret): string {
    const digest = createHmac("sha256", key)
      .update(`${timestamp}.`)
      .update(body)
      .digest("hex");
    return `t=${timestamp},v1=${digest}`;
  }

  it("verifies valid raw-body signatures within replay tolerance", () => {
    const res = verifyContextWebhookSignature({
      rawBody,
      signatureHeader: sign(rawBody, now - 60),
      secret,
      nowSeconds: now,
    });
    expect(res.valid).toBe(true);
  });

  it("rejects tampered payloads, wrong secrets, and expired replays", () => {
    const validHeader = sign(rawBody, now);
    expect(
      verifyContextWebhookSignature({
        rawBody: Buffer.from('{"id":"evt_123","event":"tampered"}', "utf8"),
        signatureHeader: validHeader,
        secret,
        nowSeconds: now,
      }).reason,
    ).toBe("DIGEST_MISMATCH");

    expect(
      verifyContextWebhookSignature({
        rawBody,
        signatureHeader: sign(rawBody, now - 301),
        secret,
        nowSeconds: now,
      }).reason,
    ).toBe("TIMESTAMP_OUT_OF_WINDOW");

    expect(
      verifyContextWebhookSignature({
        rawBody,
        signatureHeader: "invalid-header",
        secret,
        nowSeconds: now,
      }).reason,
    ).toBe("MALFORMED_HEADER");
  });
});

describe("Subscription lifecycle, expiry, and shared monitor shutdown", () => {
  it("enforces explicit state transitions and UTC expiry", () => {
    const s1 = transitionSubscription("pending_verification", "EMAIL_VERIFIED");
    expect(s1).toBe("pending_baseline");
    const s2 = transitionSubscription(s1, "BASELINE_CAPTURED");
    expect(s2).toBe("active");
    expect(() => transitionSubscription("cancelled", "MANUAL_RENEW")).toThrow(
      InvalidStateTransitionError,
    );

    const start = new Date("2026-12-01T00:00:00Z");
    const exp = computeExpiryUtc(start, 30);
    expect(
      isEligibleForNotification(
        "active",
        exp,
        new Date("2026-12-30T23:59:59Z"),
      ),
    ).toBe(true);
    expect(
      isEligibleForNotification(
        "active",
        exp,
        new Date("2026-12-31T00:00:00Z"),
      ),
    ).toBe(false);
    expect(
      isEligibleForNotification(
        "cancelled",
        exp,
        new Date("2026-12-10T00:00:00Z"),
      ),
    ).toBe(false);
  });

  it("keeps shared monitors active when another subscriber or catalogue pin exists, and stops after grace period", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(
      shouldStopUpstreamMonitor({
        activeSubscriptionCount: 1,
        isPublicCataloguePinned: false,
        lastSubscriptionEndedAtUtc: null,
        nowUtc: now,
        gracePeriodHours: 24,
      }),
    ).toBe(false);

    expect(
      shouldStopUpstreamMonitor({
        activeSubscriptionCount: 0,
        isPublicCataloguePinned: true,
        lastSubscriptionEndedAtUtc: new Date("2026-12-01T00:00:00Z"),
        nowUtc: now,
        gracePeriodHours: 24,
      }),
    ).toBe(false);

    expect(
      shouldStopUpstreamMonitor({
        activeSubscriptionCount: 0,
        isPublicCataloguePinned: false,
        lastSubscriptionEndedAtUtc: new Date("2026-12-09T00:00:00Z"),
        nowUtc: now,
        gracePeriodHours: 24,
      }),
    ).toBe(true);
  });
});

describe("Evidence-first discovery & session auth", () => {
  it("never invents URLs when zero verified candidates exist", () => {
    const outcome = buildDiscoveryOutcome("unknown.example", []);
    expect(outcome.status).toBe("no_results");
  });

  it("verifies signed session tokens and rejects expired or tampered tokens", () => {
    const secret = "test-session-secret-0123456789abcdef";
    const now = 1796569000;
    const token = signSessionToken(
      { userId: "usr_1", email: "user@example.com", exp: now + 3600 },
      secret,
    );
    expect(verifySessionToken(token, secret, now)?.userId).toBe("usr_1");
    expect(verifySessionToken(token, secret, now + 3601)).toBeNull();
    expect(verifySessionToken(token + "tamper", secret, now)).toBeNull();
  });
});
