"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { readingEntry } from "@/i18n/before-you-agree-entry";
import type { Locale } from "@/i18n/messages";
import styles from "./entry.module.css";

function Arrow() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M4 12h16m-7-7 7 7-7 7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ReadingSearch({
  locale,
  query,
  limit,
  label,
  placeholder,
  submit,
  children,
}: {
  locale: Locale;
  query: string;
  limit: number;
  label: string;
  placeholder: string;
  submit: string;
  children: ReactNode;
}) {
  const [pending, setPending] = useState(false);
  const [edited, setEdited] = useState(false);
  useEffect(() => {
    // A history traversal can restore a disabled button from the page cache.
    const reset = () => setPending(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  return (
    <>
      <form
        role="search"
        className={styles.search}
        action={`/${locale}/before-you-agree`}
        method="get"
        onSubmit={() => setPending(true)}
      >
        <label className={styles.field}>
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            aria-hidden="true"
          >
            <circle cx="10.25" cy="10.25" r="7.25" />
            <path d="m16 16 5 5" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            id="bya-q"
            name="q"
            required
            pattern=".*\S.*"
            aria-label={label}
            placeholder={placeholder}
            defaultValue={query}
            onInput={(event) => setEdited(event.currentTarget.value !== query)}
            maxLength={limit}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
          />
        </label>
        <button
          className={`btn-pill btn-accent ${styles.submit}`}
          type="submit"
          disabled={pending}
        >
          <span aria-live="polite">
            {pending ? readingEntry[locale].searchPending : submit}
          </span>
          <Arrow />
        </button>
      </form>
      {/* A confirmation must never apply to a link the reader has edited. */}
      {!edited && !pending && children}
    </>
  );
}

interface PreviewClause {
  excerpt: string;
  document: string;
}

export function ClausePreview({
  locale,
  name,
  price,
  renewal,
  href,
  cta,
  example,
}: {
  locale: Locale;
  name: string;
  price: PreviewClause & { displayed: string; billed: string };
  renewal: PreviewClause;
  href: string;
  cta: string;
  example: string;
}) {
  const [active, setActive] = useState<"price" | "renewal">("price");
  const copy = readingEntry[locale];
  const clause = active === "price" ? price : renewal;
  return (
    <section className={styles.stage} aria-label={copy.topics}>
      <div className={styles.stageHeader}>
        <span>{example}</span>
        <div role="group" aria-label={copy.topics} className={styles.topics}>
          {(["price", "renewal"] as const).map((topic) => (
            <button
              key={topic}
              type="button"
              aria-pressed={active === topic}
              onClick={() => setActive(topic)}
            >
              {copy[topic]}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.stack} aria-live="polite" aria-atomic="true">
        <article className={styles.paper}>
          <header>
            <h2>
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="3.2"
                aria-hidden="true"
              >
                <path d="M12 0v24M0 12h24M3.5 3.5l17 17m0-17-17 17" />
              </svg>
              {name}
            </h2>
            <span className="mono">{clause.document}</span>
          </header>
          <div key={active} className={styles.preview}>
            {active === "price" ? (
              <div className={styles.amounts}>
                <div>
                  <strong>{price.displayed}</strong> {copy.display}
                </div>
                <svg
                  width="64"
                  height="32"
                  viewBox="0 0 64 32"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3 25Q28 0 59 15 M44 3Q50 11 60 15L43 21"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <div>
                  <strong>{price.billed}</strong> {copy.charge}
                </div>
              </div>
            ) : (
              <div className={styles.renewal}>
                <strong>{copy.automatic}</strong> {copy.frequency}
              </div>
            )}
            <blockquote>
              <mark>{clause.excerpt}</mark>
            </blockquote>
          </div>
        </article>
      </div>
      <Link href={href} className={styles.walkthrough}>
        {cta} <Arrow />
      </Link>
    </section>
  );
}
