import {
  emptyProfile,
  hasProfile,
  readingProfileSchema,
  type ReadingProfile,
} from "@/domain/reading-profile";
import { z } from "zod";
import { requestedScope } from "@/domain/reading-scope";
import { publicDomain, UnsafeUrlError } from "@/domain/url";
import { profileLabels } from "@/i18n/reading-profile";
import type { Locale } from "@/i18n/messages";
import type { AppConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";

declare global {
  var __silentdiffDemoPreferences: Map<string, ReadingProfile> | undefined;
}
export function readingProfiles(config: AppConfig, browser?: string) {
  const key = (id: string) => JSON.stringify([id, browser]);
  if (!config.demoMode) return getRuntimePostgresRepository().readingProfiles;
  const profiles = (globalThis.__silentdiffDemoPreferences ??= new Map<
    string,
    ReadingProfile
  >());
  return {
    async get(id: string) {
      return browser ? (profiles.get(key(id)) ?? emptyProfile) : emptyProfile;
    },
    async set(id: string, p: ReadingProfile) {
      if (!browser || !z.uuid().safeParse(browser).success)
        throw new Error("Missing demo browser");
      profiles.delete(key(id));
      if (hasProfile(p)) profiles.set(key(id), p);
      const oldest = profiles.keys().next().value;
      if (profiles.size > 128 && oldest) profiles.delete(oldest);
    },
  };
}
export function parseProfile(value: unknown) {
  const p = readingProfileSchema.safeParse(value);
  if (!p.success) return;
  try {
    return {
      ...p.data,
      services: Array.from(
        new Set(p.data.services.map((s) => publicDomain(s))),
      ),
    };
  } catch (error) {
    if (error instanceof UnsafeUrlError) return;
    throw error;
  }
}

export function personalize(prompt: string, p: ReadingProfile, locale: Locale) {
  const { country, activity } = profileLabels(p, locale);
  const scope = requestedScope(prompt);
  const extra = [];
  if (
    country &&
    !scope.areas.length &&
    !/\b(?:pays|countries|country|worldwide|partout|monde entier)\b/iu.test(
      prompt,
    )
  )
    extra.push(
      (locale === "fr" ? "Pays d’utilisation" : "Country of use") +
        " · " +
        country,
    );
  if (
    activity &&
    !scope.profiles.some((s) => s === "consumer" || s === "business") &&
    !/\b(?:entrepreneurs?|parents?|developers?|développeurs?|créateurs?|creators?|usage (?:personnel|privé)|(?:personal|individual|private|professional) (?:use|account|plan)|business|commercial|professionnel|particulier)\b/iu.test(
      prompt,
    )
  )
    extra.push((locale === "fr" ? "Activité" : "Activity") + " · " + activity);
  return [prompt, ...extra].join(" · ");
}
