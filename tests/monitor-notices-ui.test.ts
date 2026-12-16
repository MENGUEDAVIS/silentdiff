import { createElement } from "react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CheckSchedule } from "@/components/CheckSchedule";
import { RadarDiscovery } from "@/components/RadarDiscovery";
import { nextCheckTime } from "@/domain/check-schedule";
import { isSourceDueForCheck } from "@/worker/run-monitors";
import { displayDate } from "@/i18n/workspace";
import type { LiveSubscription } from "@/application/runtime-state";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const start = "2026-12-10T10:00:00.000Z";
const again = "2026-12-11T10:05:00.000Z";
const watch: LiveSubscription = {
  id: "one",
  ownerUserId: "reader",
  sharedSourceId: "terms",
  companyName: "Company",
  domain: "example.com",
  documentTitle: "Terms",
  sourceUrl: "https://example.com/terms",
  logoUrl: "/logo.png",
  invertInDark: false,
  category: "tos",
  status: "active",
  monitoringStatus: "active",
  expiresAt: "2026-12-22T10:00:00.000Z",
  lastCheckedAt: start,
  lastFailedAt: "2026-12-11T10:00:00.000Z",
  nextCheckAt: again,
};

describe("watch preferences and schedule", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(["fr", "en"] as const)(
    "requires a separate opt-in and explains its scope in %s",
    (locale) => {
      const render = (role?: "user", enabled = false, demo = false) =>
        renderToStaticMarkup(
          createElement(RadarDiscovery, {
            locale,
            role,
            emailAlertsEnabled: enabled,
            demo,
            initialDomain: watch.domain,
            initialCategories: ["tos"],
            initialResults: [
              {
                id: "terms",
                category: "tos",
                officialUrl: watch.sourceUrl,
                description: "",
                region: "Global",
                locale,
                alreadyMonitored: false,
                verifiedBy: "curated_catalogue",
                title: "Terms",
              },
            ],
            initialSelection: ["terms"],
            verificationPending: false,
          }),
        );
      const label =
        locale === "fr" ? "tous mes suivis actifs" : "all my active watches";
      const on =
        locale === "fr" ? "Alertes par e-mail activées" : "Email alerts are on";
      const page = render("user");
      expect(page).toContain(label);
      expect(
        page.split('class="watch-preferences"')[1]?.split("</label>")[0],
      ).toMatch(/type="checkbox"/);
      expect(
        page.split('class="watch-preferences"')[1]?.split("</label>")[0],
      ).not.toContain("checked");
      expect(render("user", true)).toContain(on);
      expect(render("user", true)).not.toContain(label);
      expect(render()).not.toContain(label);
      expect(render("user", false, true)).not.toContain(label);
    },
  );

  it.each(["fr", "en"] as const)(
    "distinguishes the last success, failure and retry in %s",
    (locale) => {
      const render = (
        overrides: Partial<LiveSubscription> = {},
        disabled = false,
      ) =>
        renderToStaticMarkup(
          createElement(CheckSchedule, {
            watch: { ...watch, ...overrides },
            renderedAt: "2026-12-11T10:01:00.000Z",
            locale,
            disabled,
          }),
        );
      const page = render();
      for (const stamp of [start, watch.lastFailedAt, again])
        expect(page).toContain(displayDate(stamp ?? null, locale));
      expect(page).toContain(
        locale === "fr" ? "Lecture impossible" : "Check failed",
      );
      for (const other of [
        render({ status: "paused" }),
        render({ monitoringStatus: "paused" }),
        render({ expiresAt: start }),
        render({}, true),
      ])
        expect(other).not.toContain(displayDate(again, locale));
      expect(render({ lastFailedAt: null, nextCheckAt: null })).toContain(
        locale === "fr" ? "expire avant" : "expires before",
      );
      expect(render({ lastFailedAt: null, nextCheckAt: start })).toContain(
        locale === "fr" ? "en retard" : "overdue",
      );
    },
  );

  it.each(["daily", "weekly"] as const)(
    "uses the same %s deadline in both the worker and the dashboard",
    (checkFrequency) => {
      const source = {
        sourceId: "terms",
        companyName: "site",
        sourceUrl: watch.sourceUrl,
        documentTitle: "terms",
        status: "active" as const,
        lastCheckedAtIso: start,
        checkFrequency,
      };
      const due = nextCheckTime(source);
      if (due === null) throw new Error("No due time");
      expect(due - Date.parse(start)).toBe(
        (checkFrequency === "weekly" ? 7 : 1) * 86400000,
      );
      expect(isSourceDueForCheck(source, new Date(due - 1))).toBe(false);
      expect(isSourceDueForCheck(source, new Date(due))).toBe(true);
      expect(nextCheckTime({ ...source, recheckAt: again })).toBe(
        Date.parse(again),
      );
      expect(
        isSourceDueForCheck({ ...source, status: "paused" }, new Date(due)),
      ).toBe(false);
    },
  );
});
