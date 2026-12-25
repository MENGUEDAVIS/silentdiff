import { z } from "zod";
import { researchTopics, type ResearchTopic } from "@/domain/reading-research";

// Only these server-authored instructions can reach the writer on revision.
export const evidenceNeeds = {
  procedure:
    "Identify how to start the requested action, who receives it and which preliminary steps are mandatory.",
  filing_deadline:
    "Find the deadline to file the request and the event that starts it. Do not substitute a processing time.",
  processing_time:
    "Find when the provider completes the action, and whether this is an estimate or a guarantee.",
  eligibility:
    "Identify who qualifies and under what conditions. A necessary condition alone is not sufficient.",
  exception:
    "Check exclusions, exceptions and the circumstances in which the stated rule changes.",
  remedy:
    "Identify the outcome actually offered and any approval conditions. Filing a claim alone does not guarantee relief.",
  product:
    "Find the provision for the requested product, plan and account type.",
  territory:
    "Find explicit applicability to the requested market. Do not infer it from language.",
  recipient:
    "Identify who receives the data and distinguish recipients from purposes.",
  purpose: "Identify the specific authorized use and any limits on that use.",
  retention: "Identify what is kept, for how long and from which event.",
  other:
    "Identify the precise part of the question the evidence leaves unresolved.",
};
function isNeed(value: unknown): value is keyof typeof evidenceNeeds {
  return typeof value === "string" && Object.hasOwn(evidenceNeeds, value);
}
export const reviewEnums = {
  missing: ["none", ...Object.keys(evidenceNeeds)],
  evidenceTopic: ["none", ...Object.keys(researchTopics)],
};
export const targetFields = {
  missing: z.union([
    z.literal("none"),
    z.custom<keyof typeof evidenceNeeds>(isNeed),
  ]),
  evidenceTopic: z.union([
    z.literal("none"),
    z.custom<ResearchTopic>(
      (v) => typeof v === "string" && Object.hasOwn(researchTopics, v),
    ),
  ]),
};
export type ReviewTarget = {
  missing: keyof typeof evidenceNeeds;
  topic?: ResearchTopic;
};
