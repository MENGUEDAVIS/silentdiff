"use client";
import { SettingsGroup } from "./SettingsGroup";
import styles from "./AccountSettings.module.css";
import { useState } from "react";
import { requestApi, problemMessage, ApiError } from "./api";
import {
  activities,
  concerns,
  emptyProfile,
  hasProfile,
  readingProfileSchema,
  type ReadingProfile,
} from "@/domain/reading-profile";

import { beforeYouAgreeCopy } from "@/i18n/before-you-agree";
import { profileCopy, profileLabels } from "@/i18n/reading-profile";
import type { Locale } from "@/i18n/messages";

export function ReadingPreferences({
  locale,
  profile,
  save,
  demo,
  options,
  settings = false,
}: {
  settings?: boolean;
  locale: Locale;
  profile: ReadingProfile;
  save: (p: ReadingProfile) => void;
  demo: boolean;
  options: readonly { value: string; label: string }[];
}) {
  const copy = profileCopy[locale];
  const labels = profileLabels(profile, locale);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  async function update(value: unknown) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await requestApi(
        "/api/app/profile/reading",
        readingProfileSchema,
        "PATCH",
        value,
      );
      save(result);
      setRevision((n) => n + 1);
      setMessage(hasProfile(result) ? copy.saved : copy.cleared);
    } catch (error) {
      setMessage(
        error instanceof ApiError && error.code === "INVALID_INPUT"
          ? copy.invalid
          : problemMessage(error, locale),
      );
    } finally {
      setBusy(false);
    }
  }
  const country = options.find((o) => o.value === profile.country)?.label;
  const fields = (
    <>
      <p>{copy.lead}</p>
      {demo && <small>{copy.demo}</small>}
      <form
        key={revision}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void update({
            country: data.get("country"),
            activity: data.get("activity"),
            concerns: data.getAll("concerns"),
            services: String(data.get("services") ?? "")
              .split(/[,;\s]+/u)
              .filter(Boolean),
          });
        }}
      >
        <fieldset disabled={busy}>
          <div className={styles.pair}>
            <label>
              {copy.country}
              <select name="country" defaultValue={profile.country}>
                <option value="">{copy.none}</option>
                {options.map(({ value: code, label }) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {copy.activity}
              <select name="activity" defaultValue={profile.activity}>
                <option value="">{copy.none}</option>
                {activities.map((role) => (
                  <option key={role} value={role}>
                    {copy.roles[role]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <fieldset>
            <legend>{copy.concerns}</legend>
            {concerns.map((id) => (
              <label className="bya-check" key={id}>
                <input
                  type="checkbox"
                  name="concerns"
                  value={id}
                  defaultChecked={profile.concerns.includes(id)}
                />
                {beforeYouAgreeCopy(locale).questions[id]}
              </label>
            ))}
          </fieldset>
          <label>
            {copy.services}
            <input
              name="services"
              type="text"
              autoComplete="off"
              maxLength={5120}
              defaultValue={profile.services.join(", ")}
              placeholder="whatsapp.com, salesforce.com"
            />
          </label>
          <small>{copy.hint}</small>
          <div className={styles.actions}>
            <button type="submit" className="btn-pill btn-accent">
              {busy ? copy.saving : copy.save}
            </button>
            {hasProfile(profile) && (
              <button
                type="button"
                className="btn-pill btn-outline"
                onClick={() => void update(emptyProfile)}
              >
                {copy.clear}
              </button>
            )}
          </div>
        </fieldset>
      </form>
      <div role="status">{message}</div>
    </>
  );
  if (settings)
    return (
      <SettingsGroup kind="reading" title={copy.title} value={country}>
        <div className={`reading-preferences ${styles.reading}`}>{fields}</div>
      </SettingsGroup>
    );
  return (
    <details className="reading-preferences">
      <summary>
        {copy.title}
        <small>{[country, labels.activity].filter(Boolean).join(" · ")}</small>
      </summary>
      {fields}
    </details>
  );
}
