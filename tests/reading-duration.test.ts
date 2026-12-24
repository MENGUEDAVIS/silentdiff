import { it, expect } from "vitest";
import {
  consistentDeadlines,
  consistentNumbers,
} from "@/domain/reading-claims";

it.each([
  ["entre 01 et 45 jours ouvrés", "1 à 45 jours ouvrés"],
  ["between 01 and 045 business days", "1–45 working days"],
  ["sous 01 jour", "sous 1 jour"],
  ["within 7 days", "within 07 days"],
  ["00 à 03 heures", "0 à 3 heures"],
])("allows equivalent padding for %s", (source, claim) => {
  expect(consistentNumbers(source, claim)).toBe(true);
  expect(consistentDeadlines(source, claim)).toBe(true);
});
it.each([
  ["Référence 001. 01 jour", "Référence 1. 01 jour"],
  ["Montant de 01 EUR", "Montant de 1 EUR"],
  ["Dossier 01/05/2026", "Dossier 1/05/2026"],
  ["01.50 days", "1.50 days"],
  ["14,01 jours", "14,1 jours"],
  ["01 jour", "1 mois"],
  ["01 jour", "1 jour ouvré"],
  ["01 jour avant le paiement", "1 jour après le paiement"],
  ["01 à 45 jours ouvrés", "1 à 46 jours ouvrés"],
  ["01 à 45 jours ouvrés et 2 heures", "2 à 45 jours ouvrés"],
  ["01 à 45 jours ouvrés", "45 à 1 jours ouvrés"],
  ["entre 01 et 45 jours ouvrés", "1 à 45 jours calendaires"],
])("rejects changed evidence from %s to %s", (source, claim) => {
  expect(
    consistentNumbers(source, claim) && consistentDeadlines(source, claim),
  ).toBe(false);
});
it.each([
  [
    "Référence 01 et 45 jours de traitement",
    "Référence 1 et 45 jours de traitement",
  ],
  [
    "Select plan 01 and 45 days of access",
    "Select plan 1 and 45 days of access",
  ],
  ["Entre 01 et 45 jours\u00a0ouvrés", "entre 1 et 45 jours calendaires"],
  ["Between 01 and 45 business\u202fdays", "1 to 45 calendar days"],
])(
  "does not reinterpret a reference or lose the unit in %s",
  (source, claim) => {
    expect(
      consistentNumbers(source, claim) && consistentDeadlines(source, claim),
    ).toBe(false);
  },
);
it("compares nonbreaking spaces without changing the original unit", () => {
  expect(
    consistentNumbers(
      "Entre 01 et 45 jours\u00a0ouvrés",
      "de 1 à 45 jours ouvrés",
    ),
  ).toBe(true);
});
