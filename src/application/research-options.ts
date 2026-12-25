import { compatibleReadingLink } from "@/adapters/public-html";
import { unsafeClause } from "@/domain/legal-conditions";
import {
  documentRank,
  legalResearchTopic,
  researchCandidate,
  researchTopics,
  type ResearchTopic,
} from "@/domain/reading-research";
import { withoutLinks } from "./document-agent";

type Candidate = NonNullable<ReturnType<typeof researchCandidate>> & {
  id: number;
  title: string;
  score: number;
};

function words(text: string) {
  return new Set(
    text
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .match(/\p{L}{5,}/gu),
  );
}

// Each reading owns its candidate IDs. Reordering or truncating the shortlist
// must never cause an old ID to refer to a different URL.
export function researchOptions(
  source: URL,
  prompt: string,
  area?: string,
  focus?: ResearchTopic,
) {
  const pool = new Map<string, Candidate>();
  const terms = words(prompt);
  function offer(raw: string, label: string, topic?: ResearchTopic) {
    const candidate = researchCandidate(source, raw, area);
    if (!candidate) return;
    const url = new URL(candidate.url);
    if (!compatibleReadingLink(source, url)) return;
    const title = unsafeClause(label)
      ? ""
      : withoutLinks(label).trim().slice(0, 120);
    const text = decodeURIComponent(url.pathname) + " " + title;
    const tokens = words(text);
    let overlap = 0;
    for (const term of terms) if (tokens.has(term)) overlap++;
    function relevance(key?: ResearchTopic) {
      if (!key) return 0;
      if (legalResearchTopic(key)) return documentRank(key, url, title);
      return researchTopics[key][1].test(text) ? 4 : 0;
    }
    const match = relevance(focus);
    const related = topic !== focus ? relevance(topic) : 0;
    // Unclassified pages need a topical signal. A map may contain the
    // entire shop alongside a single relevant guide.
    if (candidate.kind === "public" && !match && !related && overlap < 2)
      return;
    const score =
      2 * match +
      related +
      Math.min(overlap, 4) +
      Number(candidate.kind === "policy") +
      (candidate.region ? (area ? 2 : -1) : 0);
    const old = pool.get(candidate.url);
    if (
      !old ||
      score > old.score ||
      (!old.title && title && score === old.score)
    )
      pool.set(candidate.url, {
        ...candidate,
        title: title || old?.title || "",
        id: old?.id ?? pool.size,
        score,
      });
  }
  function shortlist(read: ReadonlySet<string>) {
    return [...pool.values()]
      .filter((c) => !read.has(c.url))
      .sort((a, b) => b.score - a.score || a.id - b.id)
      .slice(0, 40);
  }
  return { offer, shortlist };
}
