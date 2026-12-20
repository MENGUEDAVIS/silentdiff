import { expect, it } from "vitest";
import { looksLikeQuestion, needsTopic } from "@/domain/reading-clarification";

it.each([
  "Help me",
  "Aidez-moi",
  "Explique-moi",
  "C’est sûr ?",
  "Is this safe?",
])("asks for a topic before looking up %s", (value) => {
  expect(looksLikeQuestion(value)).toBe(true);
  expect(needsTopic(value)).toBe(true);
});
it.each([
  "Delete my account",
  "Puis-je exporter mes données ?",
  "john@example.org",
  "How do I close my account",
])("keeps %s out of service-name searches", (value) => {
  expect(looksLikeQuestion(value)).toBe(true);
  expect(needsTopic(value)).toBe(false);
});
it.each([
  "WhatsApp",
  "https://faq.example.org/1234567890",
  "example.org/legal?hl=en",
  "Orange Money",
])("accepts %s as a service or document", (value) => {
  expect(looksLikeQuestion(value)).toBe(false);
});
