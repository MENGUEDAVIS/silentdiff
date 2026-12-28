// Mask a copy, preserving UTF-16 offsets used to locate the original evidence.
export function withoutLinks(text: string) {
  return text.replace(
    /(?:https?:\/\/|www\.)\S+|[^\s@]{1,128}@[^\s@]+|\bbearer[ \t]+[a-z0-9._~+/-]+=*/giu,
    (value) => " ".repeat(value.length),
  );
}

// Callers select fields explicitly. Only data is serialized here, never the
// system instructions, provider headers or archived evidence.
export function modelInput(data: object): string {
  return JSON.stringify(data, (_key, value: unknown) =>
    typeof value === "string" ? withoutLinks(value) : value,
  );
}
