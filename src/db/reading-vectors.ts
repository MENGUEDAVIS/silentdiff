import { z } from "zod";
import type { DbQueryClient } from "./pool";
import { embedReading } from "@/adapters/reading-embeddings";

// Rank only this request's allowed excerpts. No visitor prompts or vectors
// are persisted, and a newer version cannot reuse another version's offsets.
export async function rankReadingVectors(
  db: DbQueryClient,
  socket: string,
  query: string,
  passages: readonly string[],
) {
  if (!passages.length) return [];
  if (passages.length > 256) throw new Error("Too many candidates");
  const [target, ...rows] = await embedReading(socket, [query, ...passages]);
  const result = await db.query(
    `SELECT (n-1)::int AS idx
 FROM unnest($1::text[]) WITH ORDINALITY AS p(embedding,n)
 ORDER BY embedding::vector(384) <=> $2::vector(384),n LIMIT 5`,
    [rows, target],
  );
  return z
    .array(
      z.object({
        idx: z
          .number()
          .int()
          .min(0)
          .max(rows.length - 1),
      }),
    )
    .max(5)
    .parse(result.rows)
    .map((row) => row.idx);
}
