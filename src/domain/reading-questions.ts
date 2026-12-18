import { asksAboutMetaAI } from "./reading-privacy";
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
  if (/(?:supprim|ferm|delet|clos).{0,40}(?:compte|account)/iu.test(text))
    return "close-account";
  if (/partag|share|vend|sell|tiers/iu.test(text)) return "recipients";
  if (
    /donn[eé]es|contacts?|fichier client|coordonn[eé]es|customer data|personal data|information/iu.test(
      text,
    )
  )
    return "data-collected";
  return "custom";
}
