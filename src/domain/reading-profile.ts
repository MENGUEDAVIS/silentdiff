import { z } from "zod";
import { countries } from "./reading-scope";

export const activities = [
  "consumer",
  "entrepreneur",
  "creator",
  "developer",
  "parent",
  "business",
] as const;
export const concerns = [
  "data-collected",
  "ai-training",
  "price",
  "renewal",
  "refund",
  "content-rights",
  "close-account",
] as const;
export const readingProfileSchema = z.strictObject({
  country: z.string().refine((code) => !code || countries.includes(code)),
  activity: z.union([z.literal(""), z.enum(activities)]),
  concerns: z
    .array(z.enum(concerns))
    .max(concerns.length)
    .transform((items) => Array.from(new Set(items))),
  services: z
    .array(
      z
        .string()
        .trim()
        .toLowerCase()
        .max(253)
        .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u),
    )
    .max(20),
});
export type ReadingProfile = z.infer<typeof readingProfileSchema>;
export const emptyProfile: ReadingProfile = {
  country: "",
  activity: "",
  concerns: [],
  services: [],
};
export function hasProfile(p: ReadingProfile) {
  return Boolean(
    p.country || p.activity || p.concerns.length || p.services.length,
  );
}
export function contextKey(p: ReadingProfile) {
  return p.country + "|" + p.activity;
}
