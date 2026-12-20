import { z } from "zod";
import type { DbQueryClient } from "@/db/pool";
import type {
  CompanyBrief,
  CompanyBriefPage,
  CompanyEvidence,
} from "@/domain/company-brief";
import { computeContentSha256, loadVerifiedFixture } from "@/fixtures/registry";
import { catalogueRegion } from "./before-you-agree";
import { conditionKind, unsafeClause } from "@/domain/legal-conditions";
import { sourceScope } from "@/domain/legal-sources";
import { shareablePolicy } from "@/domain/reading-library";
import { MODEL_TRAINING } from "@/domain/reading-questions";
import {
  appliesToCountry,
  countries,
  mentionedAreas,
  scopeSections,
} from "@/domain/reading-scope";
import { limitation, sentences } from "@/domain/supplied-reading";
import {
  belongsToDomain,
  publicDomain,
  UnsafeUrlError,
  validateAndNormalizePublicUrl,
} from "@/domain/url";

import type { Locale } from "@/i18n/messages";
import { atelierDocuments } from "./before-you-agree-corpus";

const limit = 12;
const maxChars = 512 * 1024;
function validUrl(raw: string, domain?: string) {
  try {
    const { hostname, canonicalUrl } = validateAndNormalizePublicUrl(raw);
    return (
      canonicalUrl === raw && (!domain || belongsToDomain(hostname, domain))
    );
  } catch (error) {
    if (error instanceof UnsafeUrlError) return false;
    throw error;
  }
}
const row = z.object({
  url: z.string(),
  title: z.string().max(512),
  text: z.string().min(1).max(maxChars),
  observedAt: z.date(),
  region: z.string().max(100).nullable(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/u),
});

// Read the public library only. The origin of a personal reading and
// the user's questions are deliberately absent from this query.
export async function loadCompanyPages(
  db: DbQueryClient,
  domain: string,
  urls: readonly string[],
): Promise<CompanyBriefPage[]> {
  if (!/^[a-z0-9.-]+$/u.test(domain) || !validUrl("https://" + domain + "/"))
    return [];
  const host = publicDomain(domain);
  const preferred = urls
    .filter((url) => validUrl(url, host) && shareablePolicy(url))
    .slice(0, limit);
  const result = await db.query(
    `WITH candidates AS (
      SELECT w.url,v.title,v.normalized_text AS text,v.captured_at,w.region,v.sha256,w.curated
      FROM library_watches w
      JOIN reading_versions v ON v.url_hash=w.url_hash AND v.sha256=w.content_hash
      JOIN reading_pages p ON p.url_hash=v.url_hash AND p.sha256=v.sha256 AND p.display_url=w.url
      WHERE w.rendered AND length(v.normalized_text) <= $3
        AND (split_part(w.url,'/',3)=$1 OR split_part(w.url,'/',3) LIKE '%.' || $1)
      UNION ALL
      SELECT s.canonical_url,s.document_title,d.normalized_text,d.captured_at,NULL,d.content_hash,false
      FROM shared_sources s
      JOIN LATERAL (
        SELECT normalized_text,captured_at,content_hash FROM document_snapshots
        WHERE shared_source_id=s.id AND content_hash=s.last_baseline_hash
          AND provenance IN ('context_dev_monitor','context_dev_scrape')
          AND quality='complete_capture' AND http_status=200
        ORDER BY captured_at DESC,id DESC LIMIT 1
      ) d ON true
      WHERE s.canonical_url=ANY($2::text[]) AND length(d.normalized_text)<=$3
    ), latest AS (
      SELECT DISTINCT ON (url) * FROM candidates ORDER BY url,captured_at DESC,curated DESC
    )
    SELECT url,title,text,captured_at AS "observedAt",region,sha256 FROM latest
    ORDER BY (url=ANY($2::text[])) DESC, curated DESC, captured_at DESC, url
    LIMIT $4`,
    [host, preferred, maxChars, limit],
  );
  return result.rows.flatMap((value) => {
    const parsed = row.safeParse(value);
    if (!parsed.success) return [];
    const { url, text, title, observedAt, sha256, region } = parsed.data;
    if (!validUrl(url, host) || !shareablePolicy(url)) return [];
    if (computeContentSha256(text) !== sha256) return [];
    return [
      {
        url,
        text,
        title,
        observedAt: observedAt.toISOString(),
        region: region ?? catalogueRegion(url),
      },
    ];
  });
}
export function demoCompanyPages(
  domain: string,
  locale: Locale,
): CompanyBriefPage[] {
  if (domain === "northstar-cloud.example") {
    const doc = loadVerifiedFixture("northstar-pricing-v2");
    return [
      {
        url: doc.sourceUrl,
        text: doc.content,
        title: "Pricing",
        observedAt: doc.observedAtUtc,
      },
    ];
  }
  if (domain !== "atelier-lumen.example") return [];
  return atelierDocuments()
    .filter(
      (doc) =>
        doc.language === locale &&
        doc.quality === "complete_capture" &&
        ["terms", "privacy", "pricing"].includes(doc.logicalId),
    )
    .map((doc) => ({
      url: doc.canonicalUrl,
      title: doc.title,
      text: doc.normalizedText,
      observedAt: doc.observedAt,
      region: doc.market,
    }));
}

const themes = [
  {
    id: "data",
    fr: "Collecte et utilisation des données",
    en: "Data collection and use",
    match:
      /\b(?:collect(?:s|ed|ons|e|ent)?|process(?:es|ed)?|recueill\w*|utilis(?:e|ent|ons)|trait(?:e|ent|ons)|use[ds]?)\b.{0,55}(?:donn[eé]es|informations?|adresse|contenu|localisation|biom[eé]tr|data|e-?mail|content|location|messages?|contacts?|files?|fichiers?)/iu,
  },
  {
    id: "sharing",
    fr: "Partage avec des tiers",
    en: "Sharing with third parties",
    match:
      /(?:partag(?:eons|e|ent|er)|transmet\w*|transf[eéè]r\w*|vend(?:ons|ent)?|communiqu\w*|shar(?:e[ds]?)|sell[s]?|disclos(?:e|es|ed)|send[s]?).{0,72}(?:donn[eé]es|information|tiers|prestataire|paiements?|partenaires?|data|partners?|third parties|provider|payments?|messages?|contacts?)|(?:data|information|données).{0,35}(?:shared with|disclosed to|partagées avec|transmises à)/iu,
  },
  {
    id: "ai",
    fr: "Entraînement de l’IA",
    en: "AI training",
    match: MODEL_TRAINING,
  },
  {
    id: "retention",
    fr: "Conservation et suppression",
    en: "Retention and deletion",
    match:
      /(?:\b(?:conserv(?:e|ons|ent|és?|ées?|er|ation)|supprim\p{L}*|suppression|effac\p{L}*|retains?|retained|keeps?|delet\w*|eras\w*|stock(?:ons|ent|e)|stor(?:ed|es?))\b.{0,42}\b(?:donn[eé]es|compte|sauvegardes?|factures?|informations?|fichiers?|messages?|data|account|backups?|invoices?|files?|\d+ (?:jours?|ans?|days?|years?))\b|(?:donn[eé]es|personal data|account|compte|backups?|messages?).{0,28}\b(?:conserv[eé]|supprim[eé]|effac[eé]|delet|retained|kept|eras)\w*)/iu,
  },
  {
    id: "export",
    fr: "Accès et export des données",
    en: "Data access and export",
    match:
      /(?:\b(?:you (?:can(?:not)?|may(?: not)?|have the right to)|your right to|the right to|users? (?:can|may)|vous (?:pouvez|avez le droit de)|le droit (?:de|d[’']))\s*(?:(?:request|demander)(?: that (?:we|[\p{L}]+))? )?(?:export\w*|download\w*|retrieve|télécharg\w*|récupér\w*|accéder à|access|obtenir une copie|request a copy)|(?:data portability|portabilité des données)).{0,65}(?:donn[eé]es|fichiers?|documents?|messages?|contenus?|rapports?|photos?|data|files?|reports?|information|content)/iu,
  },
  {
    id: "exit",
    fr: "Résiliation et renouvellement",
    en: "Cancellation and renewal",
    match:
      /(?:résili\w*|renouvel\w*|reconduction|renew\w*|(?:annul\w*|cancel\w*|clos\w*|ferm\w*|clôtur\w*|terminat\w*).{0,50}(?:abonnement|compte|account|subscription|plan))/iu,
  },
  {
    id: "appeal",
    fr: "Suspension et recours",
    en: "Suspension and appeals",
    match:
      /\b(?:suspension|suspend\w*|recours|contest\w*|appeal\w*|faire appel|réclamation\w*)\b/iu,
  },
  {
    id: "rights",
    fr: "Droits sur les contenus",
    en: "Content rights",
    match:
      /(?:licen[sc]e (?:to |sur |d[’']|de |limit|non[ -]|worldwide|royalty|exclus)|droits? sur|rights? (?:to|over)|propriété intellectuelle|intellectual property|ownership (?:of|over)).{0,110}\b(?:images?|contenu|content|textes?|créations?|creations?|files?|fichiers?|œuvres?|works?)\b/iu,
  },
  {
    id: "payment",
    fr: "Facturation et remboursement",
    en: "Billing and refunds",
    match:
      /(?:refunds? (?:are|will|can|may|within|of |is |for )|(?:request|receive|eligible for|entitled to|issue|offer|provide|no) (?:a |any )?refund|non-refundable|rembours(?:able|ement (?:sous|dans|est|n[’']|d[’']|de ))|(?:demander|obtenir|aucun|droit à) (?:un )?remboursement|(?:billed|charged|priced|débitée?|factur(?:é|ée|és|ées|ation)).{0,55}(?:[$€£]|\b(?:USD|EUR|GBP|XAF|XOF|monthly|annually|par mois|par an|chaque mois|chaque année)\b))/iu,
  },
] as const;

const action =
  /^(?:vous (?:pouvez|avez le droit de)|you (?:may|can|have the right to)) (?:demander|supprimer|télécharger|exporter|accéder|annuler|résilier|contester|faire appel|désactiver|retirer|refuser|request|delete|download|export|access|cancel|appeal|contest|disable|withdraw|opt out)\b/iu;
const eligibility =
  /(?:\b(?:residents?|citizens?|users?) only\b|\bonly .{0,55}(?:residents?|citizens?|users?|eligible|available)|\b(?:eligible|available|applies) only\b|\bseuls? les |réservée? aux |uniquement (?:aux|pour les)|à condition d.habiter)/iu;
const restricted =
  /\b(?:outside|except(?:ion|ions)?|excluding|unless|hors|sauf|exclu\w*|not applicable|does not apply|ne s.applique pas)\b/iu;

// A table of contents can end in a territorial section. A repeated, unbulleted
// heading starts its own chapter and must not inherit the last index entry.
function* chapters(text: string) {
  const index = new Set<string>();
  for (const line of text.matchAll(/^- ([^\n]{3,115})$/gmu)) {
    if (line[1] && !/[.!?;:]$/u.test(line[1])) index.add(line[1]);
  }
  let start = 0;
  for (const line of text.matchAll(/^[^\n]{3,115}$/gmu)) {
    if (!index.has(line[0])) continue;
    if (start < line.index) yield text.slice(start, line.index);
    start = line.index;
  }
  yield text.slice(start);
}

const rightList = /^[-•] (?:the right to|le droit (?:de|d[’']))/iu;
function score(id: string, e: CompanyEvidence, selected: string) {
  const q = e.quote;
  let value = selected && e.areas.length ? 8 : 0;
  if (
    id === "retention" &&
    /(?:as long as|for (?:up to )?\d|pendant|jusqu[’']|aussi longtemps|tant que)/iu.test(
      q,
    )
  )
    value += 6;
  if (id === "export" && /export|download|télécharg|récupér/iu.test(q))
    value += 3;
  if (
    id === "ai" &&
    /unless|sauf|option|we (?:use|may)|nous utilisons/iu.test(q)
  )
    value += 3;
  if (
    id === "data" &&
    /(?:your (?:personal )?data|vos données).{0,64}(?:fraud|advertis|personali|publicit)/iu.test(
      q,
    )
  )
    value += 2;
  if (
    id === "sharing" &&
    /(?:with (?:third|our|that|the|a )|avec (?:des|les|nos)|au prestataire|à des partenaires)/iu.test(
      q,
    )
  )
    value += 3;
  if (id === "data" || id === "sharing") {
    if (
      /(?:we|nous) (?:may |might |ne |do not )?(?:collect|use|share|process|disclose|utilis|partag|transmet)|collecte (?:le|la|l[’'])/iu.test(
        q,
      )
    )
      value += 3;
    if (
      /(?:when you open|create an? account|créer le compte|afin de|to (?:provide|detect|prevent|improve|protect|deliver)|with (?:our|third)|avec (?:nos|des))/iu.test(
        q,
      )
    )
      value += 2;
    if (
      /(?:this|such) (?:information|data)|ces (?:informations|données)/iu.test(
        q,
      )
    )
      value -= 2;
    if (MODEL_TRAINING.test(q)) value--;
  } else if (action.test(q) || rightList.test(q)) value += 2;
  return value;
}

// Keep follow-on conditions in the same verbatim excerpt as the right they limit.
function* passages(text: string) {
  let pending: { start: number; text: string } | undefined;
  for (const part of sentences(text)) {
    if (
      pending &&
      part.start - pending.start - pending.text.length <= 3 &&
      ((eligibility.test(pending.text) &&
        !action.test(pending.text) &&
        action.test(part.text)) ||
        (/^This includes /iu.test(part.text) &&
          MODEL_TRAINING.test(part.text)) ||
        (action.test(pending.text) && eligibility.test(part.text)) ||
        conditionKind(part.text) ||
        limitation.test(part.text) ||
        /^(?:Enterprise accounts|Les comptes Entreprise|This (?:right|option)|Ce droit|Cette option|Passé ce délai)/iu.test(
          part.text,
        ))
    ) {
      pending.text = text.slice(pending.start, part.start + part.text.length);
    } else {
      if (pending) yield pending;
      pending = part;
    }
  }
  if (pending) yield pending;
}

export function buildCompanyBrief(
  pages: readonly CompanyBriefPage[],
  country: string,
  locale: Locale,
): CompanyBrief {
  const selected = countries.includes(country) ? country : "";
  const latest = new Map<string, CompanyBriefPage>();
  for (const p of pages) {
    if (
      !validUrl(p.url) ||
      !shareablePolicy(p.url) ||
      !p.text.trim() ||
      p.text.length > maxChars ||
      !z.iso.datetime().safeParse(p.observedAt).success
    )
      continue;
    const old = latest.get(p.url);
    if (!old || Date.parse(p.observedAt) > Date.parse(old.observedAt))
      latest.set(p.url, p);
  }
  const buckets = themes.map((theme) => ({
    theme,
    items: [] as CompanyEvidence[],
  }));
  let count = 0;
  for (const p of Array.from(latest.values()).slice(0, limit)) {
    const region =
      sourceScope(p.url)?.region ?? p.region ?? catalogueRegion(p.url);
    const labels = region && region !== "Global" ? [region] : [];
    if (
      labels.some(
        (code) =>
          !countries.includes(code) &&
          !["EU", "EEA", "CA-QC", "US-CA"].includes(code),
      )
    )
      continue;
    if (selected && labels.some((code) => !appliesToCountry(code, selected)))
      continue;
    count++;
    for (const chapter of chapters(p.text)) {
      // Preserve source offsets and inherited territorial limits through
      // numbered or markdown subheadings inside a country section.
      const scoped = chapter.replace(/^(?:#{1,6} |\d+\\?\. )/gmu, (prefix) =>
        " ".repeat(prefix.length),
      );
      const { sections } = scopeSections(scoped);
      let intro = "";
      let index = 0;
      for (const { start, text: quote } of passages(chapter)) {
        if (quote.endsWith(":") && quote.length <= 300) intro = quote;
        else if (!/^[-•] /u.test(quote) && !action.test(quote)) intro = "";
        if (
          quote.length < 24 ||
          quote.length > 800 ||
          (!/[.!;]$/u.test(quote) && !rightList.test(quote)) ||
          /^(?:for (?:further|more) (?:information|details)|additional details|learn more|see (?:the|our)|pour plus d|en savoir plus|\|)/iu.test(
            quote,
          ) ||
          unsafeClause(quote) ||
          /^#{1,6} |^Section /iu.test(quote)
        )
          continue;
        let scope = sections[index];
        while (scope && scope.start + scope.text.length <= start)
          scope = sections[++index];
        const heading = [
          scope && scope.start <= start ? scope.heading : "",
          rightList.test(quote) ||
          (action.test(quote) &&
            (eligibility.test(intro) || restricted.test(intro)))
            ? intro
            : "",
        ]
          .filter(Boolean)
          .join("\n");
        if (unsafeClause(heading)) continue;
        const mentioned = mentionedAreas(heading + " " + quote);
        const areas = [...new Set([...labels, ...mentioned])];
        if (
          selected &&
          !mentioned.length &&
          eligibility.test(heading + " " + quote)
        )
          continue;
        if (
          selected &&
          areas.length &&
          (areas.some((code) => !appliesToCountry(code, selected)) ||
            (mentioned.length && restricted.test(heading + " " + quote)))
        )
          continue;
        const evidence = {
          url: p.url,
          title: unsafeClause(p.title) ? new URL(p.url).hostname : p.title,
          quote,
          heading,
          areas,
          observedAt: p.observedAt,
        };
        for (const { theme, items } of buckets) {
          if (
            !theme.match.test(quote) ||
            items.some((e) => e.quote === quote && e.heading === heading)
          )
            continue;
          const rank = score(theme.id, evidence, selected);
          const before = items.findIndex(
            (e) => score(theme.id, e, selected) < rank,
          );
          items.splice(before < 0 ? items.length : before, 0, evidence);
          if (items.length > 4) items.pop();
        }
      }
    }
  }
  const result: CompanyBrief = {
    country: selected,
    pages: count,
    topics: [],
    missing: [],
  };
  for (const { theme, items } of buckets) {
    const title = theme[locale];
    const main = items[0];
    if (!main) {
      result.missing.push(title);
      continue;
    }
    const actions = items
      .filter(
        (e) =>
          (!e.areas.length || !!selected) &&
          action.test(e.quote) &&
          !restricted.test(e.heading + " " + e.quote) &&
          !eligibility.test(e.heading + " " + e.quote) &&
          !e.heading,
      )
      .map((e) => e.quote);
    result.topics.push({
      id: theme.id,
      title,
      summary: main.heading ? main.heading + "\n" + main.quote : main.quote,
      evidence: items,
      actions,
    });
  }
  return result;
}
