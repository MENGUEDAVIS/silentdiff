// Exact public sources for the Cameroon guide. No monitoring subscriptions.
export const mobileMoneySources = {
  card: "https://orangemoney.orange.cm/orange-money/resources/other/CGU%20CARTE%20VIRTUELLE%20PREPAYEE%20OM%20VF.pdf",
  payments:
    "https://cnefcongo.cg/wp-content/uploads/bsk-pdf-manager/reglement_n04-18-cemac_umac_cobac_relatif_aux_services_de_paiement_dans_la_cemac-2_123.pdf",
  termsFr:
    "https://orangemoney.orange.cm/orange-money/resources/other/CONDITIONS%20GENERALES%20ORANGE%20MONEY%20%20CAMEROUN%202026%20-%20VERSION%20DEFINITIVE%20ET%20VALIDEE.pdf",
  fraud: "https://orangemoney.orange.cm/fr/anti-arnaque-orangemoney.html",
  maxIt: "https://www.orange.cm/fr/donnees-personnelles-myo.html",
  mediation: "https://cnefcameroun.cm/mission/",
  declare: "https://fraud.mtn.cm/",

  om: "https://orangemoney.orange.cm/orange-money/resources/other/General%20Terms%20and%20Conditions%20Of%20Use%20_%20ORANGE%20MONEY%20%20CAMEROUN%202026.pdf",
  contact:
    "https://orangemoney.orange.cm/orange-money/fr/assistance/nous-contacter.html",
  momo: "https://www.momo.africa/en/cm/legal",
  report: "https://www.momo.africa/en/cm/digital-safety",
  reverse: "https://mtn.cm/fr/helppersonal/momo-self-reversal/",
  advance: "https://mtn.cm/fr/helppersonal/momo-helep/",
  loan: "https://mtn.cm/fr/helppersonal/momokash/",
  boost:
    "https://orangemoney.orange.cm/orange-money/resources/other/CGU_OM_BOOST_AFB_VF.pdf",
} as const;

export const paymentPublishers = [
  {
    name: "Orange Money Cameroun",
    domain: "orangemoney.orange.cm",
    slug: "orange-money-cameroun",
    documents: [
      {
        title: "Carte virtuelle prépayée OM Mastercard · Réclamations",
        url: mobileMoneySources.card,
        locale: "fr",
      },
      {
        title: "Conditions générales 2026",
        url: mobileMoneySources.termsFr,
        locale: "fr",
      },
      {
        title: "Terms and conditions 2026",
        url: mobileMoneySources.om,
        locale: "en",
      },
      {
        title: "Service client",
        url: mobileMoneySources.contact,
        locale: "fr",
      },
      {
        title: "OM Anti-arnaques",
        url: mobileMoneySources.fraud,
        locale: "fr",
      },
    ],
  },
  {
    name: "MTN MoMo Cameroun",
    domain: "momo.africa",
    slug: "mtn-momo-cameroun",
    documents: [
      {
        title: "Conditions générales MoMo",
        url: mobileMoneySources.momo,
        locale: "fr",
      },
      { title: "Digital safety", url: mobileMoneySources.report, locale: "en" },
    ],
  },
] as const;
