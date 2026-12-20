import { z } from "zod";
import { evidenceMatches, type Evidence } from "@/domain/before-you-agree";
import { UnsafeUrlError, validateAndNormalizePublicUrl } from "@/domain/url";
import { beforeYouAgreeCopy, suppliedLead } from "@/i18n/before-you-agree";
import type { Locale } from "@/i18n/messages";
import type { AppConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import {
  browserReadingOwner,
  hasSourcedAnswer,
  type StoredReading,
} from "./supplied-reading";

const header = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  title: z.string().min(1).max(1200),
});
export type AnswerHeader = z.infer<typeof header>;
const metadata = z.object({
  format: z.literal("answer-v1"),
  title: header.shape.title,
  language: z.enum(["en", "fr"]),
  unresolved: z.array(z.string()),
});
const schema = header.extend({
  language: metadata.shape.language,
  unresolved: metadata.shape.unresolved,
  sections: z
    .array(
      z.object({
        area: z.string().optional(),
        general: z.boolean(),
        text: z.string().min(1),
        citations: z
          .array(
            z.object({
              url: z.string().refine((url) => {
                try {
                  return (
                    validateAndNormalizePublicUrl(url).canonicalUrl === url
                  );
                } catch (error) {
                  if (error instanceof UnsafeUrlError) return false;
                  throw error;
                }
              }),
              observedAt: z.iso.datetime(),
              quote: z.string().min(1),
              sha256: z.string().regex(/^[a-f0-9]{64}$/u),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});
export type SavedAnswer = z.infer<typeof schema>;
export function snapshot(reading: StoredReading, locale: Locale) {
  if (!reading.question || reading.precision || !hasSourcedAnswer(reading))
    return null;
  const language =
    reading.decisions?.find((d) => d.answer)?.language ??
    reading.regionalAnswers?.[0]?.answer.language ??
    reading.explanation?.language ??
    locale;
  const unresolved =
    reading.decisions?.flatMap((d) => (!d.answer && d.area ? [d.area] : [])) ??
    [];
  const title =
    reading.prompt ??
    reading.asked ??
    beforeYouAgreeCopy(language).questions[reading.question];
  const sections: SavedAnswer["sections"] = [];
  function add(
    text: string,
    evidence: readonly Evidence[],
    general = false,
    area?: string,
  ) {
    const citations = evidence.map((e) => {
      const page = reading.pages.find(
        (p) => p.canonicalUrl === e.canonicalUrl && evidenceMatches(p, e),
      );
      if (!page) throw new Error("Reading evidence mismatch");
      return {
        url: page.canonicalUrl,
        observedAt: page.observedAt,
        quote: e.excerpt,
        sha256: page.sha256,
      };
    });
    sections.push({ text, citations, general, area });
  }
  if (reading.decisions) {
    for (const d of reading.decisions) {
      if (!d.answer) continue;
      const claims = [
        d.answer,
        ...(d.conditions ?? []),
        ...(d.impact ? [d.impact] : []),
        ...(d.action ? [d.action] : []),
      ];
      add(
        claims.map((c) => c.text).join("\n\n"),
        claims.flatMap((c) => [c.evidence, ...(c.additional ?? [])]),
        d.general,
        d.area,
      );
    }
  } else if (reading.regionalAnswers?.length) {
    for (const r of reading.regionalAnswers)
      add(r.answer.text, r.answer.evidence, r.general, r.area);
  } else if (reading.explanation)
    add(reading.explanation.text, reading.explanation.evidence);
  else
    for (const f of reading.findings)
      if (f.questionId === reading.question && f.summary && f.evidence.length)
        add(suppliedLead(f, locale), f.evidence);
  const result = schema.safeParse({
    id: reading.id,
    createdAt: reading.createdAt,
    title,
    language,
    unresolved,
    sections,
  });
  return result.success ? result.data : null;
}

declare global {
  var __sdDemoSaved:
    Map<string, { owner: string; answer: SavedAnswer }> | undefined;
}
export function savedAnswers(
  config: AppConfig,
  userId: string,
  browserId?: string,
) {
  const repo = config.demoMode ? null : getRuntimePostgresRepository();
  const demo = (globalThis.__sdDemoSaved ??= new Map<
    string,
    { owner: string; answer: SavedAnswer }
  >());
  const owner = browserId
    ? browserReadingOwner(config, browserId, userId)
    : undefined;
  return {
    async exportAll() {
      if (!repo)
        return [...demo.values()]
          .filter((r) => owner && r.owner === owner)
          .reverse()
          .map((r) => schema.parse(r.answer));
      return (await repo.exportSavedAnswers(userId)).map((row) =>
        schema.parse({
          id: row.id,
          createdAt: row.createdAt,
          ...metadata.parse(row.findingsJson),
          sections: row.pagesJson,
        }),
      );
    },
    async list() {
      if (repo)
        return (await repo.listSavedAnswers(userId)).map((row) =>
          header.parse(row),
        );
      return [...demo.values()]
        .filter((r) => r.owner === owner)
        .reverse()
        .map((r) => header.parse(r.answer));
    },
    async load(id: string) {
      if (!repo) {
        const row = demo.get(id);
        return row && row.owner === owner ? row.answer : null;
      }
      const row = await repo.loadPersonalReading(userId, id);
      if (!row) return null;
      const info = metadata.safeParse(row.findingsJson);
      if (!info.success) return null;
      return schema.parse({
        id: row.id,
        createdAt: row.createdAt,
        ...info.data,
        sections: row.pagesJson,
      });
    },
    async save(answer: SavedAnswer) {
      if (repo)
        return repo.savePersonalReading({
          ownerUserId: userId,
          id: answer.id,
          createdAt: answer.createdAt,
          pagesJson: JSON.stringify(answer.sections),
          findingsJson: JSON.stringify({
            format: "answer-v1",
            title: answer.title,
            language: answer.language,
            unresolved: answer.unresolved,
          }),
        });
      if (!owner) throw new Error("Missing browser");
      demo.set(answer.id, { owner, answer });
      const oldest = demo.keys().next().value;
      if (oldest && demo.size > 64) demo.delete(oldest);
    },
    async remove(id: string) {
      if (repo) return repo.removeSavedAnswer(userId, id);
      if (owner && demo.get(id)?.owner === owner) demo.delete(id);
    },
  };
}
