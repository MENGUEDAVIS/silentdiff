import { createHash } from "node:crypto";

export const EXTRACTOR_VERSION = "norm-v1.0" as const;

export interface NormalizedDocument {
  readonly extractorVersion: typeof EXTRACTOR_VERSION;
  readonly normalizedText: string;
  readonly lines: readonly string[];
  readonly sha256: string;
}

export interface DiffLine {
  readonly kind: "context" | "added" | "removed";
  readonly oldLineNumber: number | null;
  readonly newLineNumber: number | null;
  readonly text: string;
}

export interface DeterministicDiffResult {
  readonly hasChanges: boolean;
  readonly oldSha256: string;
  readonly newSha256: string;
  readonly addedCount: number;
  readonly removedCount: number;
  readonly lines: readonly DiffLine[];
}

/**
 * Canonical conservative text normalizer.
 * Preserves numbers, currencies, units, punctuation, headings, and dates.
 * Normalizes line endings and trims trailing whitespace per line.
 */
export function normalizeDocumentText(rawText: string): NormalizedDocument {
  const normalizedLines = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").replace(/[ \t]$/, ""))
    .filter((line, idx, arr) => {
      // Collapse consecutive blank lines to at most one blank line
      if (line !== "") return true;
      return idx > 0 && arr[idx - 1] !== "";
    });

  // Trim leading/trailing empty lines
  while (normalizedLines.length > 0 && normalizedLines[0] === "") {
    normalizedLines.shift();
  }
  while (
    normalizedLines.length > 0 &&
    normalizedLines[normalizedLines.length - 1] === ""
  ) {
    normalizedLines.pop();
  }

  const normalizedText = normalizedLines.join("\n");
  const sha256 = createHash("sha256")
    .update(normalizedText, "utf8")
    .digest("hex");

  return Object.freeze({
    extractorVersion: EXTRACTOR_VERSION,
    normalizedText,
    lines: Object.freeze(normalizedLines),
    sha256,
  });
}

// Keep exact longest common subsequences within an 8 MiB table. For larger
// documents match the nearest unchanged lines in order without dropping text.
function chooseEdit(a: readonly string[], b: readonly string[]) {
  const width = b.length + 1;
  const cells = (a.length + 1) * width;
  if (cells > 2_097_152) {
    const nextA = nextOccurrence(a),
      nextB = nextOccurrence(b);
    return (i: number, j: number) => {
      const remove = nextA(b[j] ?? "", i) - i;
      const insert = nextB(a[i] ?? "", j) - j;
      return remove <= insert;
    };
  }
  const dp = new Uint32Array(cells);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      const at = i * width + j;
      dp[at] =
        a[i] === b[j]
          ? (dp[at + width + 1] ?? 0) + 1
          : Math.max(dp[at + width] ?? 0, dp[at + 1] ?? 0);
    }
  }
  return (i: number, j: number) =>
    (dp[(i + 1) * width + j] ?? 0) >= (dp[i * width + j + 1] ?? 0);
}

function nextOccurrence(lines: readonly string[]) {
  const positions = new Map<string, number[]>();
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i] ?? "";
    const indices = positions.get(line);
    if (indices) indices.push(i);
    else positions.set(line, [i]);
  }
  return (text: string, start: number) => {
    const indices = positions.get(text);
    if (!indices) return Infinity;
    while ((indices.at(-1) ?? Infinity) < start) indices.pop();
    return indices.at(-1) ?? Infinity;
  };
}

/**
 * Deterministic line diff.
 * Identical inputs always produce identical output; A -> B -> A reverts produce
 * a distinct change record comparing B against A.
 */
export function computeDeterministicDiff(
  oldText: string,
  newText: string,
): DeterministicDiffResult {
  const prev = normalizeDocumentText(oldText);
  const next = normalizeDocumentText(newText);

  if (prev.sha256 === next.sha256) {
    return Object.freeze({
      hasChanges: false,
      oldSha256: prev.sha256,
      newSha256: next.sha256,
      addedCount: 0,
      removedCount: 0,
      lines: prev.lines.map((text, idx) => ({
        kind: "context" as const,
        oldLineNumber: idx + 1,
        newLineNumber: idx + 1,
        text,
      })),
    });
  }

  const a = prev.lines;
  const b = next.lines;
  const m = a.length;
  const n = b.length;

  const removeFirst = chooseEdit(a, b);

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let addedCount = 0;
  let removedCount = 0;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({
        kind: "context",
        oldLineNumber: i + 1,
        newLineNumber: j + 1,
        text: a[i] ?? "",
      });
      i++;
      j++;
    } else if (removeFirst(i, j)) {
      result.push({
        kind: "removed",
        oldLineNumber: i + 1,
        newLineNumber: null,
        text: a[i] ?? "",
      });
      removedCount++;
      i++;
    } else {
      result.push({
        kind: "added",
        oldLineNumber: null,
        newLineNumber: j + 1,
        text: b[j] ?? "",
      });
      addedCount++;
      j++;
    }
  }

  while (i < m) {
    result.push({
      kind: "removed",
      oldLineNumber: i + 1,
      newLineNumber: null,
      text: a[i] ?? "",
    });
    removedCount++;
    i++;
  }

  while (j < n) {
    result.push({
      kind: "added",
      oldLineNumber: null,
      newLineNumber: j + 1,
      text: b[j] ?? "",
    });
    addedCount++;
    j++;
  }

  return Object.freeze({
    hasChanges: true,
    oldSha256: prev.sha256,
    newSha256: next.sha256,
    addedCount,
    removedCount,
    lines: Object.freeze(result),
  });
}
