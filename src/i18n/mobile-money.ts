import type { Locale } from "./messages";
import { mobileMoneySources as sources } from "@/data/mobile-money";
export const compareLabel = {
  fr: "Comparer Orange Money et MTN MoMo au Cameroun",
  en: "Compare Orange Money and MTN MoMo in Cameroon",
};
export function moneyGuide(locale: Locale) {
  const fr = locale === "fr";
  function clause(
    source: keyof typeof sources,
    label: string,
    french: string,
    english: string,
  ) {
    return { href: sources[source], label, text: fr ? french : english };
  }
  return {
    title: fr
      ? "Que faire si mon solde a baissé ?"
      : "What if my balance has dropped?",
    back: fr ? "Avant de dire oui" : "Before You Agree",
    date: fr
      ? "Cameroun · Sources consultées le 24 décembre 2026"
      : "Cameroon · Sources checked 24 December 2026",
    intro: fr
      ? "Si vous ne reconnaissez pas un débit, contactez votre opérateur sans attendre. Demandez la sécurisation du compte et un numéro de réclamation. Ne communiquez jamais votre code secret ni un code reçu par SMS."
      : "If you don’t recognise a debit, contact your provider immediately. Ask them to secure your account and give you a complaint reference. Never disclose your PIN or a code received by text.",
    note: fr
      ? "Gardez les SMS et l’historique. Une contestation ne garantit pas le remboursement. Les liens ouvrent les documents consultés."
      : "Keep your texts and transaction history. A complaint does not guarantee a refund. Links open the sources.",
    template: fr ? "Exemple de réclamation à adapter" : "Complaint template",
    message: fr
      ? "Je conteste le débit de [montant] FCFA du [date et heure], référence [référence]. [Je n’ai pas autorisé cette opération / J’ai payé pour … et je n’ai pas reçu le service.] Merci de vérifier l’opération, de me transmettre le numéro du dossier et de m’indiquer par écrit le résultat et les modalités de régularisation."
      : "I dispute the debit of [amount] FCFA on [date and time], reference [reference]. [I did not authorise this transaction / I paid for … and never received it.] Please investigate, send me a case reference and confirm the outcome and any correction in writing.",
    cardHelp: clause(
      "card",
      "OM Mastercard · Art. 9",
      "Votre solde Orange Money a baissé après une recharge et la carte reste vide ? Vérifiez les deux historiques. Signalez le débit au 8900, dans Max it ou par courrier au siège Orange Money, 4021 Akwa-Douala. Indiquez la référence, la date et le montant. Demandez le traçage de la recharge et, si elle a échoué, la restitution des fonds. Cet article ne fixe aucun délai de remboursement.",
      "Wallet debited but your card balance has not increased? Check both histories. Contact 8900, use Max it or write to Orange Money headquarters, 4021 Akwa-Douala. Include the reference, date and amount. Ask for a trace and return of funds if the top-up failed. This article sets no refund deadline.",
    ),
    extras: [
      clause(
        "payments",
        "CEMAC · Art. 44",
        "Le prestataire doit assurer la traçabilité des réclamations et s’engager sur un délai de traitement. Demandez le numéro du dossier et la date prévue de réponse. Copie publiée par le CNEF du Congo.",
        "Payment providers must track complaints and commit to a processing time. Ask for a case number and expected response date. Copy published by Congo’s CNEF.",
      ),
      clause(
        "advance",
        "MoMo Helep",
        "Si vous avez utilisé une avance pour compléter un paiement, la FAQ indique un remboursement par débit automatique. Faites vérifier l’avance concernée avant de conclure.",
        "If an advance helped cover a payment, the FAQ describes automatic repayment. Ask for the advance to be identified before drawing conclusions.",
      ),
      clause(
        "termsFr",
        "Orange Money · Art. 7.2.1 / 13",
        "Le contrat pose le principe de l’irrévocabilité des ordres et prévoit aussi une procédure pour les erreurs. Demandez une confirmation écrite du traitement de votre cas.",
        "The contract describes transfer orders as irrevocable and also sets out an error procedure. Ask for written confirmation of how your case will be handled.",
      ),
      clause(
        "fraud",
        "OM Anti-arnaques",
        "Pour signaler une tentative, composez #150*60# ou ouvrez OM Anti-arnaques dans Max it. Demandez séparément une réclamation pour le débit.",
        "Report an attempted scam via #150*60# or OM Anti-arnaques in Max it. File a separate complaint for the debit.",
      ),
      clause(
        "declare",
        "MTN",
        "MTN dispose aussi d’un portail de signalement des fraudes. Gardez la référence du signalement.",
        "MTN also offers a fraud reporting portal. Keep your report reference.",
      ),
      clause(
        "mediation",
        "CNEF",
        "Orange Money prévoit également la médiation du CNEF si le litige contractuel n’est pas résolu à l’amiable un mois après notification (art. 21.2).",
        "Orange Money also provides for CNEF mediation if no settlement is reached one month after notice of the contractual dispute (art. 21.2).",
      ),
    ],
    cases: [
      {
        title: fr
          ? "Je ne reconnais pas le débit"
          : "I don’t recognise the debit",
        orange: clause(
          "om",
          "Art. 12.1",
          "Appelez le 8900. Vous pouvez aussi réclamer par voie électronique ou déposer le formulaire de réclamation en agence ou au siège en précisant le motif.",
          "Call 8900. You can also file electronically or submit the complaint form at a branch or head office stating the reason.",
        ),
        mtn: clause(
          "report",
          fr ? "Sécurité MoMo" : "MoMo safety",
          "Appelez le 8787 pour signaler une fraude présumée. Demandez aussi l’ouverture d’une contestation du débit.",
          "Call 8787 to report suspected fraud. Ask to open a dispute about the debit as well.",
        ),
      },
      {
        title: fr
          ? "Ma SIM a été volée ou utilisée à mon insu"
          : "My SIM was stolen or used without permission",
        orange: clause(
          "om",
          "Art. 6.5",
          "Appelez le 8900 puis confirmez par courrier remis contre récépissé dans les 24 heures ouvrées suivant l’appel. Selon cette clause, les opérations restent à votre charge jusqu’à réception du signalement.",
          "Call 8900 and confirm by letter delivered against receipt within 24 business hours of the call. This clause assigns responsibility to you until notice is received.",
        ),
        mtn: clause(
          "momo",
          "Art. 8",
          "Demandez sans attendre la suspension du compte au service client. Si l’authentification téléphonique échoue, rendez-vous en agence. Le délai de confirmation d’Orange ne peut pas être présumé ici.",
          "Ask customer service to suspend the account immediately. If phone authentication fails, visit a branch. Do not assume Orange’s confirmation deadline applies.",
        ),
      },
      {
        title: fr
          ? "J’ai payé, mais je n’ai reçu ni crédit ni forfait"
          : "I paid but received no airtime or data",
        orange: clause(
          "contact",
          fr ? "Assistance Orange Money" : "Orange Money support",
          "Appelez le 8900 ou écrivez à supportclients.orangemoney@orange.com. Indiquez le forfait attendu et demandez la vérification du débit et de la livraison avant de repayer.",
          "Call 8900 or email supportclients.orangemoney@orange.com. Name the bundle and ask for the debit and delivery to be checked before paying again.",
        ),
        mtn: clause(
          "momo",
          "Art. 8",
          "Déposez une réclamation au service client ou en agence. Précisez le produit et demandez une vérification de livraison. Aucun délai de remboursement automatique confirmé ici.",
          "File a complaint with customer service or a branch. Identify the purchase and request a delivery check. No automatic refund period was verified here.",
        ),
      },
      {
        title: fr
          ? "J’ai envoyé au mauvais numéro"
          : "I sent money to the wrong number",
        orange: clause(
          "om",
          "Art. 13",
          "Lancez la demande d’annulation dans les 24 heures suivant le transfert. L’éligibilité du destinataire et le solde disponible comptent. Un refus ou le silence d’un bénéficiaire actif sous 72 heures conduit à une médiation.",
          "Start the reversal request within 24 hours of the transfer. Eligibility and available funds matter. Refusal or no response from an active recipient within 72 hours leads to mediation.",
        ),
        mtn: clause(
          "reverse",
          fr ? "Annulation MoMo" : "MoMo reversal",
          "Pour un transfert direct, composez *126#, choisissez 7 puis 5 et sélectionnez la transaction. En l’absence de confirmation, appelez le 8787.",
          "For a direct transfer, dial *126#, choose 7 then 5 and select the transaction. Call 8787 if there is no confirmation.",
        ),
      },
      {
        title: fr
          ? "Ma réclamation reste sans réponse"
          : "My complaint is still unanswered",
        orange: clause(
          "om",
          "Art. 12.2",
          "Le texte indique 1 à 45 jours ouvrés selon la complexité et précise un maximum de 45 jours. Si la réponse ne vous satisfait pas ou si le délai est dépassé, vous pouvez saisir la COBAC par courrier ou courriel.",
          "The terms give 1 to 45 business days depending on complexity and also cap processing at 45 days. If dissatisfied or overdue, you may refer the complaint to COBAC by post or email.",
        ),
        mtn: clause(
          "momo",
          "Art. 8",
          "Le texte indique un service client de 7 h à 20 h et des agences de 8 h à 17 h. Demandez le suivi écrit du dossier. Ces horaires ne sont pas un délai de traitement.",
          "Customer service hours are 7 am to 8 pm and branch hours 8 am to 5 pm. Request a written update. These hours do not set a processing deadline.",
        ),
      },
      {
        title: fr
          ? "Un prêt pourrait-il expliquer le débit ?"
          : "Could a loan explain the debit?",
        orange: clause(
          "boost",
          "OM Boost · Afriland",
          "Vérifiez le prêteur et l’échéancier accepté. Ces conditions concernent le crédit Afriland. Elles ne suffisent pas à justifier un prélèvement inconnu.",
          "Check the lender and the repayment schedule you accepted. These Afriland terms alone cannot establish why a debit occurred.",
        ),
        mtn: clause(
          "loan",
          "MoMoKash",
          "La FAQ prévoit un débit automatique à partir du 16ᵉ jour si le prêt n’a pas été remboursé après 15 jours. Demandez la preuve de souscription et le détail des montants.",
          "The FAQ describes automatic debit on day 16 if the loan is unpaid after 15 days. Ask for proof of enrolment and an itemised statement.",
        ),
      },
    ],
  };
}
