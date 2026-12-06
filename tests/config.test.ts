import { describe, expect, it } from "vitest";
import { ConfigError, literalFlag, loadConfig } from "@/config";

describe("literalFlag & loadConfig", () => {
  it("parses exact true/false/undefined and rejects ambiguous strings", () => {
    expect(literalFlag("TEST_FLAG", "true", false)).toBe(true);
    expect(literalFlag("TEST_FLAG", "false", true)).toBe(false);
    expect(literalFlag("TEST_FLAG", undefined, false)).toBe(false);
    expect(literalFlag("TEST_FLAG", undefined, true)).toBe(true);

    for (const invalid of ["1", "0", "yes", "TRUE", "False", "true ", "false "]) {
      expect(() => literalFlag("TEST_FLAG", invalid, false)).toThrow(ConfigError);
    }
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

  it("rejects default dev session secret in production", () => {
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        SILENTDIFF_DEMO_MODE: "true",
      }),
    ).toThrow(ConfigError);
  });
});
