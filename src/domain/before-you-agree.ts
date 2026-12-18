import { QUESTION_IDS } from "./reading-questions";
export { QUESTION_IDS };
import { z } from "zod";
import { validateAndNormalizePublicUrl } from "@/domain/url";

/**
 * Before You Agree reads approved copies on demand.
 * A second design — preparing a summary after every capture — was rejected:
 * public reading must stay free, deterministic and usable with the model disabled.
 * Positions are UTF-16 code units, the same indexes as String.prototype.slice.
 */
export const RULES_VERSION = "bya-rules-v1";
export const REPORT_SCHEMA_VERSION = "bya-report-v1";
export const OFFSET_UNIT = "utf16-code-unit" as const;
export const READING_OFFERS = ["lumen-plus", "lumen-studio"] as const;
export const READING_INTENTS = ["pay", "data", "leave"] as const;

export type OfferId = (typeof READING_OFFERS)[number];
export type ReadingIntent = (typeof READING_INTENTS)[number];
export type QuestionId = (typeof QUESTION_IDS)[number];
export type ReadingLanguage = "fr" | "en";

export type AnswerState =
  | "documented"
  | "conditional"
  | "conflicting"
  | "not_found_in_reviewed_documents"
  | "insufficient_evidence"
  | "unavailable";

export type CaptureUse =
  | "complete_capture"
  | "partial_capture"
  | "source_unavailable"
  | "access_restricted"
  | "paused"
  | "expired";

export interface Money {
  readonly amount: string;
  readonly currency: "EUR" | "USD";
  readonly period: "month" | "year";
  readonly cadence: "once" | "each_period";
}

export interface Evidence {
  readonly clauseId: string;
  readonly versionId: string;
  readonly sha256: string;
  readonly canonicalUrl: string;
  readonly section: string;
  readonly language: string;
  readonly observedAt: string;
  readonly excerpt: string;
  readonly start: number;
  readonly end: number;
  readonly offsetUnit: typeof OFFSET_UNIT;
  readonly contextBefore: string;
  readonly contextAfter: string;
  readonly documentTitle: string;
}

export interface ReadingDocument {
  readonly versionId: string;
  readonly logicalId: string;
  readonly title: string;
  readonly canonicalUrl: string;
  readonly category: "tos" | "privacy" | "pricing" | "other";
  readonly language: ReadingLanguage;
  readonly observedAt: string;
  readonly usableUntil?: string;
  readonly topics: readonly QuestionId[];
  readonly quality: Exclude<CaptureUse, "expired">;
  readonly normalizedText: string;
  readonly sha256: string;
  readonly market: "FR";
}

export interface PriceValue {
  readonly kind: "price";
  readonly displayed: Money;
  readonly billed: Money;
  readonly monthlyDisplayIsPaymentOption: boolean;
}
export interface RenewalValue {
  readonly kind: "renewal";
  readonly automatic: true;
  readonly period: "year";
  readonly cancellableBeforeRenewal: true;
  readonly cancellationIsRefund: false;
}
export interface RefundValue {
  readonly kind: "refund";
  readonly days: number;
  readonly onlyIfUnused: true;
  readonly usedMeansNoRefund: true;
}
export interface DataValue {
  readonly kind: "data";
  readonly emailRequiredForAccountAndInvoices: true;
  readonly savedContentOptionalForDisplay: true;
}
export interface RecipientsValue {
  readonly kind: "recipients";
  readonly paymentProvider: "Lumen Pay";
  readonly soldToAdvertisers: false;
}
export interface AiValue {
  readonly kind: "ai";
  readonly assistantAnswersQuestions: true;
  readonly assistantAuthorizesTraining: false;
  readonly defaultTraining: "not_used";
  readonly exception: "optional_improve_lumen";
  readonly enterprise: "excluded";
}
export interface RightsValue {
  readonly kind: "rights";
  readonly creatorKeepsRights: true;
  readonly licenceWhileAccountExists: true;
  readonly endsOnDeletionSubjectToBackups: true;
}
export interface CloseValue {
  readonly kind: "close";
  readonly cancelLeavesAccountOpen: true;
  readonly deletionErasesBackupsImmediately: false;
  readonly invoicesKeptYears: 5;
  readonly backupsMayRemainDays: 30;
}
export interface ContactValue {
  readonly kind: "contact";
  readonly email: "support@atelier-lumen.example";
  readonly helpUrl: string;
}

export type AnswerValue =
  | PriceValue
  | RenewalValue
  | RefundValue
  | DataValue
  | RecipientsValue
  | AiValue
  | RightsValue
  | CloseValue
  | ContactValue;

export interface BuiltAnswer {
  readonly questionId: QuestionId;
  readonly state: AnswerState;
  readonly importance: "decision" | "context";
  readonly presentation: "conclusion" | "passages_only";
  readonly clauseId: string;
  readonly value?: AnswerValue;
  readonly conditionKeys: readonly string[];
  readonly gapKeys: readonly string[];
  readonly evidence: readonly Evidence[];
  readonly actionHref?: string;
}

export interface DocumentCoverage {
  readonly versionId: string;
  readonly logicalId: string;
  readonly title: string;
  readonly canonicalUrl: string;
  readonly language: ReadingLanguage;
  readonly observedAt: string;
  readonly quality: CaptureUse;
  readonly role: "current" | "earlier_version" | "excluded" | "other_language";
  readonly topics: readonly QuestionId[];
}

export interface ConfirmedChange {
  readonly clauseId: "refund.window";
  readonly previousDays: number;
  readonly currentDays: number;
  readonly previous: Evidence;
  readonly current: Evidence;
}

export interface ClauseReport {
  readonly schemaVersion: typeof REPORT_SCHEMA_VERSION;
  readonly rulesVersion: typeof RULES_VERSION;
  readonly simulated: true;
  readonly publisherName: "Atelier Lumen";
  readonly domain: "atelier-lumen.example";
  readonly slug: "atelier-lumen";
  readonly market: "FR";
  readonly offerId: OfferId;
  readonly analyzedAt: string;
  readonly language: ReadingLanguage;
  readonly documents: readonly DocumentCoverage[];
  readonly answers: readonly BuiltAnswer[];
  readonly changes: readonly ConfirmedChange[];
  readonly warningKeys: readonly string[];
}

export const INTENT_QUESTIONS: Record<ReadingIntent, readonly QuestionId[]> = {
  pay: ["price", "renewal", "refund"],
  data: [
    "data-collected",
    "recipients",
    "ai-training",
    "sensitive-data",
    "content-rights",
  ],
  leave: ["close-account", "contact"],
};

const UNRESOLVED: ReadonlySet<AnswerState> = new Set([
  "conflicting",
  "not_found_in_reviewed_documents",
  "insufficient_evidence",
  "unavailable",
]);

const DECISION: ReadonlySet<QuestionId> = new Set([
  "price",
  "renewal",
  "refund",
  "ai-training",
  "close-account",
]);

export const WATCH_DOCUMENT_IDS = [
  "pricing",
  "terms",
  "privacy",
  "help",
] as const;
export type WatchDocumentId = (typeof WATCH_DOCUMENT_IDS)[number];

export function parseWatchSelection(raw: unknown): WatchDocumentId[] {
  if (typeof raw !== "string" || !raw || raw.length > 80) return [];
  const ids = raw.split(",");
  if (
    ids.length > WATCH_DOCUMENT_IDS.length ||
    !ids.every((id): id is WatchDocumentId =>
      WATCH_DOCUMENT_IDS.some((item) => item === id),
    )
  ) {
    return [];
  }
  return [...new Set(ids)];
}

export function isOfferId(value: string): value is OfferId {
  return READING_OFFERS.some((offer) => offer === value);
}

export function isReadingIntent(value: string): value is ReadingIntent {
  return READING_INTENTS.some((intent) => intent === value);
}

export function isQuestionId(value: string): value is QuestionId {
  return QUESTION_IDS.some((question) => question === value);
}

export function visibleQuestionIds(
  intent: ReadingIntent | null,
  answers: readonly BuiltAnswer[],
): QuestionId[] {
  const unresolved = new Set(
    answers
      .filter((answer) => UNRESOLVED.has(answer.state))
      .map((a) => a.questionId),
  );
  if (!intent) return [...QUESTION_IDS];
  return QUESTION_IDS.filter(
    (id) => INTENT_QUESTIONS[intent].includes(id) || unresolved.has(id),
  );
}

export function takeaways(
  answers: readonly BuiltAnswer[],
  intent: ReadingIntent | null = null,
): BuiltAnswer[] {
  return answers
    .filter(
      (answer) =>
        (!intent || INTENT_QUESTIONS[intent].includes(answer.questionId)) &&
        answer.importance === "decision" &&
        answer.presentation === "conclusion" &&
        (answer.state === "documented" ||
          answer.state === "conditional" ||
          answer.state === "conflicting"),
    )
    .slice(0, 3);
}

interface IndexedSentence {
  readonly text: string;
  readonly start: number;
  readonly end: number;
  readonly section: string;
  readonly before: string;
  readonly after: string;
  readonly offers: readonly OfferId[];
}

function indexDocument(text: string): IndexedSentence[] {
  const rows: { line: string; start: number; end: number }[] = [];
  let cursor = 0;
  const parts = text.split("\n");
  parts.forEach((line, index) => {
    rows.push({ line, start: cursor, end: cursor + line.length });
    cursor += line.length + (index === parts.length - 1 ? 0 : 1);
  });
  const sections: {
    line: string;
    start: number;
    end: number;
    section: string;
  }[] = [];
  let section = "";
  for (const row of rows) {
    if (row.line.startsWith("Section ")) {
      section = row.line.slice("Section ".length);
      continue;
    }
    if (row.line.trim()) sections.push({ ...row, section });
  }
  return sections.map((row, index) => {
    const inSection = sections.filter((item) => item.section === row.section);
    const named = new Set<OfferId>();
    for (const item of inSection) {
      if (
        item.line.includes("Lumen Studio") ||
        item.section.includes("Lumen Studio")
      )
        named.add("lumen-studio");
      if (
        item.line.includes("Lumen Plus") ||
        item.section.includes("Lumen Plus")
      )
        named.add("lumen-plus");
    }
    const own = new Set<OfferId>();
    if (
      row.line.includes("Lumen Studio") ||
      row.section.includes("Lumen Studio")
    )
      own.add("lumen-studio");
    if (row.line.includes("Lumen Plus") || row.section.includes("Lumen Plus"))
      own.add("lumen-plus");
    const offers =
      own.size > 0
        ? [...own]
        : named.size === 1
          ? [...named]
          : [...READING_OFFERS];
    return {
      text: row.line,
      start: row.start,
      end: row.end,
      section: row.section,
      before: sections[index - 1]?.line ?? "",
      after: sections[index + 1]?.line ?? "",
      offers,
    };
  });
}

function cite(
  doc: ReadingDocument,
  sentence: IndexedSentence,
  clauseId: string,
): Evidence {
  const excerpt = doc.normalizedText.slice(sentence.start, sentence.end);
  if (excerpt !== sentence.text) {
    throw new Error(`Offset drift in ${doc.versionId}`);
  }
  return {
    clauseId,
    versionId: doc.versionId,
    sha256: doc.sha256,
    canonicalUrl: doc.canonicalUrl,
    section: sentence.section,
    language: doc.language,
    observedAt: doc.observedAt,
    excerpt,
    start: sentence.start,
    end: sentence.end,
    offsetUnit: OFFSET_UNIT,
    contextBefore: sentence.before,
    contextAfter: sentence.after,
    documentTitle: doc.title,
  };
}

export function evidenceMatches(
  document: Pick<ReadingDocument, "versionId" | "sha256" | "normalizedText">,
  evidence: Pick<
    Evidence,
    "versionId" | "sha256" | "start" | "end" | "excerpt" | "offsetUnit"
  >,
): boolean {
  if (evidence.offsetUnit !== OFFSET_UNIT) return false;
  if (evidence.versionId !== document.versionId) return false;
  if (evidence.sha256 !== document.sha256) return false;
  if (
    !Number.isInteger(evidence.start) ||
    !Number.isInteger(evidence.end) ||
    evidence.start < 0 ||
    evidence.end > document.normalizedText.length ||
    evidence.start >= evidence.end
  ) {
    return false;
  }
  return (
    document.normalizedText.slice(evidence.start, evidence.end) ===
    evidence.excerpt
  );
}

export function claimIsSupported(
  polarity:
    | "supported_by_excerpt"
    | "refund_unconditional"
    | "monthly_payment"
    | "trains_by_default"
    | "collects_precise_location",
  evidences: readonly Pick<Evidence, "excerpt">[],
  amount?: string,
): boolean {
  if (!evidences.length || evidences.some((item) => !item.excerpt))
    return false;
  // An exact excerpt can support a quotation. It cannot, by itself, prove
  // a broader interpretation or establish the absence of an exception.
  if (polarity !== "supported_by_excerpt") return false;
  if (amount === undefined) return true;
  return evidences.some(({ excerpt }) =>
    [
      ...excerpt.matchAll(
        /(?<![\d.,])\d+(?:[ \u00a0\u202f]\d{3})*(?:[.,]\d+)?/gu,
      ),
    ].some(([value]) => value.replace(/\s/gu, "") === amount),
  );
}

const DraftSchema = z.object({
  polarity: z.enum([
    "supported_by_excerpt",
    "refund_unconditional",
    "monthly_payment",
    "trains_by_default",
    "collects_precise_location",
  ]),
  amount: z.string().regex(/^\d+$/).optional(),
  evidence: z
    .array(
      z.object({
        versionId: z.string().min(1),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        start: z.number().int(),
        end: z.number().int(),
        excerpt: z.string().min(1).max(500),
      }),
    )
    .min(1)
    .max(4),
});

/** A model may only restate a claim that the cited span still supports. */
export function acceptModelDraft(
  draft: unknown,
  documents: readonly ReadingDocument[],
): { ok: true } | { ok: false; reason: string } {
  const parsed = DraftSchema.safeParse(draft);
  if (!parsed.success) return { ok: false, reason: "invalid_shape" };
  for (const item of parsed.data.evidence) {
    const document = documents.find((doc) => doc.versionId === item.versionId);
    if (!document || document.quality !== "complete_capture") {
      return { ok: false, reason: "unknown_version" };
    }
    if (
      !evidenceMatches(document, {
        ...item,
        offsetUnit: OFFSET_UNIT,
      })
    ) {
      return { ok: false, reason: "citation_mismatch" };
    }
  }
  if (
    !claimIsSupported(
      parsed.data.polarity,
      parsed.data.evidence,
      parsed.data.amount,
    )
  ) {
    return { ok: false, reason: "unsupported_polarity" };
  }
  return { ok: true };
}

export function officialHttpsLink(raw: string): string | null {
  try {
    const url = validateAndNormalizePublicUrl(raw);
    if (
      url.hostname !== "atelier-lumen.example" &&
      !url.hostname.endsWith(".atelier-lumen.example")
    ) {
      return null;
    }
    return url.canonicalUrl;
  } catch {
    return null;
  }
}

export function watchedSourceWouldNotify(
  watchedUrls: readonly string[],
  changedUrl: string,
): boolean {
  let changed: string;
  try {
    changed = validateAndNormalizePublicUrl(changedUrl).canonicalUrl;
  } catch {
    return false;
  }
  return watchedUrls.some((url) => {
    try {
      return validateAndNormalizePublicUrl(url).canonicalUrl === changed;
    } catch {
      return false;
    }
  });
}

function useOf(doc: ReadingDocument, now: Date): CaptureUse {
  if (
    doc.quality === "complete_capture" &&
    doc.usableUntil &&
    Date.parse(doc.usableUntil) <= now.getTime()
  ) {
    return "expired";
  }
  return doc.quality;
}

interface Prepared {
  readonly current: Map<
    string,
    { doc: ReadingDocument; sentences: IndexedSentence[] }
  >;
  readonly previous: Map<
    string,
    { doc: ReadingDocument; sentences: IndexedSentence[] }
  >;
  readonly coverage: DocumentCoverage[];
  readonly warnings: string[];
}

function prepare(
  documents: readonly ReadingDocument[],
  language: ReadingLanguage,
  now: Date,
): Prepared {
  const coverage: DocumentCoverage[] = [];
  const warnings = new Set<string>();
  const current = new Map<
    string,
    { doc: ReadingDocument; sentences: IndexedSentence[] }
  >();
  const previous = new Map<
    string,
    { doc: ReadingDocument; sentences: IndexedSentence[] }
  >();
  const ids = [...new Set(documents.map((doc) => doc.logicalId))];
  for (const logicalId of ids) {
    const mine = documents
      .filter((doc) => doc.logicalId === logicalId && doc.language === language)
      .sort(
        (a, b) =>
          a.observedAt.localeCompare(b.observedAt) ||
          a.versionId.localeCompare(b.versionId),
      );
    const others = documents.filter(
      (doc) => doc.logicalId === logicalId && doc.language !== language,
    );
    for (const doc of others) {
      coverage.push({
        versionId: doc.versionId,
        logicalId,
        title: doc.title,
        canonicalUrl: doc.canonicalUrl,
        language: doc.language,
        observedAt: doc.observedAt,
        quality: useOf(doc, now),
        role: "other_language",
        topics: doc.topics,
      });
    }
    if (others.length) warnings.add("other_language_available");
    if (!mine.length) continue;
    const latest = mine[mine.length - 1];
    if (!latest) continue;
    const quality = useOf(latest, now);
    const usable = quality === "complete_capture";
    coverage.push({
      versionId: latest.versionId,
      logicalId,
      title: latest.title,
      canonicalUrl: latest.canonicalUrl,
      language,
      observedAt: latest.observedAt,
      quality,
      role: usable ? "current" : "excluded",
      topics: latest.topics,
    });
    if (!usable) {
      warnings.add(
        quality === "paused"
          ? "paused_source"
          : quality === "partial_capture"
            ? "partial_source"
            : quality === "expired"
              ? "expired_source"
              : quality === "access_restricted"
                ? "restricted_source"
                : "unavailable_source",
      );
      continue;
    }
    current.set(logicalId, {
      doc: latest,
      sentences: indexDocument(latest.normalizedText),
    });
    const earlier = [...mine]
      .reverse()
      .slice(1)
      .find((doc) => useOf(doc, now) === "complete_capture");
    if (earlier) {
      coverage.push({
        versionId: earlier.versionId,
        logicalId,
        title: earlier.title,
        canonicalUrl: earlier.canonicalUrl,
        language,
        observedAt: earlier.observedAt,
        quality: "complete_capture",
        role: "earlier_version",
        topics: earlier.topics,
      });
      previous.set(logicalId, {
        doc: earlier,
        sentences: indexDocument(earlier.normalizedText),
      });
    }
  }
  warnings.add("simulated_publisher");
  warnings.add("not_legal_advice");
  warnings.add("territory_is_document_scope");
  return { current, previous, coverage, warnings: [...warnings] };
}

function matches(
  prepared: Prepared,
  pattern: RegExp,
  offerId: OfferId,
): { doc: ReadingDocument; sentence: IndexedSentence }[] {
  const found: { doc: ReadingDocument; sentence: IndexedSentence }[] = [];
  for (const entry of prepared.current.values()) {
    for (const sentence of entry.sentences) {
      if (!sentence.offers.includes(offerId)) continue;
      if (pattern.test(sentence.text)) found.push({ doc: entry.doc, sentence });
    }
  }
  return found;
}

function one(
  prepared: Prepared,
  pattern: RegExp,
  offerId: OfferId,
): { doc: ReadingDocument; sentence: IndexedSentence } | null {
  const found = matches(prepared, pattern, offerId);
  const texts = new Set(found.map((item) => item.sentence.text));
  if (texts.size !== 1) return null;
  return found[0] ?? null;
}

function blocked(
  prepared: Prepared,
  question: QuestionId,
): "unavailable" | "insufficient_evidence" | null {
  const excluded = prepared.coverage.filter(
    (item) =>
      item.role === "excluded" &&
      item.language ===
        prepared.coverage.find((doc) => doc.role === "current")?.language &&
      item.topics.includes(question),
  );
  // Language of the reading is the language of current docs; excluded rows above
  // were built only for the requested language in `prepare`.
  const relevant = prepared.coverage.filter(
    (item) => item.role === "excluded" && item.topics.includes(question),
  );
  if (!relevant.length && !excluded.length) return null;
  const rows = relevant.length ? relevant : excluded;
  if (
    rows.some(
      (item) =>
        item.quality === "partial_capture" || item.quality === "expired",
    )
  ) {
    return "insufficient_evidence";
  }
  return "unavailable";
}

function answer(base: Omit<BuiltAnswer, "importance">): BuiltAnswer {
  return {
    ...base,
    importance: DECISION.has(base.questionId) ? "decision" : "context",
  };
}

function empty(
  questionId: QuestionId,
  state: AnswerState,
  clauseId: string,
  gapKeys: readonly string[] = [],
): BuiltAnswer {
  return answer({
    questionId,
    state,
    presentation: "conclusion",
    clauseId,
    conditionKeys: [],
    gapKeys,
    evidence: [],
  });
}

const FR = {
  display: /^L’offre (.+) est affichée à (\d+) ([€$]) par mois\.$/u,
  once: /^L’offre (.+) est débitée en une fois à hauteur de (\d+) € par an\.$/u,
  monthly:
    /^L’offre (.+) est débitée chaque mois à hauteur de (\d+) ([€$])\.$/u,
  notMonthly:
    /^Cette présentation mensuelle n’est pas une option de paiement mensuel\.$/u,
  trial:
    /^Une période d’essai de 7 jours peut précéder le premier prélèvement de 120 €\.$/u,
  trialNotRefund:
    /^La fin de l’essai n’est pas une date limite de remboursement\.$/u,
  storeBill:
    /^Un achat de Lumen Plus effectué via l’Apple App Store ou Google Play est facturé par la boutique\.$/u,
  storeRefund:
    /^Le remboursement d’un achat en boutique suit les règles de la boutique, et non les règles du site web\.$/u,
  renew:
    /^L’abonnement Lumen Plus se renouvelle automatiquement à la fin de chaque période annuelle\.$/u,
  cancel:
    /^Vous pouvez annuler le renouvellement à tout moment avant la date de reconduction depuis votre compte sur le site web\.$/u,
  cancelNoRefund:
    /^Annuler le renouvellement n’ouvre pas droit à un remboursement des sommes déjà payées\.$/u,
  refund:
    /^Vous pouvez demander un remboursement dans les (\d+) jours suivant le paiement seulement si le service n’a pas été utilisé\.$/u,
  refundNone:
    /^Passé ce délai, ou si le service a été utilisé, aucun remboursement n’est dû pour l’offre Lumen Plus\.$/u,
  storeDeadline:
    /^Le remboursement d’un achat en boutique suit les règles de la boutique, et non ce délai de (\d+) jours\.$/u,
  helpRefund:
    /^Le centre d’aide indique un remboursement sous (\d+) jours pour l’offre Lumen Plus, même si le service a été utilisé\.$/u,
  emailData:
    /^Atelier Lumen collecte l’adresse électronique du compte, obligatoire pour créer le compte, afin de fournir le service et d’envoyer les factures\.$/u,
  contentData:
    /^Atelier Lumen collecte le contenu que vous enregistrez, facultatif, afin de l’afficher dans votre espace\.$/u,
  payee:
    /^Atelier Lumen transmet les paiements au prestataire de paiement déclaré Lumen Pay\.$/u,
  noAds:
    /^Atelier Lumen ne vend pas vos données à des partenaires publicitaires\.$/u,
  assistant: /^L’assistant Lumen répond à vos questions dans le produit\.$/u,
  assistantNotTraining:
    /^L’utilisation de cet assistant n’autorise pas Atelier Lumen à entraîner des modèles sur vos contenus\.$/u,
  trainingDefault:
    /^Atelier Lumen n’utilise pas vos contenus pour entraîner des modèles, sauf si vous activez l’option facultative Améliorer Lumen\.$/u,
  enterpriseOff:
    /^Les comptes Entreprise ne peuvent pas activer cette option\.$/u,
  trainingOptIn:
    /^Si vous activez l’option facultative Améliorer Lumen, les contenus du compte personnel peuvent servir à entraîner des modèles\.$/u,
  enterpriseExcluded: /^Les comptes Entreprise sont exclus de cette option\.$/u,
  noLocation: /^Atelier Lumen ne collecte pas votre localisation précise\.$/u,
  noBiometric: /^Atelier Lumen ne collecte pas de données biométriques\.$/u,
  identity:
    /^Si vous joignez une pièce d’identité à une demande d’assistance, ce document est utilisé uniquement pour vérifier la demande puis supprimé sous 30 jours\.$/u,
  keepRights:
    /^Vous conservez vos droits sur les textes et images que vous créez\.$/u,
  licence:
    /^Vous accordez à Atelier Lumen une licence limitée pour héberger et afficher ces créations tant que votre compte existe\.$/u,
  licenceEnds:
    /^Cette licence prend fin lorsque le compte est supprimé, sous réserve des sauvegardes résiduelles de 30 jours\.$/u,
  cancelAccount: /^Annuler l’abonnement laisse le compte ouvert\.$/u,
  deleteAccount:
    /^Vous pouvez demander la suppression du compte depuis la page Compte\.$/u,
  invoices:
    /^Après la suppression du compte, Atelier Lumen conserve les factures pendant 5 ans\.$/u,
  backups:
    /^La suppression du compte n’efface pas immédiatement les sauvegardes, qui peuvent rester jusqu’à 30 jours\.$/u,
  email:
    /^Pour une demande relative à votre compte, écrivez à support@atelier-lumen\.example\.$/u,
  helpUrl:
    /^La page d’aide officielle est (https:\/\/atelier-lumen\.example\/fr\/help)\.$/u,
} as const;

const EN = {
  display: /^The (.+) offer is displayed at (\d+) (EUR|USD) per month\.$/,
  once: /^The (.+) offer is charged once at (\d+) (EUR|USD) per year\.$/,
  monthly: /^The (.+) offer is charged every month at (\d+) (EUR|USD)\.$/,
  notMonthly: /^This monthly presentation is not a monthly payment option\.$/,
  trial: /^A 7-day trial may precede the first charge of 120 EUR\.$/,
  trialNotRefund: /^The end of the trial is not a refund deadline\.$/,
  storeBill:
    /^A Lumen Plus purchase made through the Apple App Store or Google Play is billed by the store\.$/,
  storeRefund:
    /^A store purchase refund follows the store's rules, not the website rules\.$/,
  renew:
    /^The Lumen Plus subscription renews automatically at the end of each annual period\.$/,
  cancel:
    /^You can cancel renewal at any time before the renewal date from your account on the website\.$/,
  cancelNoRefund:
    /^Cancelling renewal does not create a right to a refund of amounts already paid\.$/,
  refund:
    /^You can request a refund within (\d+) days of payment only if the service has not been used\.$/,
  refundNone:
    /^After that deadline, or if the service has been used, no refund is due for the Lumen Plus offer\.$/,
  storeDeadline:
    /^A store purchase refund follows the store's rules, not this (\d+)-day deadline\.$/,
  helpRefund:
    /^The help centre states a refund within (\d+) days for the Lumen Plus offer, even if the service has been used\.$/,
  emailData:
    /^Atelier Lumen collects the account email address, required to create the account, in order to provide the service and send invoices\.$/,
  contentData:
    /^Atelier Lumen collects content you save, optional, in order to display it in your space\.$/,
  payee:
    /^Atelier Lumen sends payments to the declared payment provider Lumen Pay\.$/,
  noAds: /^Atelier Lumen does not sell your data to advertising partners\.$/,
  assistant: /^The Lumen assistant answers your questions in the product\.$/,
  assistantNotTraining:
    /^Using this assistant does not allow Atelier Lumen to train models on your content\.$/,
  trainingDefault:
    /^Atelier Lumen does not use your content to train models, unless you turn on the optional Improve Lumen setting\.$/,
  enterpriseOff: /^Enterprise accounts cannot turn on this setting\.$/,
  trainingOptIn:
    /^If you turn on the optional Improve Lumen setting, personal-account content may be used to train models\.$/,
  enterpriseExcluded: /^Enterprise accounts are excluded from this setting\.$/,
  noLocation: /^Atelier Lumen does not collect your precise location\.$/,
  noBiometric: /^Atelier Lumen does not collect biometric data\.$/,
  identity:
    /^If you attach an identity document to a support request, that document is used only to check the request and then deleted within 30 days\.$/,
  keepRights: /^You keep your rights over the texts and images you create\.$/,
  licence:
    /^You grant Atelier Lumen a limited licence to host and display those creations while your account exists\.$/,
  licenceEnds:
    /^This licence ends when the account is deleted, subject to residual backups of 30 days\.$/,
  cancelAccount: /^Cancelling the subscription leaves the account open\.$/,
  deleteAccount: /^You can request account deletion from the Account page\.$/,
  invoices:
    /^After account deletion, Atelier Lumen keeps invoices for 5 years\.$/,
  backups:
    /^Account deletion does not immediately erase backups, which may remain for up to 30 days\.$/,
  email: /^For an account request, write to support@atelier-lumen\.example\.$/,
  helpUrl:
    /^The official help page is (https:\/\/atelier-lumen\.example\/en\/help)\.$/,
} as const;

function patterns(language: ReadingLanguage) {
  return language === "fr" ? FR : EN;
}

function currencyOf(symbol: string): "EUR" | "USD" {
  return symbol === "$" || symbol === "USD" ? "USD" : "EUR";
}

function offerName(id: OfferId): string {
  return id === "lumen-plus" ? "Lumen Plus" : "Lumen Studio";
}

function buildPrice(
  prepared: Prepared,
  offerId: OfferId,
  language: ReadingLanguage,
): BuiltAnswer {
  const rule = patterns(language);
  const hold = blocked(prepared, "price");
  const displays = matches(prepared, rule.display, offerId).filter((item) =>
    item.sentence.text.includes(offerName(offerId)),
  );
  const annual = matches(prepared, rule.once, offerId).filter((item) =>
    item.sentence.text.includes(offerName(offerId)),
  );
  const monthly = matches(prepared, rule.monthly, offerId).filter((item) =>
    item.sentence.text.includes(offerName(offerId)),
  );
  const evidence = [...displays, ...annual, ...monthly].map((item) =>
    cite(item.doc, item.sentence, "price.billing"),
  );
  if (displays.length !== 1 || annual.length + monthly.length !== 1) {
    if (hold)
      return {
        ...empty("price", hold, "price.billing"),
        evidence,
        presentation: evidence.length ? "passages_only" : "conclusion",
      };
    if (displays.length + annual.length + monthly.length > 1) {
      return answer({
        questionId: "price",
        state: "conflicting",
        presentation: "conclusion",
        clauseId: "price.billing",
        conditionKeys: [],
        gapKeys: [],
        evidence,
      });
    }
    return empty("price", "not_found_in_reviewed_documents", "price.billing", [
      "reviewed_corpus_only",
    ]);
  }
  const shown = displays[0];
  const billed = annual[0] ?? monthly[0];
  if (!shown || !billed)
    return empty("price", "insufficient_evidence", "price.billing");
  const displayMatch = rule.display.exec(shown.sentence.text);
  const billedMatch = (annual[0] ? rule.once : rule.monthly).exec(
    billed.sentence.text,
  );
  if (!displayMatch || !billedMatch)
    return empty("price", "insufficient_evidence", "price.billing");
  const displayCurrency = currencyOf(displayMatch[3] ?? "");
  const billedCurrency = currencyOf(
    annual[0] ? "EUR" : (billedMatch[3] ?? displayMatch[3] ?? ""),
  );
  if (language === "en") {
    const onceMatch = annual[0] ? rule.once.exec(billed.sentence.text) : null;
    const monthMatch = monthly[0]
      ? rule.monthly.exec(billed.sentence.text)
      : null;
    const amount = (onceMatch ?? monthMatch)?.[2];
    const code = (onceMatch ?? monthMatch)?.[3];
    if (!amount || !code || !displayMatch[2]) {
      return empty("price", "insufficient_evidence", "price.billing");
    }
    return finishPrice(prepared, offerId, language, shown, billed, {
      displayed: {
        amount: displayMatch[2],
        currency: currencyOf(displayMatch[3] ?? ""),
        period: "month",
        cadence: "each_period",
      },
      billed: {
        amount,
        currency: currencyOf(code),
        period: annual[0] ? "year" : "month",
        cadence: annual[0] ? "once" : "each_period",
      },
    });
  }
  if (!displayMatch[2] || !billedMatch[2]) {
    return empty("price", "insufficient_evidence", "price.billing");
  }
  return finishPrice(prepared, offerId, language, shown, billed, {
    displayed: {
      amount: displayMatch[2],
      currency: displayCurrency,
      period: "month",
      cadence: "each_period",
    },
    billed: {
      amount: billedMatch[2],
      currency: annual[0] ? "EUR" : billedCurrency,
      period: annual[0] ? "year" : "month",
      cadence: annual[0] ? "once" : "each_period",
    },
  });
}

function finishPrice(
  prepared: Prepared,
  offerId: OfferId,
  language: ReadingLanguage,
  shown: { doc: ReadingDocument; sentence: IndexedSentence },
  billed: { doc: ReadingDocument; sentence: IndexedSentence },
  money: { displayed: Money; billed: Money },
): BuiltAnswer {
  const rule = patterns(language);
  const notMonthly = one(prepared, rule.notMonthly, offerId);
  const conditions: string[] = [];
  const evidence = [
    cite(shown.doc, shown.sentence, "price.display"),
    cite(billed.doc, billed.sentence, "price.billed"),
  ];
  if (
    money.displayed.period === "month" &&
    money.billed.cadence === "once" &&
    money.billed.period === "year"
  ) {
    if (!notMonthly)
      return empty("price", "insufficient_evidence", "price.billing", []);
    evidence.push(
      cite(notMonthly.doc, notMonthly.sentence, "price.not_monthly_option"),
    );
  }
  if (money.displayed.currency !== money.billed.currency) {
    return answer({
      questionId: "price",
      state: "conflicting",
      presentation: "conclusion",
      clauseId: "price.billing",
      conditionKeys: [],
      gapKeys: [],
      evidence,
    });
  }
  const trial = one(prepared, rule.trial, offerId);
  const trialNote = one(prepared, rule.trialNotRefund, offerId);
  const store = one(prepared, rule.storeBill, offerId);
  if (trial && trialNote) {
    conditions.push("trial_is_not_refund_deadline");
    evidence.push(
      cite(trial.doc, trial.sentence, "price.trial"),
      cite(trialNote.doc, trialNote.sentence, "price.trial_not_refund"),
    );
  }
  if (store) {
    conditions.push("store_billed_by_store");
    evidence.push(cite(store.doc, store.sentence, "price.store"));
  }
  const value: PriceValue = {
    kind: "price",
    displayed: money.displayed,
    billed: money.billed,
    monthlyDisplayIsPaymentOption: false,
  };
  if (
    money.billed.cadence === "each_period" &&
    money.billed.period === "month"
  ) {
    return answer({
      questionId: "price",
      state: conditions.length ? "conditional" : "documented",
      presentation: "conclusion",
      clauseId: "price.billing",
      value: { ...value, monthlyDisplayIsPaymentOption: true },
      conditionKeys: conditions,
      gapKeys: [],
      evidence,
    });
  }
  return answer({
    questionId: "price",
    state: conditions.length ? "conditional" : "documented",
    presentation: "conclusion",
    clauseId: "price.billing",
    value,
    conditionKeys: conditions,
    gapKeys: [],
    evidence,
  });
}

function requirePair(
  prepared: Prepared,
  offerId: OfferId,
  question: QuestionId,
  clauseId: string,
  specs: readonly { pattern: RegExp; clauseId: string; condition?: string }[],
  value: AnswerValue,
  extraGaps: readonly string[] = [],
): BuiltAnswer {
  const hold = blocked(prepared, question);
  const found = specs.map((spec) => ({
    spec,
    hit: one(prepared, spec.pattern, offerId),
  }));
  const evidence = found.flatMap((item) =>
    item.hit ? [cite(item.hit.doc, item.hit.sentence, item.spec.clauseId)] : [],
  );
  if (found.some((item) => !item.hit)) {
    if (hold) {
      return answer({
        questionId: question,
        state: hold,
        presentation: evidence.length ? "passages_only" : "conclusion",
        clauseId,
        conditionKeys: [],
        gapKeys: [],
        evidence,
      });
    }
    return empty(question, "not_found_in_reviewed_documents", clauseId, [
      "reviewed_corpus_only",
    ]);
  }
  if (hold && (question === "sensitive-data" || question === "refund")) {
    return answer({
      questionId: question,
      state: hold,
      presentation: "passages_only",
      clauseId,
      conditionKeys: [],
      gapKeys: [],
      evidence,
    });
  }
  return answer({
    questionId: question,
    state:
      found.some((item) => item.spec.condition) || extraGaps.length
        ? "conditional"
        : "documented",
    presentation: "conclusion",
    clauseId,
    value,
    conditionKeys: found.flatMap((item) =>
      item.spec.condition ? [item.spec.condition] : [],
    ),
    gapKeys: extraGaps,
    evidence,
  });
}

function buildRefund(
  prepared: Prepared,
  offerId: OfferId,
  language: ReadingLanguage,
): BuiltAnswer {
  const rule = patterns(language);
  if (offerId !== "lumen-plus") {
    return empty("refund", "not_found_in_reviewed_documents", "refund.window", [
      "reviewed_corpus_only",
    ]);
  }
  const hold = blocked(prepared, "refund");
  const window = one(prepared, rule.refund, offerId);
  const help = one(prepared, rule.helpRefund, offerId);
  const none = one(prepared, rule.refundNone, offerId);
  const noRight = one(prepared, rule.cancelNoRefund, offerId);
  const store = one(prepared, rule.storeDeadline, offerId);
  const evidence = [window, help, none, noRight, store].flatMap(
    (item, index) =>
      item
        ? [
            cite(
              item.doc,
              item.sentence,
              [
                "refund.window",
                "refund.help",
                "refund.used",
                "refund.cancel",
                "refund.store",
              ][index] ?? "refund.window",
            ),
          ]
        : [],
  );
  if (hold && !help) {
    return answer({
      questionId: "refund",
      state: hold,
      presentation: evidence.length ? "passages_only" : "conclusion",
      clauseId: "refund.window",
      conditionKeys: [],
      gapKeys: [],
      evidence,
    });
  }
  const days = window
    ? Number(rule.refund.exec(window.sentence.text)?.[1])
    : NaN;
  const helpDays = help
    ? Number(rule.helpRefund.exec(help.sentence.text)?.[1])
    : NaN;
  if (window && help && none && (days !== helpDays || helpDays > 0)) {
    return answer({
      questionId: "refund",
      state: "conflicting",
      presentation: "conclusion",
      clauseId: "refund.window",
      conditionKeys: [
        "cancellation_is_not_a_refund",
        "store_refund_follows_store",
        "trial_is_not_refund_deadline",
      ].filter((key) =>
        key === "cancellation_is_not_a_refund"
          ? noRight
          : key === "store_refund_follows_store"
            ? store
            : true,
      ),
      gapKeys: [],
      evidence,
    });
  }
  if (!window || !none || !Number.isInteger(days)) {
    return empty("refund", "not_found_in_reviewed_documents", "refund.window", [
      "reviewed_corpus_only",
    ]);
  }
  return answer({
    questionId: "refund",
    state: "conditional",
    presentation: "conclusion",
    clauseId: "refund.window",
    value: {
      kind: "refund",
      days,
      onlyIfUnused: true,
      usedMeansNoRefund: true,
    },
    conditionKeys: [
      "cancellation_is_not_a_refund",
      "store_refund_follows_store",
    ],
    gapKeys: [],
    evidence,
  });
}

function refundChange(
  prepared: Prepared,
  offerId: OfferId,
  language: ReadingLanguage,
): ConfirmedChange | null {
  if (offerId !== "lumen-plus") return null;
  const earlier = prepared.previous.get("terms");
  const current = prepared.current.get("terms");
  if (!earlier || !current) return null;
  const rule = patterns(language);
  const previousSentence = earlier.sentences.find(
    (sentence) =>
      sentence.offers.includes(offerId) && rule.refund.test(sentence.text),
  );
  const currentSentence = current.sentences.find(
    (sentence) =>
      sentence.offers.includes(offerId) && rule.refund.test(sentence.text),
  );
  if (!previousSentence || !currentSentence) return null;
  const previousDays = Number(rule.refund.exec(previousSentence.text)?.[1]);
  const currentDays = Number(rule.refund.exec(currentSentence.text)?.[1]);
  if (!Number.isInteger(previousDays) || !Number.isInteger(currentDays))
    return null;
  if (previousDays === currentDays) return null;
  return {
    clauseId: "refund.window",
    previousDays,
    currentDays,
    previous: cite(earlier.doc, previousSentence, "refund.window"),
    current: cite(current.doc, currentSentence, "refund.window"),
  };
}

export function buildClauseReport(input: {
  readonly documents: readonly ReadingDocument[];
  readonly offerId: OfferId;
  readonly language: ReadingLanguage;
  readonly now: Date;
}): ClauseReport {
  const prepared = prepare(input.documents, input.language, input.now);
  const rule = patterns(input.language);
  const renewal = requirePair(
    prepared,
    input.offerId,
    "renewal",
    "renewal.automatic",
    [
      { pattern: rule.renew, clauseId: "renewal.automatic" },
      {
        pattern: rule.cancel,
        clauseId: "renewal.cancel",
        condition: "cancel_before_renewal_date",
      },
      {
        pattern: rule.cancelNoRefund,
        clauseId: "renewal.not_refund",
        condition: "cancellation_is_not_a_refund",
      },
    ],
    {
      kind: "renewal",
      automatic: true,
      period: "year",
      cancellableBeforeRenewal: true,
      cancellationIsRefund: false,
    },
  );
  const scopedRenewal =
    input.offerId === "lumen-plus"
      ? renewal
      : empty(
          "renewal",
          "not_found_in_reviewed_documents",
          "renewal.automatic",
          ["reviewed_corpus_only"],
        );
  const helpUrl = one(prepared, rule.helpUrl, input.offerId);
  const href = helpUrl
    ? officialHttpsLink(rule.helpUrl.exec(helpUrl.sentence.text)?.[1] ?? "")
    : null;
  const contact = requirePair(
    prepared,
    input.offerId,
    "contact",
    "contact.channel",
    [
      { pattern: rule.email, clauseId: "contact.email" },
      { pattern: rule.helpUrl, clauseId: "contact.help" },
    ],
    {
      kind: "contact",
      email: "support@atelier-lumen.example",
      helpUrl: href ?? "",
    },
  );
  const contactAnswer =
    contact.value?.kind === "contact" && href
      ? {
          ...contact,
          actionHref: href,
          value: { ...contact.value, helpUrl: href },
        }
      : {
          ...contact,
          value: undefined,
          state: "insufficient_evidence" as const,
          presentation: "passages_only" as const,
        };
  const change = refundChange(prepared, input.offerId, input.language);
  const warningKeys = [...prepared.warnings];
  const refund = buildRefund(prepared, input.offerId, input.language);
  if (refund.state === "conflicting") warningKeys.push("sources_disagree");
  const answers: BuiltAnswer[] = [
    buildPrice(prepared, input.offerId, input.language),
    scopedRenewal,
    refund,
    requirePair(
      prepared,
      input.offerId,
      "data-collected",
      "data.collected",
      [
        { pattern: rule.emailData, clauseId: "data.email" },
        { pattern: rule.contentData, clauseId: "data.content" },
      ],
      {
        kind: "data",
        emailRequiredForAccountAndInvoices: true,
        savedContentOptionalForDisplay: true,
      },
    ),
    requirePair(
      prepared,
      input.offerId,
      "recipients",
      "data.recipients",
      [
        { pattern: rule.payee, clauseId: "data.payee" },
        { pattern: rule.noAds, clauseId: "data.no_ads" },
      ],
      {
        kind: "recipients",
        paymentProvider: "Lumen Pay",
        soldToAdvertisers: false,
      },
    ),
    requirePair(
      prepared,
      input.offerId,
      "ai-training",
      "ai.training",
      [
        { pattern: rule.assistant, clauseId: "ai.assistant" },
        {
          pattern: rule.assistantNotTraining,
          clauseId: "ai.assistant_not_training",
          condition: "assistant_is_not_training",
        },
        {
          pattern: rule.trainingDefault,
          clauseId: "ai.default",
          condition: "optional_improve_lumen",
        },
        { pattern: rule.enterpriseOff, clauseId: "ai.enterprise" },
        { pattern: rule.trainingOptIn, clauseId: "ai.opt_in" },
        {
          pattern: rule.enterpriseExcluded,
          clauseId: "ai.enterprise_privacy",
          condition: "enterprise_excluded",
        },
      ],
      {
        kind: "ai",
        assistantAnswersQuestions: true,
        assistantAuthorizesTraining: false,
        defaultTraining: "not_used",
        exception: "optional_improve_lumen",
        enterprise: "excluded",
      },
    ),
    requirePair(
      prepared,
      input.offerId,
      "sensitive-data",
      "data.sensitive",
      [
        { pattern: rule.noLocation, clauseId: "sensitive.location" },
        { pattern: rule.noBiometric, clauseId: "sensitive.biometrics" },
        {
          pattern: rule.identity,
          clauseId: "sensitive.identity",
          condition: "identity_document_support_only",
        },
      ],
      {
        kind: "data",
        emailRequiredForAccountAndInvoices: true,
        savedContentOptionalForDisplay: true,
      },
      ["contacts_not_specified"],
    ),
    requirePair(
      prepared,
      input.offerId,
      "content-rights",
      "rights.licence",
      [
        { pattern: rule.keepRights, clauseId: "rights.keep" },
        { pattern: rule.licence, clauseId: "rights.licence" },
        {
          pattern: rule.licenceEnds,
          clauseId: "rights.ends",
          condition: "residual_backups",
        },
      ],
      {
        kind: "rights",
        creatorKeepsRights: true,
        licenceWhileAccountExists: true,
        endsOnDeletionSubjectToBackups: true,
      },
    ),
    requirePair(
      prepared,
      input.offerId,
      "close-account",
      "account.close",
      [
        {
          pattern: rule.cancelAccount,
          clauseId: "account.cancel_keeps_open",
          condition: "cancel_is_not_deletion",
        },
        { pattern: rule.deleteAccount, clauseId: "account.delete" },
        {
          pattern: rule.invoices,
          clauseId: "account.invoices",
          condition: "invoices_kept_five_years",
        },
        {
          pattern: rule.backups,
          clauseId: "account.backups",
          condition: "backups_may_remain_30_days",
        },
      ],
      {
        kind: "close",
        cancelLeavesAccountOpen: true,
        deletionErasesBackupsImmediately: false,
        invoicesKeptYears: 5,
        backupsMayRemainDays: 30,
      },
    ),
    contactAnswer,
  ];
  // Sensitive data must not reuse the data-collected value.
  const sensitiveIndex = answers.findIndex(
    (item) => item.questionId === "sensitive-data",
  );
  const sensitive = answers[sensitiveIndex];
  if (sensitive?.value?.kind === "data") {
    answers[sensitiveIndex] = {
      ...sensitive,
      value: undefined,
      presentation: sensitive.presentation,
    };
  }
  if (
    sensitive &&
    sensitive.presentation === "conclusion" &&
    sensitive.value === undefined &&
    sensitive.state === "conditional"
  ) {
    answers[sensitiveIndex] = {
      ...sensitive,
      value: undefined,
      gapKeys: ["contacts_not_specified"],
    };
  }
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    rulesVersion: RULES_VERSION,
    simulated: true,
    publisherName: "Atelier Lumen",
    domain: "atelier-lumen.example",
    slug: "atelier-lumen",
    market: "FR",
    offerId: input.offerId,
    analyzedAt: input.now.toISOString(),
    language: input.language,
    documents: prepared.coverage,
    answers,
    changes: change ? [change] : [],
    warningKeys,
  };
}

export interface AnalysisCache {
  remember(
    visibility: "public" | "private",
    key: string,
    token: number,
    report: ClauseReport,
  ): { readonly stored: boolean; readonly report: ClauseReport };
  read(visibility: "public" | "private", key: string): ClauseReport | undefined;
}

export function createAnalysisCache(): AnalysisCache {
  const maps = {
    public: new Map<string, { token: number; report: ClauseReport }>(),
    private: new Map<string, { token: number; report: ClauseReport }>(),
  };
  return {
    remember(visibility, key, token, report) {
      if (visibility === "public" && key.startsWith("private|")) {
        throw new Error(
          "Refusing to store a private analysis in the public cache.",
        );
      }
      const existing = maps[visibility].get(key);
      if (existing && existing.token > token)
        return { stored: false, report: existing.report };
      maps[visibility].set(key, { token, report });
      return { stored: true, report };
    },
    read(visibility, key) {
      return maps[visibility].get(key)?.report;
    },
  };
}

export function analysisCacheKey(input: {
  readonly visibility: "public" | "private";
  readonly ownerId?: string;
  readonly offerId: OfferId;
  readonly language: ReadingLanguage;
  readonly documents: readonly Pick<
    ReadingDocument,
    "versionId" | "sha256" | "quality" | "usableUntil"
  >[];
}): string {
  if (input.visibility === "public" && input.ownerId) {
    throw new Error("A public cache key cannot carry an owner.");
  }
  const versions = [...input.documents]
    .sort((a, b) => a.versionId.localeCompare(b.versionId))
    .map(
      (doc) =>
        `${doc.versionId}:${doc.sha256}:${doc.quality}:${doc.usableUntil ?? ""}`,
    )
    .join(",");
  return [
    input.visibility,
    input.visibility === "private" ? (input.ownerId ?? "") : "",
    input.offerId,
    input.language,
    RULES_VERSION,
    versions,
  ].join("|");
}

export function withholdPausedCitations(
  report: ClauseReport,
  pausedUrls: readonly string[],
): ClauseReport {
  let paused: string[];
  try {
    paused = pausedUrls.map(
      (url) => validateAndNormalizePublicUrl(url).canonicalUrl,
    );
  } catch {
    return {
      ...report,
      warningKeys: [...report.warningKeys, "paused_source"],
      answers: report.answers.map((item) => ({
        ...item,
        state: "unavailable",
        presentation: "conclusion",
        value: undefined,
      })),
    };
  }
  const blockedUrls = new Set(paused);
  if (
    !report.documents.some((doc) => blockedUrls.has(doc.canonicalUrl)) &&
    !report.answers.some((item) =>
      item.evidence.some((ev) => blockedUrls.has(ev.canonicalUrl)),
    )
  ) {
    return report;
  }
  return {
    ...report,
    warningKeys: [...new Set([...report.warningKeys, "paused_source"])],
    answers: report.answers.map((item) => {
      if (!item.evidence.some((ev) => blockedUrls.has(ev.canonicalUrl)))
        return item;
      return {
        ...item,
        state: "unavailable",
        presentation: "conclusion",
        value: undefined,
        evidence: item.evidence.filter(
          (ev) => !blockedUrls.has(ev.canonicalUrl),
        ),
      };
    }),
    changes: report.changes.filter(
      (change) =>
        !blockedUrls.has(change.previous.canonicalUrl) &&
        !blockedUrls.has(change.current.canonicalUrl),
    ),
  };
}
