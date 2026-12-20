// Keep free questions out of service lookups and browser history.
export function looksLikeQuestion(value: string) {
  const text = value.trim();
  if (text.includes("@")) return true;
  if (/^(?:https?:\/\/|www\.)\S+$|^\S+\.\w{2,}(?:[/?#]\S*)?$/iu.test(text))
    return false;
  if (needsTopic(text) || /\d{7,}/u.test(text)) return true;
  return (
    /[?？]|^(?:delete|export|cancel|download|récupérer|supprimer|annuler|résilier|qui|quoi|que|quel(?:le)?s?|qu['’]|où|comment|pourquoi|combien|est-ce|puis-je|je|j['’]|mes|mon|ma|peut-on|peuvent-ils|what|how|when|why|where|can|do|does|is|are|will|my|i)\b/iu.test(
      text,
    ) || text.split(/\s+/u).length > 4
  );
}

export function needsTopic(value: string) {
  const text = value
    .trim()
    .replace(/[.!?？\s]+$/gu, "")
    .replace(/[’]/gu, "'");
  return /^(?:aide(?:z)?[- ]moi|aide|c'est (?:bon|sûr|safe)|est-ce (?:sûr|fiable)|et (?:alors|ça)|qu'en pensez-vous|je fais quoi|ça veut dire quoi|help(?: me)?|is (?:it|this) (?:safe|ok|okay)|what now|what about it|tell me more|explique(?:z)?[- ]moi)$/iu.test(
    text,
  );
}
