import { Parser } from "htmlparser2";
import {
  MAX_URL_LENGTH,
  UnsafeUrlError,
  validateAndNormalizePublicUrl,
} from "@/domain/url";

interface SiteLink {
  href: string;
  title: string;
}

// The streaming parser decodes entities (including apostrophes in French
// titles) without executing the page or building an unbounded DOM.
export function inspectPage(
  html: string,
  pageUrl: string,
  onLink?: (link: SiteLink) => void,
  readBody = false,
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
  let firstHeading: string | undefined;
  let hasMain = false;
  let mainDepth = 0;
  let skipped = 0;
  let bodyDepth = 0;
  const whatsApp = readBody && new URL(pageUrl).hostname === "www.whatsapp.com";
  const faq = readBody && new URL(pageUrl).hostname === "faq.whatsapp.com";
  let articleDepth = 0;
  const body: string[] = [];
  const chrome = new Set([
    "head",
    "nav",
    "footer",
    "aside",
    "dialog",
    "form",
    "svg",
    "button",
  ]);
  const blocks = new Set([
    "main",
    "article",
    "p",
    "div",
    "br",
    "section",
    "li",
    "dt",
    "dd",
    "tr",
    "blockquote",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
  ]);
  const parser = new Parser({
    onopentag(name, attributes) {
      if (inert.has(name)) hidden++;
      if (hidden) return;
      if (readBody) {
        if (name === "body" || bodyDepth) bodyDepth++;
        // WhatsApp hides its entire server-rendered document until hydration.
        // Only the outer wrapper gets this exception. Nested clauses still
        // respect visibility, as do unrelated sites and display:none blocks.
        const loadingWrapper =
          whatsApp &&
          bodyDepth === 2 &&
          name === "div" &&
          attributes.style === "visibility: hidden";
        // React streams the FAQ article in a hidden outer segment. Only
        // read the article itself, never hidden descendants or other segments.
        const faqSegment =
          faq && bodyDepth === 2 && name === "div" && attributes.id === "S:0";
        // Exclude page chrome from the text but retain legal links in the footer.
        if (
          skipped ||
          chrome.has(name) ||
          (attributes.hidden !== undefined && !faqSegment) ||
          attributes["aria-hidden"] === "true" ||
          (!loadingWrapper &&
            /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse))\s*(?:!\s*important\s*)?(?:;|$)/i.test(
              attributes.style ?? "",
            )) ||
          [
            "dialog",
            "navigation",
            "banner",
            "contentinfo",
            "alertdialog",
          ].includes(attributes.role ?? "")
        )
          skipped++;
        else {
          if (faq && attributes.id === "help-center-faq-page-container")
            articleDepth = bodyDepth;
          if (name === "main") {
            if (!hasMain) body.length = 0;
            hasMain = true;
            mainDepth++;
          }
          if (blocks.has(name)) body.push("\n");
        }
      }
      if (
        name === "html" &&
        attributes.lang &&
        /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i.test(attributes.lang)
      )
        try {
          language = Intl.getCanonicalLocales(attributes.lang)[0];
        } catch (error) {
          if (!(error instanceof RangeError)) throw error;
        }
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
      if (readBody && !skipped && (faq ? articleDepth : !hasMain || mainDepth))
        body.push(text);
      if (headingTag && heading.length < 512) heading += text.slice(0, 512);
      if (anchor && anchor.text.length < 256) anchor.text += text.slice(0, 256);
    },
    onclosetag(name) {
      if (inert.has(name)) {
        hidden--;
        return;
      }
      if (hidden) return;
      if (readBody) {
        if (articleDepth === bodyDepth) articleDepth = 0;
        if (bodyDepth) bodyDepth--;
        if (skipped) skipped--;
        else {
          if (name === "main") mainDepth--;
          if (blocks.has(name)) body.push("\n");
          if (name === "h1" && headingTag === name && heading.trim())
            firstHeading ??= heading.trim().replace(/\s+/gu, " ");
        }
      }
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
        href.length > MAX_URL_LENGTH ||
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
  return {
    language,
    headings,
    firstHeading,
    body: readBody ? body.join("").trim() : undefined,
  };
}

export function compatibleReadingLink(source: URL, target: URL) {
  const languagePath = (path: string) =>
    /^\/([a-z]{2}(?:-[a-z]{2})?)\//i.exec(path)?.[1]?.toLowerCase();

  const region = (path: string) =>
    /-(eea|uk|eu|us|ca|au)\/?$/i.exec(path)?.[1]?.toLowerCase();

  const locale = languagePath(source.pathname);
  const other = languagePath(target.pathname);
  return !(
    (target.pathname === source.pathname &&
      target.hostname === source.hostname) ||
    /\/(?:archives?|revisions?|versions?|history)(?:\/|$)/i.test(
      target.pathname,
    ) ||
    /[;,]$/u.test(target.pathname) ||
    region(source.pathname) !== region(target.pathname) ||
    ["lang", "locale", "hl", "eea"].some(
      (key) => target.searchParams.get(key) !== source.searchParams.get(key),
    ) ||
    (locale && other && locale !== other)
  );
}

// Follow only legal pages from the same host and the same localized site.
// A different translation is not a second, independent set of conditions.
export function readPublicHtml(html: string, url: string) {
  const source = new URL(url);
  // Keep at most two candidates. A publisher may link to its privacy
  // overview and archived versions before linking to the current policy.
  const links: { url: string; priority: number }[] = [];
  const info = inspectPage(
    html,
    url,
    ({ href }) => {
      const target = new URL(href);
      if (
        source.hostname !== target.hostname ||
        !compatibleReadingLink(source, target)
      )
        return;
      if (
        !/(?:^|[/_.-])(?:terms|privacy|pricing|legal|policies|cgu|cgv|confidentialit(?:y|e|%c3%a9)|tarifs?|billing|refunds?|cookies?)(?:$|[/_.-])/i.test(
          target.pathname,
        )
      )
        return;
      try {
        const { canonicalUrl } = validateAndNormalizePublicUrl(href);
        if (links.some((link) => link.url === canonicalUrl)) return;
        const priority =
          /\/(?:terms-of-(?:service|use)|privacy-policy)\/?$/i.test(
            target.pathname,
          )
            ? 2
            : /\/legal\/.+/i.test(target.pathname)
              ? 1
              : 0;
        links.push({ url: canonicalUrl, priority });
        links.sort((a, b) => b.priority - a.priority);
        if (links.length > 2) links.pop();
      } catch (error) {
        if (!(error instanceof UnsafeUrlError)) throw error;
      }
    },
    true,
  );
  return {
    title: info.firstHeading ?? info.headings[0],
    body: info.body ?? "",
    language: info.language,
    links: links.map((link) => link.url),
  };
}
