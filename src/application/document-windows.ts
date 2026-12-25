import { cite } from "@/domain/supplied-reading";
import type { Evidence } from "@/domain/before-you-agree";
import type { StoredReadingPage } from "./supplied-reading";
import type { LiveQuestion } from "@/domain/reading-questions";
export const maxSelectionSize = 48000;
const maxWindowSize = 2 * maxSelectionSize;
const maxWindows = 10;
export type Paragraph = { id: number; document: number; text: string };
type Source = { page: StoredReadingPage; evidence: Evidence };

export function withoutLinks(text: string) {
  return text.replace(
    /(?:https?:\/\/|www\.)\S+|[^\s@]{1,128}@[^\s@]+/giu,
    (value) => " ".repeat(value.length),
  );
}

// Keep an exact UTF-16 offset into the stored version, even across long lines.
// Only the numbered text goes to the model. The server owns URLs and offsets.
// Keep the usual payload for short policies. Only repack oversized
// collections, without skipping paragraphs or adding more calls.
function pack(
  rows: readonly { row: Paragraph; length: number }[],
  capacity: number,
) {
  const windows: Paragraph[][] = [[]];
  let size = 1;
  for (const { row, length } of rows) {
    if (size + length > capacity) {
      if (windows.length === maxWindows) return;
      windows.push([]);
      size = 1;
    }
    windows.at(-1)?.push(row);
    size += length;
  }
  return windows;
}
export function prepareDocumentWindows(
  pages: readonly StoredReadingPage[],
  question: LiveQuestion,
) {
  const rows: { row: Paragraph; length: number }[] = [],
    sources: Source[] = [];
  let size = 0;
  for (const [document, page] of pages.entries()) {
    if (page.normalizedText.length > maxWindowSize * maxWindows) return;
    for (const line of page.normalizedText.matchAll(/[^\n]+/gu)) {
      const masked = withoutLinks(line[0]);
      let start = line.index;
      const end = start + line[0].length;
      while (start < end) {
        const text = page.normalizedText.slice(
          start,
          Math.min(end, start + 700),
        );
        const evidence = cite(page, question, { text, start }, 0);
        if (evidence.end <= start) return;
        const row = {
          id: sources.length + 1,
          document: document + 1,
          text: masked
            .slice(start - line.index, evidence.end - line.index)
            .trim(),
        };
        start = evidence.end;
        if (!row.text) continue;
        const length = JSON.stringify(row).length + 1;
        size += length;
        if (size > maxWindowSize * maxWindows) return;
        rows.push({ row, length });
        sources.push({ page, evidence });
      }
    }
  }
  const windows = pack(rows, maxSelectionSize) ?? pack(rows, maxWindowSize);
  if (windows) return { windows, sources };
}
