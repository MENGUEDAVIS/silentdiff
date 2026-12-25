import { paymentIncident } from "@/domain/payment-incident";
import { legalIntent } from "./legal-topics";
import { asksAboutMetaAI } from "./reading-privacy";
export const MAX_READING_PAGES = 6;
export const QUESTION_IDS = [
  "price",
  "renewal",
  "refund",
  "data-collected",
  "recipients",
  "ai-training",
  "sensitive-data",
  "content-rights",
  "close-account",
  "contact",
] as const;

export const LIVE_QUESTIONS = [
  "messages",
  "message-training",
  ...QUESTION_IDS,
] as const;
export type LiveQuestion = (typeof LIVE_QUESTIONS)[number] | "custom";
export const QUESTION_LENGTH = 280;

export const CHAT_TOPIC =
  /\b(?:chats?|messages?|conversations?|discussions?|messagerie|messaging|text messages?)\b/iu;
export const MODEL_TRAINING =
  /(?:\btrain(?:ing|ed|s)?\b(?! (?:our |the )?(?:support |customer )?(?:staff|employees?|agents?|team))|\bentra[iî]n\p{L}*|\bfine[- ]tun\p{L}*).{0,100}(?:\bAI\b|\bIA\b|mod[eè]l\p{L}*|intelligence)|(?:\bAI\b|\bIA\b|mod[eè]l\p{L}*|intelligence).{0,100}(?:\btrain(?:ing|ed|s)?\b(?! (?:our |the )?(?:support |customer )?(?:staff|employees?|agents?|team))|\bentra[iî]n\p{L}*|\bfine[- ]tun\p{L}*)/iu;

export function questionTopic(text: string): LiveQuestion {
  if (paymentIncident(text)) return "custom";
  const intent = legalIntent(text);
  if (intent)
    return intent === "resale"
      ? "content-rights"
      : intent === "customerTraining"
        ? "ai-training"
        : "custom";
  const chat = CHAT_TOPIC.test(text);
  if (
    MODEL_TRAINING.test(text) ||
    /\b(?:entra[iî]nement|training)\b/iu.test(text)
  )
    return chat ? "message-training" : "ai-training";
  if (asksAboutMetaAI(text))
    return /partag|share|vend|sell|tiers/iu.test(text)
      ? "recipients"
      : "data-collected";
  if (chat) return "messages";
  if (/rembours|refund/iu.test(text)) return "refund";
  if (/renouvel|reconduction|renew/iu.test(text)) return "renewal";
  if (
    /\b(?:prix|tarifs?|facturation|payer|price|pricing|costs?|fees?|billing|pay)\b|co[uû]t(?:e|era)?\b|how much/iu.test(
      text,
    )
  )
    return "price";
  if (
    /(?:supprim|suppression|ferm|clôtur|delet|clos).{0,40}(?:compte|account)/iu.test(
      text,
    )
  )
    return "close-account";
  if (
    /transmet|transmi|reçoit|(?:transfère|send|give|receives?).{0,24}(?:my |données|adresse|numéro)|partag|\bshar(?:e|es|ed|ing)\b|vend|sell|tiers|(?:qui|who).{0,22}(?:transmet|reçoit|receive)/iu.test(
      text,
    )
  )
    return "recipients";
  if (
    /donn[eé]es|contacts?|fichier client|coordonn[eé]es|(?:my|your|customer|personal|location) data|information/iu.test(
      text,
    )
  )
    return "data-collected";
  return "custom";
}
