import type { FetchedDocumentSnapshot } from "@/worker/run-monitors";
import type { ReadingContext } from "./reading-context";

export function contextAvailable(context?: ReadingContext) {
  return !!context;
}

export async function contextSnapshot(
  url: string,
  context?: ReadingContext,
): Promise<FetchedDocumentSnapshot> {
  const text = await context?.extract(url);
  return {
    httpStatus: text ? 200 : null,
    rawHtml: "",
    extractedText: text ?? "",
    provenance: "context_dev_scrape",
  };
}
