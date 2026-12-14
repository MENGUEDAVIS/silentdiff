import { describe, expect, it } from "vitest";
import { lightsailDatabaseIssue } from "../scripts/lightsail-database";
import {
  ConfigError,
  literalFlag,
  loadConfig,
  loadPublicConfig,
  releaseRevision,
} from "@/config";

describe("literalFlag & loadConfig", () => {
  it("parses exact true/false/undefined and rejects ambiguous strings", () => {
    expect(literalFlag("TEST_FLAG", "true", false)).toBe(true);
    expect(literalFlag("TEST_FLAG", "false", true)).toBe(false);
    expect(literalFlag("TEST_FLAG", undefined, false)).toBe(false);
    expect(literalFlag("TEST_FLAG", undefined, true)).toBe(true);

    for (const invalid of [
      "",
      "1",
      "0",
      "yes",
      "TRUE",
      "False",
      "true ",
      "false ",
    ]) {
      expect(() => literalFlag("TEST_FLAG", invalid, false)).toThrow(
        ConfigError,
      );
    }
  });

  it("uses the same public origin for generated links and search metadata", () => {
    const env = { APP_BASE_URL: "https://Example.org:443/" };
    expect(loadConfig(env).appBaseUrl).toEqual("https://example.org");
    expect(loadPublicConfig(env).appBaseUrl).toEqual(
      loadConfig(env).appBaseUrl,
    );
    for (const raw of [
      "https://demo@example.org",
      "ftp://example.org/",
      "https://example.org?key=example",
      "https://example.org/app",
    ]) {
      expect(() => loadPublicConfig({ APP_BASE_URL: raw })).toThrow(
        ConfigError,
      );
    }
  });
  it("omits malformed revision markers from public responses", () => {
    expect(
      releaseRevision({ SILENTDIFF_RELEASE: "private-value" }),
    ).toBeUndefined();
    expect(releaseRevision({ SILENTDIFF_RELEASE: "a".repeat(40) })).toEqual(
      "a".repeat(40),
    );
  });
  it("loads deterministic demo configuration with zero external secrets", () => {
    const cfg = loadConfig({
      NODE_ENV: "test",
      SILENTDIFF_DEMO_MODE: "true",
      ENABLE_AI_EXPLAINER: "false",
    });
    expect(cfg.demoMode).toBe(true);
    expect(cfg.flags.enableAiExplainer).toBe(false);
    expect(Object.isFrozen(cfg)).toBe(true);
    expect(Object.isFrozen(cfg.flags)).toBe(true);
  });

  it("requires CONTEXT_DEV_API_KEY when demo mode is disabled", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "development",
        SILENTDIFF_DEMO_MODE: "false",
      }),
    ).toThrow(ConfigError);
  });

  it("requires DATABASE_URL when production mode disables the in-memory demo store", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        SILENTDIFF_DEMO_MODE: "false",
        CONTEXT_DEV_API_KEY: "ctx_test_key",
        SESSION_SECRET: "production-session-secret-123",
      }),
    ).toThrow("DATABASE_URL is required");
  });

  it("rejects the unimplemented SMTP email provider during configuration validation", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "test",
        EMAIL_PROVIDER: "smtp",
      }),
    ).toThrow(ConfigError);
  });

  it("rejects default dev session secret in production", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        SILENTDIFF_DEMO_MODE: "true",
      }),
    ).toThrow(ConfigError);
  });
});

describe("Lightsail PostgreSQL configuration", () => {
  it("blocks local endpoints before provisioning a container", () => {
    for (const host of [
      "localhost",
      "LoCaLhOsT.",
      "db.localhost",
      "127.0.0.1",
      "127.1",
      "0.0.0.0",
      "[::1]",
      "[::ffff:127.0.0.1]",
      "postgres",
      "db",
      "host.docker.internal",
    ]) {
      const issue = lightsailDatabaseIssue(`postgres://${host}:5432/app`);
      expect(issue).toContain("local host");
    }
  });

  it("validates the effective host and keeps credentials out of errors", () => {
    const changed =
      "postgres://db.example.org/app?host=db.example.org&host=localhost";
    expect(lightsailDatabaseIssue(changed)).toContain("local host");
    for (const input of [
      null,
      {},
      "",
      "sample-only",
      "https://db.example.org/app",
      "postgres://database_endpoint/app",
      "postgres://test:%FF@db.example.org/app",
      "postgres://db.example.org/%FF",
      "postgres://db.example.org/app?port=abc",
      "postgres://db.example.org:0/app",
      "postgres://db.example.org/app?port=65536",
      "postgres://example:sample-only@%zz/app",
      "postgres:///app?host=%2Ftmp",
      "postgres://example:sample-only@localhost/app",
    ]) {
      const issue = lightsailDatabaseIssue(input);
      expect(issue).toContain("DATABASE_URL");
      expect(issue).not.toContain("sample-only");
    }
  });

  it("allows private database addresses, encoded credentials and TLS", () => {
    for (const input of [
      "postgres://db.example.org:5432/app?sslmode=require",
      "postgresql://example:sample%40only@database.internal/app",
      "postgres://10.0.2.10/app",
      "postgres://[fdab::10]/app",
      "postgres:///app?host=database.example.org",
    ]) {
      expect(lightsailDatabaseIssue(input)).toBeUndefined();
    }
  });
});
