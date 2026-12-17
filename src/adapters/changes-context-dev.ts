import { createHash } from "node:crypto";
import { z } from "zod";
import { resolvePublicDocument } from "@/adapters/public-document";
import {
  ContextDevWebClient,
  ContextWebUnavailable,
  type ContextWebOptions,
} from "@/adapters/web-context-dev";
import { validateAndNormalizePublicUrl } from "@/domain/url";

const data = z
  .object({
    status: z.enum(["new", "changed", "unchanged"]),
    contentHash: z.string().regex(/^[a-f0-9]{64}$/),
    previousScrapeAt: z.string().datetime({ offset: true }).nullable(),
    diff: z.string().max(850_000).nullish(),
  })
  .refine((row) => (row.status === "new") === (row.previousScrapeAt === null));

const responseSchema = z.object({
  changes: z.object({
    requested: z.literal(true),
    success: z.literal(true),
    data,
  }),
});

export interface ContextChangeSignal {
  readonly status: "new" | "changed" | "unchanged";
  readonly contentHash: string;
  readonly previousScrapeAt: string | null;
  readonly lines: { added: number; removed: number } | null;
}

export class ContextChangeReader extends ContextDevWebClient {
  constructor(
    options: ContextWebOptions &
      Required<Pick<ContextWebOptions, "reserveRequest">>,
  ) {
    super(options);
  }

  async check(source: {
    id: string;
    canonicalUrl: string;
  }): Promise<ContextChangeSignal> {
    const { canonicalUrl } = validateAndNormalizePublicUrl(source.canonicalUrl);
    await resolvePublicDocument(canonicalUrl, AbortSignal.timeout(5000));
    // Context shares scrape history across API keys. Give each shared source
    // its own opaque stream, isolated from discovery, tests and other instances.
    const streamId =
      "sd-" + createHash("sha256").update(source.id).digest("hex").slice(0, 32);
    const response = await this.request("/web/scrape", {
      method: "POST",
      body: JSON.stringify({
        url: canonicalUrl,
        formats: { changes: true },
        changesParams: { streamId, diff: true, compareBy: ["content"] },
        sharedParams: { mainContentOnly: true },
      }),
    });
    const parsed = responseSchema.safeParse(response.body);
    if (!parsed.success)
      throw new ContextWebUnavailable(
        "Context.dev returned no usable change signal.",
      );
    const { status, previousScrapeAt, contentHash, diff } =
      parsed.data.changes.data;
    // A long page or a large revision can have a valid status but no diff.
    // Provider Markdown is never mixed with the locally captured document.
    let lines: ContextChangeSignal["lines"] = null;
    if (status === "changed" && diff) {
      const changes = diff.split(/\r?\n/);
      if (
        changes.length <= 400 &&
        changes.every((line) => /^[+-] /.test(line))
      ) {
        const added = changes.filter((line) => line.startsWith("+ ")).length;
        lines = { added, removed: changes.length - added };
      }
    }
    return { status, contentHash, previousScrapeAt, lines };
  }
}
