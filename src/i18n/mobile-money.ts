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
    return {
      href: sources[source],
      label,
      text: fr ? french : english,
      checked: ["termsFr", "momo", "card"].includes(source)
        ? "2026-12-25"
        : "2026-12-24",
    };
  }

  const regularContacts = {
    orange: {
      href: sources.contact,
      label: fr
        ? "Assistance Orange Money · 8900"
        : "Orange Money support · 8900",
    },
    mtn: {
      href: sources.momo,
      label: fr ? "Service client MoMo · 8787" : "MoMo support · 8787",
    },
  };
  const assistance = [
    clause(
      "fraud",
      "OM Anti-arnaques",
      "Pour signaler une tentative, composez #150*60# ou ouvrez OM Anti-arnaques dans Max it. Déposez séparément une réclamation pour le débit.",
      "To report an attempt, dial #150*60# or open OM Anti-arnaques in Max it. File a separate complaint for the debit.",
    ),
    clause(
      "declare",
      fr ? "Signalement MTN" : "MTN fraud reporting",
      "MTN propose aussi un portail de signalement des fraudes. Gardez la référence de votre signalement.",
      "MTN also offers a fraud reporting portal. Keep your report reference.",
    ),
  ];
  return {
    contacts: regularContacts,
    title: fr
      ? "Un souci avec votre compte Mobile Money ?"
      : "A problem with your Mobile Money account?",
    back: fr ? "Avant de dire oui" : "Before You Agree",
    date: fr ? "Cameroun · Guide pratique" : "Cameroon · Practical guide",
    intro: fr
      ? "Si vous ne reconnaissez pas un débit, contactez votre opérateur sans attendre. Demandez la sécurisation du compte et un numéro de réclamation. Ne communiquez jamais votre code secret ni un code reçu par SMS."
      : "If you don’t recognise a debit, contact your provider immediately. Ask them to secure your account and give you a complaint reference. Never disclose your PIN or a code received by text.",
    note: fr
      ? "Gardez les SMS et l’historique. Une contestation ne garantit pas le remboursement. Les liens ouvrent les documents consultés."
      : "Keep your texts and transaction history. A complaint does not guarantee a refund. Links open the sources.",
    template: fr ? "Exemple de réclamation à adapter" : "Complaint template",
    message: fr
      ? "Je conteste le débit de [montant] FCFA du [date et heure], référence [référence partielle]. [Je n’ai pas autorisé cette opération / J’ai payé pour … et je n’ai pas reçu le service.] Merci de vérifier l’opération, de me transmettre le numéro du dossier et de m’indiquer par écrit le résultat et les modalités de régularisation."
      : "I dispute the debit of [amount] FCFA on [date and time], reference [partial reference]. [I did not authorise this transaction / I paid for … and never received it.] Please investigate, send me a case reference and confirm the outcome and any correction in writing.",
    cases: [
      {
        id: "debit",
        action: fr
          ? "Si le débit vous est inconnu, faites sécuriser votre compte avant de chercher une explication. Demandez le détail du mouvement."
          : "If you do not recognise the debit, ask your provider to secure your account first. Request the transaction details.",
        evidence: fr
          ? "Le SMS, la date, le montant et le dernier solde que vous reconnaissez."
          : "The text message, date, amount and last balance you recognise.",
        related: [
          clause(
            "report",
            fr ? "Sécurité MoMo" : "MoMo safety",
            "En cas de fraude présumée, signalez-la aussi au 8787. Demandez le numéro du dossier.",
            "Also report suspected fraud to 8787. Ask for a case number.",
          ),
        ],
        title: fr
          ? "Mon solde a baissé ou je ne reconnais pas un débit"
          : "My balance dropped or I don’t recognise a debit",
        orange: clause(
          "termsFr",
          "Art. 12.1",
          "Appelez le 8900. Vous pouvez aussi réclamer par voie électronique ou déposer le formulaire de réclamation en agence ou au siège en précisant le motif.",
          "Call 8900. You can also file electronically or submit the complaint form at a branch or head office stating the reason.",
        ),
        mtn: clause(
          "momo",
          "Art. 3, 8",
          "Appelez le 8787. Si le montant a déjà été débité, déposez une réclamation. En cas d’échec de la vérification d’identité au téléphone, présentez-vous en agence. Le contrat fixe une limite de deux ans à partir de l’opération pour la contester. Agissez dès sa découverte.",
          "Call 8787. If the debit has already happened, file a complaint. If phone verification fails, visit a branch. The terms allow a maximum of two years from the transaction to dispute it. Report it as soon as you notice it.",
        ),
      },
      {
        id: "access",
        action: fr
          ? "Demandez le blocage de la ligne et du portefeuille. Précisez si vous avez perdu la SIM ou si vous soupçonnez un accès au compte."
          : "Ask for the line and wallet to be blocked. Say whether you lost the SIM or suspect access to the account.",
        evidence: fr
          ? "L’heure de chaque appel, le récépissé, les alertes de connexion et le numéro du dossier."
          : "The time of each call, receipt, sign-in alerts and case number.",
        related: [
          clause(
            "momo",
            "MTN MoMo · Art. 6 § 1",
            "Si la SIM a été perdue ou volée, prévenez aussi le service client ou une agence agréée. Le contrat attribue au client la responsabilité des opérations jusqu’à réception du signalement.",
            "If the SIM was lost or stolen, also notify customer service or an authorised branch. The agreement assigns responsibility for transactions to the customer until notice is received.",
          ),
          ...assistance,
        ],
        title: fr
          ? "Je soupçonne un accès à mon compte ou un vol de SIM"
          : "I suspect someone accessed my account or stole my SIM",
        orange: clause(
          "termsFr",
          "Art. 6.5",
          "En cas de perte, de vol ou d’utilisation de la SIM à votre insu, appelez le 8900 puis confirmez par courrier remis contre récépissé dans les 24 heures ouvrées suivant l’appel. Selon cette clause, les opérations restent à votre charge jusqu’à réception du signalement.",
          "If your SIM was lost, stolen or used without your knowledge, call 8900 and confirm by letter delivered against receipt within 24 business hours of the call. This clause assigns responsibility to you until notice is received.",
        ),
        mtn: clause(
          "momo",
          "Art. 3 § 2",
          "En cas de perte, de vol ou d’usage frauduleux du portefeuille, faites opposition sans délai au 8787 si le paiement n’a pas encore été débité. Confirmez par écrit dans les 24 heures ouvrées suivant la demande verbale à distance. Pour un débit déjà passé, ouvrez une réclamation.",
          "If the wallet is lost, stolen or used fraudulently and the payment has not been debited, call 8787 immediately to stop it. Confirm in writing within 24 business hours of the phone request. If already debited, file a complaint.",
        ),
      },
      {
        id: "delivery",
        action: fr
          ? "Avant de repayer, demandez au vendeur de vérifier la commande et à l’opérateur de retracer le paiement."
          : "Before paying again, ask the seller to check the order and your provider to trace the payment.",
        evidence: fr
          ? "Le reçu, la référence de commande et les échanges avec le vendeur."
          : "Your receipt, order reference and messages with the seller.",
        related: [
          clause(
            "termsFr",
            "Orange Money · Art. 7.2.6, 7.2.7",
            "En cas de litige avec le commerçant sur ce qu’il devait livrer, le contrat vous invite à régler le problème avec lui. Une erreur du système de paiement relève d’une autre procédure de correction.",
            "The contract directs you to resolve delivery disputes with the merchant. A payment system error follows a separate correction procedure.",
          ),
        ],
        title: fr
          ? "J’ai payé sans recevoir le service ou le forfait"
          : "I paid but the service or bundle never arrived",
        orange: clause(
          "contact",
          fr ? "Assistance Orange Money" : "Orange Money support",
          "Appelez le 8900 ou écrivez à supportclients.orangemoney@orange.com. Indiquez le forfait attendu et demandez la vérification du débit et de la livraison avant de repayer.",
          "Call 8900 or email supportclients.orangemoney@orange.com. Name the bundle and ask for the debit and delivery to be checked before paying again.",
        ),
        mtn: clause(
          "momo",
          "Art. 6 § 3, 8",
          "Le contrat exclut la responsabilité de MoMo pour la non-livraison d’un bien ou d’un service payé via MoMo. Vous pouvez contester le débit au service client ou en agence. Gardez séparément vos échanges avec le vendeur.",
          "The terms exclude MoMo liability for non-delivery of goods or services paid for via MoMo. You can dispute the debit with customer service or a branch. Keep your exchanges with the seller separately.",
        ),
      },
      {
        id: "transfer",
        action: fr
          ? "Signalez immédiatement l’erreur à votre opérateur. Demandez une confirmation écrite du traitement."
          : "Report the mistake to your provider immediately. Ask for written confirmation of the outcome.",
        evidence: fr
          ? "Le SMS du transfert, le montant, l’heure et la réponse à la demande d’annulation."
          : "The transfer text, amount, time and response to the reversal request.",
        related: [
          clause(
            "momo",
            "MTN MoMo · Art. 3 § 2",
            "Pour une erreur de transfert, l’opposition suppose que les fonds soient encore disponibles chez le bénéficiaire. Confirmez une opposition téléphonique par écrit dans les 24 heures ouvrées suivant la demande.",
            "For a mistaken transfer, the money must still be available in the recipient’s account. Confirm a phone request to stop the transfer in writing within 24 business hours of the request.",
          ),
          clause(
            "termsFr",
            "Orange Money · Art. 7.2.3 / 13",
            "Le contrat pose le principe de l’irrévocabilité des ordres et prévoit aussi une procédure pour les erreurs. Demandez une confirmation écrite du traitement de votre cas.",
            "The contract describes transfer orders as irrevocable and also sets out an error procedure. Ask for written confirmation of how your case will be handled.",
          ),
        ],
        title: fr
          ? "J’ai envoyé au mauvais numéro"
          : "I sent money to the wrong number",
        orange: clause(
          "termsFr",
          "Art. 13",
          "Demandez l’annulation dans l’application OM ou par le menu USSD dans les 24 heures suivant le transfert. Le destinataire doit être éligible et disposer encore des fonds. Les marchands sont exclus. Un refus ou le silence d’un bénéficiaire actif sous 72 heures conduit à une médiation.",
          "Request a reversal in the OM app or USSD menu within 24 hours of the transfer. The recipient must qualify and still have the money. Merchants are excluded. Refusal or no response from an active recipient within 72 hours leads to mediation.",
        ),
        mtn: clause(
          "reverse",
          fr ? "Annulation MoMo" : "MoMo reversal",
          "Pour un transfert direct, composez *126#, choisissez 7 puis 5 et sélectionnez la transaction. En l’absence de confirmation, appelez le 8787.",
          "For a direct transfer, dial *126#, choose 7 then 5 and select the transaction. Call 8787 if there is no confirmation.",
        ),
      },
      {
        id: "response",
        action: fr
          ? "Relancez par écrit en rappelant la date de dépôt. Demandez le numéro du dossier et la date de réponse prévue."
          : "Follow up in writing with the filing date. Ask for the case number and expected response date.",
        evidence: fr
          ? "Votre réclamation datée, la preuve de réception et toutes les réponses."
          : "Your dated complaint, proof of receipt and all replies.",
        related: [
          clause(
            "payments",
            "CEMAC · Art. 44",
            "Le prestataire doit assurer la traçabilité des réclamations et s’engager sur un délai de traitement. Demandez le numéro du dossier et la date prévue de réponse. Copie publiée par le CNEF du Congo.",
            "Payment providers must track complaints and commit to a processing time. Ask for a case number and expected response date. Copy published by Congo’s CNEF.",
          ),
          clause(
            "termsFr",
            "Orange Money · Art. 21.2",
            "Orange Money prévoit également la médiation du CNEF si le litige contractuel n’est pas résolu à l’amiable un mois après notification (art. 21.2).",
            "Orange Money also provides for CNEF mediation if no settlement is reached one month after notice of the contractual dispute (art. 21.2).",
          ),
          clause(
            "mediation",
            "CNEF",
            "Consultez les missions du CNEF du Cameroun avant d’engager une démarche.",
            "Check the remit of Cameroon’s CNEF before proceeding.",
          ),
        ],
        title: fr
          ? "Ma réclamation reste sans réponse"
          : "My complaint is still unanswered",
        orange: clause(
          "termsFr",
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
        id: "loan",
        action: fr
          ? "Demandez le contrat et un décompte avant d’attribuer la baisse du solde à un prêt. Contestez toute opération non reconnue."
          : "Request the agreement and a breakdown before attributing the lower balance to a loan. Dispute any unfamiliar transaction.",
        evidence: fr
          ? "Le calendrier de remboursement, les avis de débit et les justificatifs des paiements effectués."
          : "Your repayment schedule, debit notices and receipts for repayments.",
        related: [
          clause(
            "advance",
            "MoMo Helep",
            "Si vous avez utilisé une avance pour compléter un paiement, la FAQ indique un remboursement par débit automatique. Faites vérifier l’avance concernée avant de conclure.",
            "If an advance helped cover a payment, the FAQ describes automatic repayment. Ask for the advance to be identified before drawing conclusions.",
          ),
        ],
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
      {
        id: "card",
        title: fr
          ? "Ma carte virtuelle OM Mastercard a été débitée à tort ou ma recharge manque"
          : "My OM Mastercard was charged incorrectly or my top-up is missing",
        action: fr
          ? "Comparez les mouvements de la carte et du portefeuille. Signalez le débit au service client en précisant où il apparaît."
          : "Compare the card and wallet histories. Tell support which one shows the charge.",
        evidence: fr
          ? "Le reçu, les deux soldes et la date du débit. Gardez le numéro complet de carte confidentiel."
          : "Your receipt, both balances and the date of the debit. Keep your full card number private.",
        related: [],
        orange: clause(
          "card",
          "OM Mastercard · Art. 9",
          "Signalez toute opération contestée sur la carte au 8900, dans Max it ou par courrier au siège Orange Money, 4021 Akwa-Douala. Indiquez la référence, la date et le montant. En cas de recharge manquante, demandez son traçage et, si elle a échoué, la restitution des fonds. Cet article ne fixe aucun délai de remboursement.",
          "For any disputed card transaction, contact 8900, use Max it or write to Orange Money headquarters, 4021 Akwa-Douala. Include the reference, date and amount. For a missing top-up, ask for a trace and a return of funds if it failed. This article sets no refund deadline.",
        ),
        mtn: null,
      },
      {
        id: "suspended",
        title: fr ? "Mon compte est suspendu" : "My account was suspended",
        action: fr
          ? "Demandez le motif écrit et la procédure de réexamen en agence ou auprès du service client."
          : "Ask a branch or customer support for the written reason and how to request a review.",
        evidence: fr
          ? "La notification reçue, sa date et le numéro de suivi."
          : "The notice you received, its date and the case number.",
        related: [],
        orange: clause(
          "termsFr",
          "Art. 8.1",
          "Orange Money peut suspendre le service sans préavis dans certains cas, notamment s’il soupçonne un usage non autorisé. Demandez le motif appliqué à votre compte. Le délai de réactivation reste à confirmer.",
          "Orange Money may suspend service without notice in certain cases, including suspected unauthorised use. Ask which reason applies to you. The time needed to restore access remains unconfirmed.",
        ),
        mtn: clause(
          "momo",
          "Art. 8 § 2",
          "MoMo prévoit des restrictions sans préavis dans certaines situations, dont le non-respect des obligations du contrat. Ce texte ne permet pas de connaître le motif dans votre cas ni la date de réactivation.",
          "MoMo allows restrictions without notice in some situations, including breaches of the agreement. These terms cannot establish the reason in your case or when access will be restored.",
        ),
      },
      {
        id: "close",
        title: fr
          ? "Je souhaite fermer mon compte"
          : "I want to close my account",
        action: fr
          ? "Avant de fermer le portefeuille, demandez comment récupérer le solde et régler les opérations en attente."
          : "Before closing the wallet, ask how to recover the balance and settle pending transactions.",
        evidence: fr
          ? "Votre historique et la confirmation écrite de clôture, avec sa date."
          : "Your transaction history and written confirmation of closure with its date.",
        related: [],
        orange: clause(
          "termsFr",
          "Art. 8.2.1, 8.3",
          "Envoyez votre demande au service client par un moyen qui laisse une trace écrite. Pour retirer le solde en espèces, présentez-vous au service client avec les pièces requises. Des frais éventuels sont déduits.",
          "Send your request to customer support in a form that leaves a written record. To collect the remaining balance in cash, visit customer support with the required documents. Any applicable fees are deducted.",
        ),
        mtn: clause(
          "momo",
          "Art. 15.2 – 15.4",
          "Envoyez une lettre avec un préavis d’au moins 30 jours. Réglez les engagements restant dus. Le forfait de clôture peut atteindre 5 000 FCFA, hors frais de transfert du solde. Un solde insuffisant peut retarder la clôture jusqu’au paiement des frais. Demandez le décompte avant de signer.",
          "Give at least 30 days’ notice by letter and settle outstanding obligations. The closure fee may be up to FCFA 5,000, plus any balance transfer fees. If funds are insufficient, closure may be delayed until fees are paid. Ask for a breakdown first.",
        ),
      },
      {
        id: "privacy",
        title: fr
          ? "Comment mes données sont-elles utilisées ?"
          : "How is my personal information used?",
        action: fr
          ? "Demandez quelles données du portefeuille sont conservées, pour quelles raisons et avec qui elles sont partagées."
          : "Ask which wallet data is retained, for what purpose and with whom it is shared.",
        evidence: fr
          ? "La version du document consulté et la réponse écrite du service."
          : "The document version you consulted and the service’s written response.",
        related: [],
        orange: clause(
          "termsFr",
          "Art. 14.1, 14.3, 14.6",
          "Les conditions prévoient que des prestataires peuvent recevoir des données pour gérer le compte. Vous pouvez demander l’accès à vos informations. Pour une correction ou un effacement, gardez une trace écrite. Le texte prévoit une réponse dans les 15 jours suivant la réception de cette demande.",
          "The terms allow providers to receive data for account management. You can request access to your information. Keep a written record when requesting correction or erasure. The terms call for a response within 15 days of receipt of that request.",
        ),
        mtn: clause(
          "momo",
          "Art. 9",
          "MoMo mentionne notamment l’adresse IP et la localisation, ainsi que la prévention de la fraude parmi les finalités. Pour savoir ce qui vous concerne, vous pouvez demander si vos données sont traitées et en obtenir une copie.",
          "MoMo lists IP addresses and location among data categories and fraud prevention among its purposes. You can ask whether your data is processed and request a copy.",
        ),
      },
    ],
  };
}
