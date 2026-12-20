// Keep search strings constant. The user's wording stays out of web queries.
export const legalTopics = {
  reversal: [
    "transfer wrong number reversal",
    /wrong number|wrong recipient|mauvais numéro|erreur de transfert|reversal/iu,
  ],

  exitExport: [
    "export customer data after account termination deadline",
    /export|download|terminat|résili|portabilit|retriev|data|données/iu,
  ],
  appeal: [
    "business account suspension appeal request review",
    /appeal|review|suspend|disabled|banned|recours|contest|suspension|réexamen/iu,
  ],
  resale: [
    "content license selling designs commercial use resale",
    /licen[cs]|design|selling|resale|commercial|revente|contenu/iu,
  ],
  customerTraining: [
    "customer data AI model training privacy policy",
    /train|model|AI\b|privacy|données|confidentialit|confiance|trust/iu,
  ],
} as const;
export type LegalIntent = keyof typeof legalTopics;
const sale =
  /\b(?:resell(?:ing|s)?|sell(?:ing|s)?|(?:re)?sales?|reventes?|revend\p{L}*|vendre|ventes?|commercialis\p{L}*)\b/iu;
const artwork =
  /\b(?:designs?|photos?|photographs?|images?|créations?|modèles?|templates?|visuels?|illustrations?|artworks?|graphiques?)\b/iu;
export function discussesResale(text: string) {
  return (
    artwork.test(text) && (sale.test(text) || /\bfor a fee\b/iu.test(text))
  );
}
export function legalIntent(prompt: string): LegalIntent | undefined {
  if (
    /(?:transfert|envoy|argent|transaction|transfer|money|payment)/iu.test(
      prompt,
    ) &&
    /mauvais (?:numéro|destinataire)|par erreur|erreur de transfert|wrong (?:number|recipient)|mistaken transfer/iu.test(
      prompt,
    )
  )
    return "reversal";
  if (
    discussesResale(prompt) ||
    (sale.test(prompt) &&
      /files?|fichiers?/iu.test(prompt) &&
      /licen[cs]|payant|paid|purchased|acheté/iu.test(prompt))
  )
    return "resale";
  if (
    /recours|challenge|appeal|contest|réexamen|faire appel|review|que faire/iu.test(
      prompt,
    ) &&
    /suspen|disabled|banned|ban\b|désactiv|bloqu|restrict|interdi/iu.test(
      prompt,
    )
  )
    return "appeal";
  if (
    /export|download|retriev|récupér|télécharg|copie|copy of/iu.test(prompt) &&
    /quitt|ferm|résili|départ|clôtur|supprim|suppression|leav|clos|terminat|delet|cancel|end of|expiry|expir/iu.test(
      prompt,
    )
  )
    return "exitExport";
  if (
    /client|customer|crm|end.user|business data|données (?:de mon entreprise|professionnelles)|\bbusiness\b/iu.test(
      prompt,
    ) &&
    /entra[iî]n|training|trains?\b|fine.tun/iu.test(prompt) &&
    /\b(?:AI|IA|LLM)\b|models?|modèles?|intelligence artificielle/iu.test(
      prompt,
    )
  )
    return "customerTraining";
}
