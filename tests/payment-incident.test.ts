import { it, expect } from "vitest";
import { questionTopic } from "@/domain/reading-questions";
import { researchTopic, researchLink } from "@/domain/reading-research";

it.each([
  [
    "Recharge Mastercard, mon compte OM a été débité mais pas de refund",
    "undelivered",
  ],
  ["Card top-up debited and no refund", "undelivered"],
  [
    "Mon argent a disparu sur mon compte, comment demander un remboursement ?",
    "dispute",
  ],
  ["Mon compte a été vidé, qui contacter ?", "dispute"],
  ["Disparition d’argent, que faire ?", "dispute"],
  ["I don't recognize this charge", "dispute"],
  ["Unauthorized debit, how do I get a refund?", "dispute"],
  ["Mon compte a été débité mais je n’ai pas reçu mon forfait", "undelivered"],
  ["J’ai payé mais je n’ai rien reçu", "undelivered"],
  ["Charged for airtime but never received it", "undelivered"],
  ["J’ai envoyé de l’argent au mauvais numéro", "reversal"],
  ["How can I request a refund?", "refund"],
  ["Mon compte a été débité deux fois", "dispute"],
  ["Mon compte vidéo est bloqué", "unrelated"],
  ["Mon compte a disparu", "unrelated"],
  ["Transfert de mes données sans mon accord", "unrelated"],
  ["Mon argent a disparu après un transfert au mauvais numéro", "reversal"],
  ["Mes données ont disparu", "unrelated"],
])("routes %s", (prompt, expected) => {
  const actual = researchTopic(questionTopic(prompt), prompt);
  if (expected === "unrelated") expect(actual).not.toBe("dispute");
  else expect(actual).toBe(expected);
});
it("keeps dated PDF discovery limited to public policy documents on the seed host and Context", () => {
  const root = new URL("https://example.org");
  const pdf = root.href + "policies/terms-2026.pdf";
  expect(researchLink(root, pdf)).toBeUndefined();
  expect(researchLink(root, pdf, true, {})).toBe(pdf);
  for (const path of [
    "https://other.example/terms.pdf",
    "https://help.example.org/terms.pdf",
    root.href + "users/terms.pdf",
    pdf + "?token=x",
    root.href + "files/record.pdf",
    root.href + "2025/terms.html",
  ])
    expect(researchLink(root, path, true, {})).toBeUndefined();
});
it.each([
  "Il manque de l’argent sur mon solde",
  "Je suis victime d’une arnaque sur mon compte",
  "My card was charged twice",
])("treats %s as a complaint", (prompt) =>
  expect(researchTopic(questionTopic(prompt), prompt)).toBe("dispute"),
);
