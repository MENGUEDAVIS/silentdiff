import { z } from "zod";

import { categories, states } from "@/i18n/suggestions";
// Both dictionaries are closed object literals with string keys.
export const categorySchema = z.enum(
  Object.keys(categories) as (keyof typeof categories)[],
);
const stateSchema = z.enum(Object.keys(states) as (keyof typeof states)[]);
export const reviewSchema = z.strictObject({
  id: z.uuid(),
  state: stateSchema,
  source: z.string().max(32).optional(),
});
export type Review = z.infer<typeof reviewSchema>;
export const inboxSchema = z.object({
  rows: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      country: z.string(),
      kind: z.enum(["company", "correction"]),
      category: z.union([z.literal(""), categorySchema]),
      website: z.string(),
      reason: z.string(),
      state: stateSchema,
      source: z.string().nullable(),
      created: z.string(),
    }),
  ),
  sources: z.array(z.string()),
  more: z.boolean(),
});
export type Inbox = z.infer<typeof inboxSchema>;
