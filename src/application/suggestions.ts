import { z } from "zod";
import { categorySchema } from "@/domain/suggestions";
import { countries } from "@/domain/reading-scope";
import { publicDomain, UnsafeUrlError } from "@/domain/url";
import { readBoundedBody } from "./webhook-body";

// Reject personal narratives, identifiers and copy-pasted messages before storage.
// Operators see text only. The submitted domain is never resolved, linked or fetched.
function publicText(input: string) {
  const plain = input;
  return (
    !/[^\p{L}\p{M}\p{N} &+.,’'()!?\-–]/u.test(plain) &&
    !/\p{N}.*\p{N}.*\p{N}.*\p{N}|\p{L}\.\p{L}{2,}|(.)\1{6}/iu.test(plain) &&
    !/\b(?:je|j['’]|mon|ma|mes|moi|me|nous|i|my|mine|we|our|pin|otp|password|passcode|secret|sms|fcfa|xaf|refund me|remboursez|mot de passe|whatsapp me|unauthorized debit|wrong transfer|fraudulent debit|débit inconnu|débit injustifié|argent perdu)\b/iu.test(
      plain,
    )
  );
}
const clean = z
  .string()
  .trim()
  .transform((s) => s.normalize("NFKC").replace(/ +/gu, " "));
const website = z
  .string()
  .trim()
  .max(260)
  .transform((input, ctx) => {
    if (!input) return "";
    if (/^(?:https?:\/\/)?[a-z\d.-]+\/?$/iu.test(input)) {
      try {
        const domain = publicDomain(input);
        if (
          domain.length <= 253 &&
          !/\d{6}/u.test(domain) &&
          /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u.test(
            domain,
          )
        )
          return domain;
      } catch (error) {
        if (!(error instanceof UnsafeUrlError)) throw error;
      }
    }
    ctx.addIssue({ code: "custom", message: "Invalid website" });
    return z.NEVER;
  });
export const suggestionSchema = z
  .strictObject({
    kind: z.enum(["company", "correction"]),
    name: clean.pipe(
      z.string().min(1).max(64).regex(/\p{L}/u).refine(publicText),
    ),
    country: z.string().refine((code) => countries.includes(code)),
    website: website.optional().default(""),
    category: z.union([z.literal(""), categorySchema]).default(""),
    reason: clean.pipe(z.string().max(180).refine(publicText)).default(""),
    // A hidden field is a cheap spam signal, never the sole control.
    fax: z.literal("").optional(),
  })
  .refine((s) => s.kind !== "correction" || /\p{L}/u.test(s.reason), {
    path: ["reason"],
  });

export async function suggestionBody(request: Request) {
  if (
    !/^application\/json(?:;|$)/iu.test(
      request.headers.get("content-type") ?? "",
    )
  )
    return null;
  const body = await readBoundedBody(request, 4096);
  if (!body) return null;
  try {
    const value: unknown = JSON.parse(body.toString("utf8"));
    return value;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}
