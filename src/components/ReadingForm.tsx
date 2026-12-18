"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { LIVE_QUESTIONS, QUESTION_LENGTH } from "@/domain/reading-questions";
import { beforeYouAgreeCopy } from "@/i18n/before-you-agree";
import { sheetCopy } from "@/i18n/before-you-agree-sheet";
import type { Locale } from "@/i18n/messages";

export function ReadingForm({
  locale,
  kind,
  children,
  initialPrompt,
  messaging = false,
  submitLabel,
  watchSummary,
  unavailable = false,
}: {
  locale: Locale;
  kind: "link" | "catalogue" | "watch";
  children: ReactNode;
  initialPrompt?: string;
  messaging?: boolean;
  submitLabel?: string;
  watchSummary?: string;
  unavailable?: boolean;
}) {
  const copy = sheetCopy(locale);
  const form = useRef<HTMLFormElement>(null);
  const statusId = useId();
  const [pending, setPending] = useState(false);
  const [custom, setCustom] = useState(Boolean(initialPrompt));
  const [prompt, setPrompt] = useState(initialPrompt ?? "");
  const [expanded, setExpanded] = useState(false);
  const quick: string[] = initialPrompt
    ? []
    : messaging
      ? ["messages", "message-training", "data-collected"]
      : ["data-collected", "recipients", "price"];
  const questions = expanded
    ? [
        ...quick,
        ...LIVE_QUESTIONS.filter((id) => !quick.includes(id)),
        "overview",
      ]
    : quick;
  const [consented, setConsented] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const watch = kind === "watch";
  const tooMany = kind === "catalogue" && selected !== null && selected > 3;
  const blocked = selected === 0 || tooMany || (!watch && !consented);
  function notice() {
    if (pending) return watch ? copy.saving : copy.pending;
    if (tooMany) return copy.atMostThree;
    if (kind === "catalogue" && selected !== null)
      return copy.selection(selected);
    if (watchSummary) {
      if (unavailable || selected === null) return watchSummary;
      return `${watchSummary} ${selected === 0 ? copy.watchMore : copy.additionalWatch(selected)}`;
    }
    return watch && selected === 0 ? copy.selectWatch : "";
  }
  const action = watch
    ? "/api/app/before-you-agree/watch"
    : "/api/app/before-you-agree/inspect";

  function syncSelection() {
    if (!form.current) return;
    const values = new FormData(form.current);
    if (!watch) setCustom(values.get("question") === "custom");
    if (!watch) setConsented(values.has("consent"));
    if (kind !== "link")
      setSelected(values.getAll(watch ? "document" : "link").length);
  }
  useEffect(() => {
    // Browsers may restore a submitted page with a different checkbox state.
    const restore = () => {
      setPending(false);
      syncSelection();
    };
    restore();
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [kind]);

  const status = (
    <div role="status" id={statusId} className="bya-form-status">
      {notice()}
    </div>
  );
  if (unavailable)
    return (
      <>
        {children}
        {watchSummary ? status : null}
      </>
    );
  return (
    <form
      ref={form}
      method="post"
      action={action}
      className="bya-form"
      onChange={syncSelection}
      onSubmit={(event) => {
        if (pending || blocked) event.preventDefault();
        else setPending(true);
      }}
    >
      <input type="hidden" name="locale" value={locale} />
      {children}
      {!watch && (
        <fieldset className="bya-questions">
          <legend>{copy.question}</legend>
          <div className="bya-free">
            <label className="bya-check">
              <input
                type="radio"
                name="question"
                defaultChecked={Boolean(initialPrompt)}
                value="custom"
                required
                onChange={() => setCustom(true)}
              />
              {copy.custom}
            </label>
            {custom && (
              <>
                <textarea
                  aria-label={copy.custom}
                  name="prompt"
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  minLength={5}
                  maxLength={QUESTION_LENGTH}
                  rows={3}
                  required
                  placeholder={copy.exampleQuestion}
                />
                <small>{copy.questionPrivacy}</small>
              </>
            )}
          </div>
          {questions.map((id) => (
            <label className="bya-check" key={id}>
              <input type="radio" name="question" value={id} required />
              <span>
                {id === "overview"
                  ? copy.overview
                  : beforeYouAgreeCopy(locale).questions[id]}
              </span>
            </label>
          ))}
          {!expanded && (
            <button
              type="button"
              className="bya-more"
              onClick={() => setExpanded(true)}
            >
              {copy.moreQuestions} +
            </button>
          )}
        </fieldset>
      )}
      {!watch && (
        <details className="bya-additional">
          <summary>{copy.howItWorks}</summary>
          <p>{copy.archive}</p>
        </details>
      )}
      {!watch && (
        <label className="bya-check">
          <input type="checkbox" name="consent" value="yes" required />
          <span>
            {kind === "catalogue" ? copy.catalogueConsent : copy.linkConsent}{" "}
            {copy.providerConsent} <strong>{copy.required}</strong>
          </span>
        </label>
      )}
      {status}
      <button
        className="btn-pill btn-accent bya-submit"
        type="submit"
        disabled={pending || blocked}
        aria-describedby={statusId}
      >
        {submitLabel ??
          (kind === "catalogue" ? copy.readSelection : copy.readLink)}
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 12h16m-7-7 7 7-7 7" />
        </svg>
      </button>
    </form>
  );
}
