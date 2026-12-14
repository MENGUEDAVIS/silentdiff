import { z } from "zod";
import { DOCUMENT_CATEGORIES } from "@/domain/discovery";

// Keep the supplied page in this tab only. The server still validates it on
// preview and on explicit activation. Older tabs stored just the URL.
const key = "silentdiff.pendingLink";
const details = z.object({
  companyName: z.string().trim().min(1).max(120),
  documentTitle: z.string().trim().min(1).max(160),
  category: z.enum(DOCUMENT_CATEGORIES),
});
export type CustomDocument = z.infer<typeof details>;
const pending = z.object({
  url: z.string().url().max(2048),
  custom: details.optional(),
});

export function pendingLink() {
  try {
    const value = window.sessionStorage.getItem(key);
    if (!value) return null;
    const decoded: unknown = value.startsWith("{")
      ? JSON.parse(value)
      : { url: value };
    return pending.safeParse(decoded).data;
  } catch {
    return undefined;
  }
}

export function savePendingLink(url: string | null, custom?: CustomDocument) {
  try {
    if (url)
      window.sessionStorage.setItem(key, JSON.stringify({ url, custom }));
    else window.sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
