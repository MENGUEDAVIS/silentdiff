import { Parser } from "htmlparser2";
import {
  coversTopic,
  documentPath,
  inferCategory,
  isDocumentPath,
  matchesDocumentCategory,
  relatedPolicy,
  toCandidate,
} from "@/adapters/discovery-context-dev";
import { assessCaptureQuality } from "@/domain/capture-quality";
import type {
  DocumentCategory,
  VerifiedDocumentCandidate,
} from "@/domain/discovery";
import { UnsafeUrlError } from "@/domain/url";
import { fetchPublicDocumentSafely } from "@/worker/run-monitors";

interface SiteLink {
  href: string;
  title: string;
}

// The streaming parser decodes entities (including apostrophes in French
// titles) without executing the page or building an unbounded DOM.
function inspectPage(
  html: string,
  pageUrl: string,
  onLink?: (link: SiteLink) => void,
) {
  let base: string | undefined;
  let language: string | undefined;
  let hidden = 0;
  let anchor: { href: string; label: string; text: string } | undefined;
  const headings: string[] = [];
  let heading = "";
  let headingTag: string | undefined;
  const inert = new Set(["template", "noscript", "script", "style"]);
  if (!onLink) {
    inert.add("nav");
    inert.add("footer");
  }
  const parser = new Parser({
    onopentag(name, attributes) {
      if (inert.has(name)) hidden++;
      if (hidden) return;
      if (
        name === "html" &&
        attributes.lang &&
        /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i.test(attributes.lang)
      )
        language = attributes.lang;
      if (name === "title" || name === "h1") {
        headingTag = name;
        heading = "";
      }
      if (!onLink) return;
      if (
        name === "base" &&
        !base &&
        attributes.href &&
        URL.canParse(attributes.href, pageUrl)
      )
        base = new URL(attributes.href, pageUrl).href;
      if (name === "a" && attributes.href) {
        anchor = {
          href: attributes.href.trim(),
          label: attributes["aria-label"] ?? attributes.title ?? "",
          text: "",
        };
      }
    },
    ontext(text) {
      if (hidden) return;
      if (headingTag && heading.length < 512) heading += text.slice(0, 512);
      if (anchor && anchor.text.length < 256) anchor.text += text.slice(0, 256);
    },
    onclosetag(name) {
      if (inert.has(name)) hidden--;
      if (hidden) return;
      if (name === headingTag) {
        if (headings.length < 8 && heading.trim())
          headings.push(heading.trim().replace(/\s+/g, " "));
        headingTag = undefined;
      }
      if (name !== "a" || !anchor) return;
      const { href, text, label } = anchor;
      anchor = undefined;
      if (
        !href ||
        href.startsWith("#") ||
        href.length > 2048 ||
        !URL.canParse(href, base ?? pageUrl)
      )
        return;
      onLink?.({
        href: new URL(href, base ?? pageUrl).href,
        title: (label.trim() || text).replace(/\s+/g, " ").trim(),
      });
    },
  });
  parser.end(html);
  return { language, headings };
}

// Use the same evidence when a document is discovered and when a user
// confirms it. A page can move or change in between those two operations.
export async function readPublisherDocument(
  domain: string,
  url: string,
  category: DocumentCategory,
  label: string,
  signal = AbortSignal.timeout(7_000),
) {
  const page = await fetchPublicDocumentSafely(url, {
    domain,
    signal,
    timeoutMs: 4_000,
  });
  if (
    !page.finalUrl ||
    !isDocumentPath(category, new URL(page.finalUrl), domain) ||
    assessCaptureQuality(page).quality !== "complete_capture"
  )
    return { page };

  const { headings, language } = inspectPage(page.rawHtml, page.finalUrl);
  if (!headings.length && !/<[a-z]/i.test(page.rawHtml)) {
    headings.push(page.extractedText.split("\n", 1)[0]?.trim() ?? "");
  }
  const heading = headings.find((text) =>
    matchesDocumentCategory(category, text),
  );
  if (!heading) return { page };
  const related = relatedPolicy(category);
  const secondary =
    related && headings.find((text) => matchesDocumentCategory(related, text));
  let title = matchesDocumentCategory(category, label) ? label : heading;
  if (secondary) {
    title = matchesDocumentCategory(category, secondary)
      ? secondary
      : heading.slice(0, 76) + " · " + secondary.slice(0, 76);
  } else if (related && matchesDocumentCategory(related, title)) {
    title = heading;
  }
  return { page, document: { title: title.slice(0, 160), language } };
}

export async function discoverSiteDocuments(
  domain: string,
  categories: readonly DocumentCategory[],
  preferWww = false,
) {
  const signal = AbortSignal.timeout(7_000);
  const read = (url: string) =>
    fetchPublicDocumentSafely(url, { domain, signal, timeoutMs: 4_000 });
  const candidates: VerifiedDocumentCandidate[] = [];
  const excluded = new Set<string>();
  const origin = "https://" + (preferWww ? "www." : "") + domain + "/";
  excluded.add(origin);
  const home = await read(origin).catch((error: unknown) => {
    // A different publisher after a redirect cannot establish ownership.
    if (
      error instanceof UnsafeUrlError &&
      [
        "URL_OUTSIDE_DOMAIN",
        "URL_PROTOCOL_FORBIDDEN",
        "URL_FRAGMENT_ROUTE",
      ].includes(error.code)
    )
      return null;
    throw error;
  });
  if (home?.httpStatus !== 200 || !home.finalUrl)
    return { candidates, excluded };
  excluded.add(home.finalUrl);

  // Check at most two published links per requested topic, with one shared
  // deadline. Keep rejected URLs out of the subsequent provider results.
  const links: VerifiedDocumentCandidate[] = [];
  const { language } = inspectPage(
    home.rawHtml,
    home.finalUrl,
    ({ href, title }) => {
      const url = new URL(href);
      // The path may contain several subjects, e.g. /terms/privacy.
      const labelCategory = inferCategory(title);
      const detected =
        labelCategory === "other"
          ? inferCategory(documentPath(url))
          : labelCategory;
      const category = categories.includes(detected)
        ? detected
        : categories.find((topic) => coversTopic(topic, detected, title));
      if (
        !category ||
        links.filter((link) => link.category === category).length >= 2
      )
        return;
      const link = toCandidate(
        { url: href, title, description: "" },
        domain,
        category,
      );
      if (!link || excluded.has(link.officialUrl)) return;
      excluded.add(link.officialUrl);
      links.push(link);
    },
  );
  const verified = await Promise.all(
    links.map(async (link) => {
      try {
        const { page, document } = await readPublisherDocument(
          domain,
          link.officialUrl,
          link.category,
          link.title,
          signal,
        );
        if (page.finalUrl) excluded.add(page.finalUrl);
        if (
          !document ||
          !page.finalUrl ||
          page.finalUrl === home.finalUrl ||
          page.extractedText === home.extractedText
        )
          return null;
        return {
          destination: page.finalUrl,
          title: document.title,
          locale: document.language ?? language ?? "en",
        };
      } catch (error) {
        if (error instanceof UnsafeUrlError) return null;
        throw error;
      }
    }),
  );
  const destinations = new Set<string>();
  links.forEach((link, index) => {
    const page = verified[index];
    if (page && !destinations.has(page.destination)) {
      destinations.add(page.destination);
      candidates.push({ ...link, title: page.title, locale: page.locale });
    }
  });
  return { candidates, excluded };
}
