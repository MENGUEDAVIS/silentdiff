export const WHATSAPP_AI_HELP = "https://faq.whatsapp.com/1002544104126998";
export const asksAboutMetaAI = (prompt?: string) =>
  /\b(?:meta\s*(?:ai|ia)|(?:ia|ai) (?:de )?meta)\b/iu.test(prompt ?? "");

export type DataUse =
  "personalization" | "advertising" | "training" | "shared" | "replies";

// Only translate a complete, affirmative clause with its qualifications.
// Ranking more loosely is useful for discovery but cannot justify a conclusion.
export function dataUse(text: string): DataUse | undefined {
  const clause = text.replace(/\s+/gu, " ");
  if (
    /^We also use the information we collect to improve and personalize our products and services so that you have a better experience on X, including by showing you more relevant content and ads, suggesting people and topics to follow, enabling and helping you discover affiliates, third-party apps, and services\.$/iu.test(
      clause,
    )
  )
    return "personalization";
  if (
    /^We use your information to provide our advertising and sponsored content services subject to your settings, which helps make ads on X more relevant to you\.$/iu.test(
      clause,
    )
  )
    return "advertising";
  if (
    /^We may use the information we collect and publicly available information to help train our machine learning or artificial intelligence models for the purposes outlined in this policy\.$/iu.test(
      clause,
    )
  )
    return "training";
  if (
    /^Meta AI can read what is shared with it, but your personal messages remain end-to-end encrypted\.$/iu.test(
      clause,
    ) ||
    /^Meta AI peut lire ce qui lui est partagé, mais vos messages personnels restent chiffrés de bout en bout\.$/iu.test(
      clause,
    )
  )
    return "shared";
  if (
    /^What you send to Meta may be used to provide you with accurate responses or to improve Meta[’']s AI models, so don[’']t send messages to Meta with information you don[’']t want it to know\.$/iu.test(
      clause,
    ) ||
    /^Ce que vous envoyez à Meta peut être utilisé pour vous fournir des réponses exactes ou pour améliorer ses modèles d[’']IA\.$/iu.test(
      clause,
    )
  )
    return "replies";
}

export function privacyScore(text: string, meta: boolean) {
  const use = dataUse(text);
  if (meta) {
    if (use === "shared" || use === "replies") return 6;
    return asksAboutMetaAI(text) &&
      /(?:messages?|données|information|data|interactions?|partag|share|process|collect|utilis|retain|conserv)/iu.test(
        text,
      ) &&
      /[.!]$/u.test(text)
      ? 4
      : 0;
  }
  if (use) return 5;
  if (
    /^(?:we (?:also |may )?use|nous (?:utilisons|pouvons utiliser)) .{1,130} (?:to |pour |afin de ).{0,100}(?:personaliz|personnalis|advertis|publicit|ads\b|fraud|train |entra[iî]n|recommand|recommend)/iu.test(
      text,
    ) &&
    /[.!]$/u.test(text)
  )
    return 4;
  if (
    /^(?:how we use|comment nous utilisons)|make .{1,30} better[.!]?$|\?$/iu.test(
      text,
    )
  )
    return 0;
  if (
    /^(?:we (?:(?:also|may|do not|never) )?(?:use|process|share|sell)|nous (?:ne |n['’])?(?:utilisons|traitons|partageons|vendons))/iu.test(
      text,
    )
  ) {
    return /[.!]$/u.test(text) &&
      /(?:\bto |\bpour |\bafin |\bnot |\bpas |\bnever |\bjamais )/iu.test(text)
      ? 3
      : 2;
  }
  return 1;
}
