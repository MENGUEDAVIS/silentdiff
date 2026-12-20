import { randomBytes, randomUUID } from "node:crypto";
import type { NextConfig } from "next";
import { unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage, {
  generateMetadata as loginMetadata,
} from "@/app/[locale]/login/page";
import { generateMetadata as workspaceMetadata } from "@/app/[locale]/app/page";
import { generateMetadata as forgotMetadata } from "@/app/[locale]/forgot-password/page";
import { generateMetadata as resetMetadata } from "@/app/[locale]/reset-password/page";
import { POST as startGoogle } from "@/app/api/auth/google/start/route";
import { WorkspaceClient } from "@/components/WorkspaceClient";
import { authDestination } from "@/application/auth-destination";
import { loadConfig } from "@/config";

vi.mock("next/navigation", () => ({
  usePathname: () => "/fr/app",
  useRouter: () => ({ refresh: vi.fn() }),
}));

const clientSecret = randomBytes(32).toString("base64url");
const origin = "https://silentdiff.example";

async function pagePolicy(path: string) {
  const { default: nextConfig } = await vi.importActual<{
    default: NextConfig;
  }>("../next.config.mjs");
  const response = await unstable_getResponseFromNextConfig({
    url: origin + path,
    nextConfig,
  });
  return response.headers.get("referrer-policy");
}

function renderProfile(options: {
  linked: boolean;
  verified: boolean;
  enabled: boolean;
  locale: "fr" | "en";
  demo?: boolean;
  reading?: boolean;
  watched?: boolean;
  alerts?: boolean;
}) {
  return renderToStaticMarkup(
    React.createElement(WorkspaceClient, {
      locale: options.locale,
      initialProfile: {
        id: randomUUID(),
        email: "reader@example.test",
        displayName: "Sam",
        alertLanguage: "fr",
        emailAlertsEnabled: options.alerts ?? true,
        createdAt: new Date().toISOString(),
        googleLinked: options.linked,
        hasPassword: !options.linked,
        emailVerifiedAt: options.verified ? new Date().toISOString() : null,
        googlePictureUrl: options.linked
          ? "https://lh3.googleusercontent.com/a/photo"
          : null,
      },
      initialSubscriptions: [],
      initialChanges: [],
      initialKillSwitch: false,
      defaultWindowDays: 30,
      renderedAt: new Date().toISOString(),
      readingEnabled: !!options.reading,
      initialTab: options.reading
        ? "before-you-agree"
        : options.watched
          ? "watched"
          : "profile",
      googleEnabled: options.enabled,
      demo: options.demo ?? false,
    }),
  );
}

async function renderLogin(
  locale: string,
  mode: string,
  error?: string,
  next?: string,
) {
  return renderToStaticMarkup(
    await LoginPage({
      params: Promise.resolve({ locale }),
      searchParams: Promise.resolve({ mode, error, next }),
    }),
  );
}

describe("Google sign-in entry points", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
    for (const [key, value] of Object.entries({
      APP_BASE_URL: origin,
      SESSION_SECRET: randomBytes(32).toString("base64url"),
      DATABASE_URL: "postgres://localhost/test",
      SILENTDIFF_DEMO_MODE: "false",
      CONTEXT_DEV_API_KEY: "disabled",
      ENABLE_GOOGLE_OAUTH: "true",
      GOOGLE_OAUTH_CLIENT_ID: "local.apps.googleusercontent.com",
      GOOGLE_OAUTH_CLIENT_SECRET: clientSecret,
      CONTEXT_OAUTH_CLIENT_ID: "context.example",
      CONTEXT_OAUTH_CLIENT_SECRET: "context-test",
    }))
      vi.stubEnv(key, value);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each(["fr", "en"])(
    "restores the form origin after navigating out of password recovery in %s",
    async (locale) => {
      const props = { params: Promise.resolve({ locale }) };
      expect(await pagePolicy(`/${locale}/login`)).toBe("strict-origin");
      for (const page of ["forgot-password", "reset-password"]) {
        expect(await pagePolicy(`/${locale}/${page}`)).toBe("no-referrer");
      }
      for (const recovery of [forgotMetadata, resetMetadata]) {
        expect((await recovery(props)).referrer).toBe("no-referrer");
      }
      for (const entry of [loginMetadata, workspaceMetadata]) {
        expect((await entry(props)).referrer).toBe("strict-origin");
      }
    },
  );

  it.each(["guide", "follow"])(
    "restores the %s tab without unrelated query parameters",
    (tab) => {
      expect(
        authDestination(`/fr/app?tab=${tab}&next=https://example.org`, "fr"),
      ).toBe(`/fr/app?tab=${tab}`);
    },
  );

  it("opens the reading tab after login and hides it when disabled", () => {
    const options = {
      linked: false,
      verified: true,
      enabled: false,
      locale: "fr" as const,
    };
    expect(authDestination("/fr/app?tab=before-you-agree", "fr")).toBe(
      "/fr/app?tab=before-you-agree",
    );
    const html = renderProfile({ ...options, reading: true });
    expect(html).toContain('role="search"');
    expect(html).toContain('id="bya-q"');
    expect(html).toContain('href="/fr/before-you-agree/whatsapp.com"');
    expect(renderProfile(options)).not.toContain("Avant de dire oui");
  });

  it("omits referrers on OAuth redirects and unsubscribe links", async () => {
    for (const path of [
      "/api/auth/google/start",
      "/api/auth/google/callback",
      "/api/unsubscribe",
    ]) {
      expect(await pagePolicy(path)).toBe("no-referrer");
    }
  });

  it.each(["null", undefined])(
    "rejects a Google form submission with an opaque or missing origin (%s)",
    async (originHeader) => {
      const response = await startGoogle(
        new Request(origin + "/api/auth/google/start", {
          method: "POST",
          headers: originHeader ? { origin: originHeader } : {},
          body: new URLSearchParams({ mode: "login", locale: "fr" }),
        }),
      );
      expect(response.status).toBe(403);
      expect(response.headers.has("set-cookie")).toBe(false);
    },
  );

  it.each(["fr", "en"] as const)(
    "shows real account controls and explicit alert consent in %s",
    (locale) => {
      const options = {
        locale,
        linked: true,
        verified: true,
        enabled: true,
        alerts: false,
      };
      const profile = renderProfile(options);
      const request =
        locale === "fr"
          ? "Envoyer le code de suppression"
          : "Send deletion code";
      const enable =
        locale === "fr"
          ? "Activer les alertes par e-mail"
          : "Enable email alerts";
      const testButton =
        locale === "fr" ? "Envoyer un e-mail de test" : "Send a test email";
      expect(profile).toContain(testButton);
      expect(renderProfile({ ...options, verified: false })).not.toContain(
        testButton,
      );
      expect(renderProfile({ ...options, demo: true })).not.toContain(
        testButton,
      );
      expect(profile).toContain(request);
      expect(profile).toContain(`/${locale}/privacy#retention`);
      expect(renderProfile({ ...options, demo: true })).not.toContain(request);
      expect(renderProfile({ ...options, watched: true })).toContain(enable);
      expect(
        renderProfile({ ...options, watched: true, verified: false }),
      ).not.toContain(enable);
      expect(
        renderProfile({ ...options, watched: true, alerts: true }),
      ).not.toContain(enable);
    },
  );

  it.each([
    ["fr", "login"],
    ["en", "login"],
    ["fr", "register"],
    ["en", "register"],
  ])(
    "renders a native form for %s %s without secrets",
    async (locale, mode) => {
      const html = await renderLogin(
        locale,
        mode,
        undefined,
        "/" + locale + "/app?tab=changes",
      );
      const form = html.match(
        /<form\b[^>]*\baction="\/api\/auth\/google\/start"[^>]*>/,
      )?.[0];
      expect(form).toContain('method="post"');
      expect(html).toContain(
        locale === "fr" ? "Continuer avec Google" : "Continue with Google",
      );
      expect(html).toContain('name="mode" value="' + mode + '"');
      expect(html).toContain(
        'name="next" value="/' + locale + '/app?tab=changes"',
      );
      expect(html).toContain("/api/auth/request-link");
      expect(html).toContain("/api/auth/context/start");
      expect(html).toContain(`href="/${locale}/privacy#google"`);
      expect(html).toContain(`href="/${locale}/cookies"`);
      const terms = html.indexOf(`href="/${locale}/terms"`);
      expect(terms).toBeGreaterThan(-1);
      expect(terms).toBeLessThan(html.indexOf("/api/auth/google/start"));
      expect(html).not.toContain(clientSecret);
      expect(html).not.toContain("context-test");
    },
  );

  it.each([
    ["ENABLE_GOOGLE_OAUTH", "false"],
    ["GOOGLE_OAUTH_CLIENT_SECRET", "  "],
    ["GOOGLE_OAUTH_CLIENT_ID", ""],
    ["SILENTDIFF_DEMO_MODE", "true"],
    ["APP_BASE_URL", "http://remote.example"],
    ["SESSION_SECRET", "replace-with-at-least-32-character-random-secret"],
  ])(
    "hides and disables the route for incomplete or unsafe %s",
    async (key, value) => {
      vi.stubEnv(key, value);
      expect(await renderLogin("fr", "login")).not.toContain(
        "/api/auth/google/start",
      );
      const response = await startGoogle(
        new Request(origin + "/api/auth/google/start", {
          method: "POST",
          headers: { origin: loadConfig().appBaseUrl },
          body: new URLSearchParams({ mode: "login", locale: "fr" }),
        }),
      );
      expect(response.headers.get("location")).toContain(
        "/fr/login?error=google_unavailable",
      );
    },
  );

  it("rejects invalid flags and a public placeholder as a production secret", () => {
    expect(() => loadConfig({ ENABLE_GOOGLE_OAUTH: "yes" })).toThrow(
      /ENABLE_GOOGLE_OAUTH/,
    );
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        SESSION_SECRET: "replace-with-at-least-32-character-random-secret",
      }),
    ).toThrow(/SESSION_SECRET/);
  });

  it.each(["fr", "en"] as const)(
    "only lets verified users link and offers a password setup for Google-only users in %s",
    (locale) => {
      const verified = { enabled: true, verified: true, linked: false, locale };
      const profileHtml = renderProfile(verified);
      expect(profileHtml).toContain('name="mode" value="link"');
      expect(profileHtml).toContain(`href="/${locale}/privacy#google"`);
      for (const profile of [
        { ...verified, enabled: false },
        { ...verified, verified: false },
        { ...verified, linked: true },
      ])
        expect(renderProfile(profile)).not.toContain("/api/auth/google/start");
      const linked = renderProfile({ ...verified, linked: true });
      expect(linked).toContain("https://lh3.googleusercontent.com/a/photo");
      expect(linked).toContain('href="/' + locale + '/forgot-password"');
      expect(linked).not.toContain('type="password"');
    },
  );

  it("shows cancellation in the requested language and preserves the return allowlist", async () => {
    expect(await renderLogin("en", "register", "google_cancelled")).toContain(
      "Google sign-in cancelled",
    );
    expect(await renderLogin("fr", "login", "google_cancelled")).toContain(
      "Connexion Google annulée",
    );
    expect(await renderLogin("fr", "login", "google_link_required")).toContain(
      "associez Google",
    );
    for (const next of [
      "https://example.test",
      "//example.test",
      "/\t/[",
      "/\n/evil.test/fr/app",
      "/fr/admin",
      "/fr/app/changes/wrong",
      "/\\evil.test",
      "/en/app",
    ])
      expect(authDestination(next, "fr")).toBeNull();
    expect(authDestination("/fr/app?tab=profile&next=//evil.test", "fr")).toBe(
      "/fr/app?tab=profile",
    );
  });
});
