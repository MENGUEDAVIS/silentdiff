"use client";

import { compareLabel } from "@/i18n/mobile-money";
import { profileCopy } from "@/i18n/reading-profile";
import type { ReadingProfile } from "@/domain/reading-profile";
import { precisionCopy } from "@/i18n/reading-precision";
import { looksLikeQuestion } from "@/domain/reading-clarification";
import { ReadingForm } from "@/components/ReadingForm";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { readingEntry } from "@/i18n/before-you-agree-entry";
import type { Locale } from "@/i18n/messages";
import desk from "@/components/ReadingDesk.module.css";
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
  workspace = false,
  services: watched = [],
  profile,
}: {
  locale: Locale;
  query: string;
  limit?: number;
  label: string;
  placeholder: string;
  submit: string;
  children?: ReactNode;
  workspace?: boolean;
  services?: readonly string[];
  profile?: ReadingProfile;
}) {
  const fr = locale === "fr";
  const trial = fr
    ? "Que vais-je payer après l’essai ?"
    : "What will I pay after my trial?";
  const [picked, setPicked] = useState(query);
  const services = [...new Set([...(profile?.services ?? []), ...watched])];
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState("");
  const [edited, setEdited] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);
  const composer = useRef<HTMLTextAreaElement>(null);
  const answer = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!workspace) return;
    if (draft && !looksLikeQuestion(draft)) answer.current?.focus();
    else if (!draft && picked) composer.current?.focus();
  }, [workspace, draft, picked]);
  function start(value: string) {
    setPicked(value);
    setDraft(value.trim());
  }
  function edit(value: string) {
    setPicked(value);
    setDraft("");
    setEdited(value !== query);
  }
  const choices = services.map((domain) => (
    <button
      key={domain}
      type="button"
      className={workspace ? desk.service : "bya-service-choice"}
      onClick={() => start(domain)}
    >
      {domain}
    </button>
  ));
  return (
    <>
      {workspace && !draft ? (
        <>
          <form
            role="search"
            className={desk.compose}
            onSubmit={(event) => {
              event.preventDefault();
              start(picked);
            }}
          >
            <textarea
              ref={composer}
              rows={2}
              id="bya-q"
              aria-label={label}
              placeholder={
                fr
                  ? "Posez une question, indiquez un service ou collez un lien…"
                  : "Ask a question, name a service or paste a link…"
              }
              autoComplete="off"
              maxLength={limit}
              value={picked}
              onChange={(event) => edit(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  if (picked.trim()) event.currentTarget.form?.requestSubmit();
                }
              }}
              disabled={!ready}
              enterKeyHint="go"
              required
            />
            <div>
              <small>
                {fr
                  ? "Cette lecture n’active aucun suivi."
                  : "This reading won’t start monitoring."}
              </small>
              <button
                type="submit"
                aria-label={submit}
                disabled={!ready || !picked.trim()}
              >
                <Arrow />
              </button>
            </div>
          </form>
          <div className={desk.prompts}>
            <Link
              prefetch={false}
              href={`/${locale}/before-you-agree/whatsapp.com`}
            >
              {fr
                ? "Qui peut lire mes messages WhatsApp ?"
                : "Who can read my WhatsApp messages?"}
            </Link>
            <Link
              prefetch={false}
              href={`/${locale}/before-you-agree/salesforce`}
            >
              {fr
                ? "Que fait Salesforce des données de mes clients ?"
                : "How does Salesforce use my customers’ data?"}
            </Link>
            <button type="button" onClick={() => start(trial)}>
              {trial}
            </button>
          </div>
          {choices.length > 0 && (
            <section className={desk.services}>
              <h2>{fr ? "Mes services" : "My services"}</h2>
              <div>{choices.slice(0, 5)}</div>
              {choices.length > 5 && (
                <details>
                  <summary>
                    {fr ? "Autres services" : "More services"} (
                    {choices.length - 5})
                  </summary>
                  <div>{choices.slice(5)}</div>
                </details>
              )}
            </section>
          )}
        </>
      ) : workspace ? (
        <button
          type="button"
          className={desk.back}
          onClick={() => setDraft("")}
        >
          ← {fr ? "Modifier ma recherche" : "Edit my search"}
        </button>
      ) : (
        <>
          <form
            role="search"
            className={styles.search}
            action={`/${locale}/before-you-agree`}
            method="get"
            onSubmit={(event) => {
              event.preventDefault();
              start(picked);
            }}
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
                disabled={!ready}
                required
                pattern=".*\S.*"
                aria-label={label}
                placeholder={placeholder}
                value={picked}
                onChange={(event) => edit(event.target.value)}
                maxLength={limit}
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="search"
              />
            </label>
            <button
              className={`btn-pill btn-accent ${styles.submit}`}
              type="submit"
              disabled={!ready}
            >
              <span aria-live="polite">{submit}</span>
              <Arrow />
            </button>
          </form>
          {!draft && services.length > 0 && (
            <details className="bya-additional">
              <summary>
                {profile?.services.length
                  ? profileCopy[locale].choose
                  : precisionCopy[locale].watched}
              </summary>
              {choices}
            </details>
          )}
        </>
      )}
      {!draft && !query && (
        <Link
          className={styles.compareLink}
          prefetch={false}
          href={`/${locale}/before-you-agree/compare`}
        >
          {compareLabel[locale]} →
        </Link>
      )}
      {/* A confirmation must never apply to a link the reader has edited. */}
      {draft ? (
        <section
          ref={answer}
          tabIndex={-1}
          className={workspace ? desk.result : styles.result}
        >
          <ReadingForm
            profile={profile}
            services={services}
            key={draft}
            locale={locale}
            kind="link"
            initialPrompt={looksLikeQuestion(draft) ? draft : undefined}
            initialService={looksLikeQuestion(draft) ? undefined : draft}
          />
        </section>
      ) : (
        !edited && children
      )}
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
