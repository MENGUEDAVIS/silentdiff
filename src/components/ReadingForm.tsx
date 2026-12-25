"use client";
import { ReadingWait } from "./ReadingWait";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { profileCopy } from "@/i18n/reading-profile";
import { ReadingContextFields } from "./ReadingContextFields";
import type { ReadingProfile } from "@/domain/reading-profile";
import { needsTopic, looksLikeQuestion } from "@/domain/reading-clarification";
import {
  LIVE_QUESTIONS,
  QUESTION_LENGTH,
  MAX_READING_PAGES,
} from "@/domain/reading-questions";
import { beforeYouAgreeCopy } from "@/i18n/before-you-agree";
import { sheetCopy } from "@/i18n/before-you-agree-sheet";
import type { Locale } from "@/i18n/messages";

export function ReadingForm({
  locale,
  kind,
  children,
  initialPrompt,
  startWithQuestion = false,
  initialService,
  profile,
  services = [],
  messaging = false,
  submitLabel,
  watchSummary,
  unavailable = false,
}: {
  locale: Locale;
  kind: "link" | "catalogue" | "watch";
  children?: ReactNode;
  initialService?: string;
  profile?: ReadingProfile;
  services?: readonly string[];
  initialPrompt?: string;
  startWithQuestion?: boolean;
  messaging?: boolean;
  submitLabel?: string;
  watchSummary?: string;
  unavailable?: boolean;
}) {
  const copy = sheetCopy(locale);
  const form = useRef<HTMLFormElement>(null);
  const statusId = useId();
  const [pending, setPending] = useState(false);
  const [custom, setCustom] = useState(
    startWithQuestion || Boolean(initialPrompt),
  );
  const [prompt, setPrompt] = useState(initialPrompt ?? "");
  const [expanded, setExpanded] = useState(false);
  const service = useRef<HTMLInputElement>(null);
  const [choices, setChoices] = useState<{ domain: string; name: string }[]>(
    [],
  );
  const [confirmedName, setConfirmedName] = useState("");
  const [missing, setMissing] = useState(false);
  const fieldId = useId();
  const [issue, setIssue] = useState("");
  const [clarify, setClarify] = useState(false);
  const conversational = kind === "link";
  const vague = conversational && custom && needsTopic(prompt);
  useEffect(() => {
    if (conversational && initialPrompt && !initialService)
      service.current?.focus();
  }, [conversational, initialPrompt, initialService]);
  const defaults: string[] =
    initialPrompt && !conversational
      ? []
      : messaging
        ? ["messages", "message-training", "data-collected"]
        : ["data-collected", "recipients", "price"];
  const quick = [...new Set([...(profile?.concerns ?? []), ...defaults])].slice(
    0,
    Math.max(defaults.length, profile?.concerns.length ?? 0),
  );
  const questions = expanded
    ? [
        ...quick,
        ...LIVE_QUESTIONS.filter((id) => !quick.includes(id)),
        "overview",
      ]
    : quick;
  const [overview, setOverview] = useState(false);
  const noticeId = useId();
  const [selected, setSelected] = useState<number | null>(null);
  const watch = kind === "watch";
  const tooMany =
    kind === "catalogue" && selected !== null && selected > MAX_READING_PAGES;
  const blocked = selected === 0 || tooMany;
  function notice() {
    if (pending) return watch ? copy.saving : copy.pending;
    if (issue) return issue;
    if (tooMany) return copy.selectionLimit;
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
    if (!watch) setOverview(values.get("question") === "overview");
    if (!watch) setCustom(values.get("question") === "custom");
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

  function moveQuestion() {
    const value = service.current?.value.trim();
    if (!value || prompt || !looksLikeQuestion(value)) return false;
    setCustom(true);
    setPrompt(value);
    const radio = form.current?.querySelector<HTMLInputElement>(
      'input[value="custom"]',
    );
    if (radio) radio.checked = true;
    if (service.current) service.current.value = "";
    setMissing(true);
    return true;
  }
  async function inspect(values: FormData) {
    try {
      const response = await fetch(action, {
        method: "POST",
        body: values,
        headers: { Accept: "application/json" },
        redirect: "error",
      });
      const body: unknown = await response.json();
      if (
        response.ok &&
        body &&
        typeof body === "object" &&
        "choices" in body &&
        Array.isArray(body.choices)
      ) {
        const items = body.choices.flatMap((item: unknown) =>
          item &&
          typeof item === "object" &&
          "name" in item &&
          typeof item.name === "string" &&
          "domain" in item &&
          typeof item.domain === "string" &&
          /^[a-z0-9.-]+$/iu.test(item.domain)
            ? [{ name: item.name, domain: item.domain }]
            : [],
        );
        if (!items.length) throw new Error("Missing service choices");
        setChoices(items);
        setPending(false);
        service.current?.focus();
        return;
      }
      if (
        !response.ok ||
        !body ||
        typeof body !== "object" ||
        !("next" in body) ||
        typeof body.next !== "string"
      )
        throw new Error("Invalid reading response");
      const target = new URL(body.next, window.location.origin);
      if (
        target.origin !== window.location.origin ||
        !target.pathname.startsWith("/" + locale + "/before-you-agree/")
      )
        throw new Error("Unexpected reading destination");
      const status = target.searchParams.get("status");
      if (!status) {
        window.location.assign(target.href);
        return;
      }
      if (status === "profile_changed") setIssue(profileCopy[locale].stale);
      else if (status === "invalid_url") {
        setClarify(true);
        service.current?.focus();
        service.current?.select();
      } else if (status === "invalid_question" || status === "clarify_topic") {
        setIssue(
          status === "clarify_topic" ? copy.needTopic : copy.invalidQuestion,
        );
        form.current?.querySelector("textarea")?.focus();
      } else
        setIssue(
          status === "limited"
            ? beforeYouAgreeCopy(locale).readLimited
            : copy.unavailable,
        );
    } catch {
      setIssue(copy.unavailable);
    }
    setPending(false);
  }
  const questionFirst = conversational && Boolean(initialPrompt || missing);
  const editor = custom && (
    <>
      <textarea
        aria-label={copy.custom}
        name="prompt"
        value={prompt}
        onChange={(event) => {
          setPrompt(event.target.value);
          setIssue("");
        }}
        minLength={5}
        maxLength={QUESTION_LENGTH}
        rows={3}
        required
        placeholder={copy.exampleQuestion}
      />
      <small>
        {conversational ? copy.detailHint + " " : ""}
        {copy.questionPrivacy}
      </small>
    </>
  );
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
        if (pending || blocked) {
          event.preventDefault();
          return;
        }
        if (conversational) {
          event.preventDefault();
          const submitter = (event.nativeEvent as SubmitEvent).submitter;
          if (
            !(submitter instanceof HTMLButtonElement) ||
            submitter.name !== "consent"
          )
            return;
          const values = new FormData(event.currentTarget);
          values.set(submitter.name, submitter.value);
          const value = String(values.get("link") ?? "").trim();
          setIssue("");
          if (!value || looksLikeQuestion(value)) {
            if (!moveQuestion()) setClarify(true);
            service.current?.focus();
            return;
          }
          if (vague) {
            form.current?.querySelector("textarea")?.focus();
            return;
          }
          void inspect(values);
        }
        setPending(true);
      }}
    >
      <input type="hidden" name="locale" value={locale} />
      {children}
      {conversational && (
        <>
          {questionFirst && custom && (
            <div className="bya-user-turn bya-free">{editor}</div>
          )}
          <label className="bya-url-label" htmlFor={fieldId}>
            <span role="status">
              {choices.length
                ? copy.confirmService
                : clarify
                  ? copy.needLink
                  : initialPrompt || missing
                    ? copy.needService
                    : copy.directLabel}
            </span>
          </label>
          {confirmedName && (
            <input type="hidden" name="serviceName" value={confirmedName} />
          )}
          <input
            ref={service}
            onBlur={moveQuestion}
            onKeyDown={(event) => {
              if (event.key === "Enter" && moveQuestion())
                event.preventDefault();
            }}
            list={services.length ? fieldId + "-services" : undefined}
            id={fieldId}
            name="link"
            type="text"
            defaultValue={initialService}
            className="domain-input"
            autoComplete="off"
            spellCheck={false}
            placeholder="WhatsApp, https://…"
            required
            readOnly={pending}
            onInput={() => {
              setIssue("");
              setClarify(false);
              setConfirmedName("");
              setChoices([]);
            }}
          />
          {services.length > 0 && (
            <datalist id={fieldId + "-services"}>
              {services.map((s) => (
                <option value={s} key={s} />
              ))}
            </datalist>
          )}
          {choices.map(({ name, domain }) => (
            <button
              key={domain}
              type="button"
              className="bya-service-choice"
              onClick={() => {
                if (service.current) service.current.value = domain;
                setConfirmedName(name);
                setChoices([]);
                service.current?.focus();
              }}
            >
              {name} <span>{domain}</span>
            </button>
          ))}
        </>
      )}
      {!watch && (
        <fieldset className="bya-questions">
          <legend>{copy.question}</legend>
          {vague && (
            <p role="status" className="bya-notice">
              {copy.needTopic}
            </p>
          )}
          <div className="bya-free">
            <label className="bya-check">
              <input
                type="radio"
                name="question"
                defaultChecked={startWithQuestion || Boolean(initialPrompt)}
                value="custom"
                required
                onChange={() => setCustom(true)}
              />
              {copy.custom}
            </label>
            {!questionFirst && editor}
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
      {!watch && !overview && (
        <ReadingContextFields profile={profile} locale={locale} />
      )}
      {!watch && (
        <div className="bya-consent">
          <span id={noticeId} className="bya-consent-note">
            {copy.providerConsent}
          </span>
          <details className="bya-additional">
            <summary>{copy.howItWorks}</summary>
            <p>{copy.archive}</p>
          </details>
        </div>
      )}
      {status}
      {pending && !watch && <ReadingWait locale={locale} />}
      <button
        className="btn-pill btn-accent bya-submit"
        type="submit"
        name={watch ? undefined : "consent"}
        value={watch ? undefined : "yes"}
        disabled={blocked || (pending && conversational)}
        aria-disabled={pending || blocked}
        aria-describedby={watch ? statusId : noticeId + " " + statusId}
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
