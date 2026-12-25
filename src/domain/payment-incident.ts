import { legalIntent } from "./legal-topics";
// A missing balance alone does not establish fraud or a mistaken transfer.
export function paymentIncident(prompt: string) {
  const text = prompt.normalize("NFC").replace(/[’]/gu, "'");
  if (legalIntent(text) === "reversal") return;
  if (
    /(?:arnaque|fraude?|scam).{0,36}(?:compte|paiement|argent|wallet|payment|funds)|(?:argent|paiement|wallet|payment|funds).{0,36}(?:arnaque|fraude?|scam)/iu.test(
      text,
    )
  )
    return "dispute";
  if (
    /(?:d[ée]bit[ée]?|pr[ée]lev[ée]?|charged) (?:deux fois|en double|twice)|double (?:d[ée]bit|pr[ée]lèvement|charge)|(?:compte|wallet|account).{0,25}(?:vidé(?!\p{L})|drained)/iu.test(
      text,
    )
  )
    return "dispute";
  if (
    /non autoris|sans (?:mon|ma) (?:accord|autorisation|consentement)|unauthori[sz]ed|without my (?:consent|permission)|je ne reconnais pas|I (?:don't|do not) recogni[sz]e/iu.test(
      text,
    ) &&
    /d[ée]bit|transaction|money transfer|transfert d.argent|virement|bank transfer|paiement|op[ée]ration|retrait|payment|charge|withdrawal|prélèvement/iu.test(
      text,
    )
  )
    return "dispute";
  if (
    /mastercard|carte|\bcard\b/iu.test(text) &&
    /recharg|top[ -]?up|dépôt|deposit/iu.test(text) &&
    /d[ée]bit|prélev|charged|deducted/iu.test(text) &&
    /(?:sans|pas de|aucun|no|never|not) (?:été |been )?(?:refund|rembours|retour|crédit|credit)|reste vide/iu.test(
      text,
    )
  )
    return "undelivered";
  if (
    /d[ée]bit|prélev|charg(?:ed|e)|paid|payé/iu.test(text) &&
    /(?:non|pas|jamais|rien|not|never) (?:été |been |de )?(?:re[çc]u|livr|crédit|délivr|activ|receiv|deliver|credit)|(?:rien|nothing) (?:reçu|arrived)|n'ai (?:pas |rien )?reçu|n'est pas arrivé/iu.test(
      text,
    )
  )
    return "undelivered";
  if (
    /(?:argent|solde|fonds|money|balance|funds|wallet).{0,48}(?:disparu|vidé(?!\p{L})|volé|missing|vanished|disappeared|drained|stolen)|(?:disparition|vol|perte|manque|missing|stolen).{0,18}(?:argent|solde|fonds|money|funds)|(?:d[ée]bit|transaction|prélèvement|retrait|paiement|charge|withdrawal) (?:inconn|suspect|frauduleu|inexpliqu|unrecogni[sz]ed)|(?:unexpected|unrecogni[sz]ed|unknown) (?:debit|transaction|charge)/iu.test(
      text,
    )
  )
    return "dispute";
}

export const complaintClause =
  /réclamations?|contester (?:un|le) débit|litige|opposition au paiement|complaints?|dispute (?:a |the )?charge|transactions? can be disputed/iu;
export const incidentEvidence = {
  dispute:
    /fraud|arnaque|d[ée]bit inconnu|sans autorisation|non autoris|unauthori[sz]ed|unrecogni[sz]ed|without authori[sz]ation/iu,
  undelivered:
    /non (?:livr|reçu|exécut|crédit)|mal exécut|not (?:received|delivered|credited)|failed (?:transaction|payment)|défaillance|dysfonctionnement|malfunction/iu,
};
// Do not let a time limit from another procedure survive a generic
// complaint match, even if a model approves its own draft.
export function relevantComplaintProof(prompt: string, text: string) {
  const sim = /\bsim\b/iu;
  return text
    .split("\n")
    .filter(
      (line) =>
        (sim.test(prompt) || !sim.test(line)) &&
        !/wrong (?:number|account|recipient)|mauvais (?:numéro|destinataire)|erreur (?:de|sur le) (?:transfert|dépôt)|transaction error|mistaken transfer|annulation (?:de|du) transfert|reversal|transferred in error/iu.test(
          line,
        ),
    )
    .join("\n");
}
export const paymentGuidance =
  "Distinguish an unexplained balance loss, an unauthorized debit, a paid service not delivered, a lost SIM and a transfer sent to the wrong person. For a card top-up debited without credit, prioritise card-specific complaint clauses and ask to trace both entries. Never assume fraud. When only general complaint terms apply, explicitly label the procedure as general. Address the reported incident first, state which specific remedy or outcome remains unconfirmed, and mark the answer partial. Do not present a suggested precaution as a contractual obligation. Seek both official complaint channels and contractual conditions. Never borrow a reversal or SIM deadline for a different event. Separate filing deadlines from processing time and escalation. Never guarantee reimbursement or ask for a PIN, OTP or private account details.";
