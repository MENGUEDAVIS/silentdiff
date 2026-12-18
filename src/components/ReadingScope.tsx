"use client";
import { useState } from "react";
import {
  profiles,
  matchesCountry,
  type Particular,
} from "@/domain/reading-scope";
import { scopeCopy } from "@/i18n/reading-scope";
import type { Locale } from "@/i18n/messages";

export function ReadingScope({
  locale,
  items,
  initialAreas,
  initialProfile,
  sorted,
}: {
  locale: Locale;
  items: Particular[];
  initialAreas: string[];
  initialProfile: string;
  sorted: { code: string; label: string }[];
}) {
  const copy = scopeCopy[locale];
  const [country, setCountry] = useState(initialAreas[0] ?? "");
  const [compare, setCompare] = useState(initialAreas[1] ?? "");
  const [profile, setProfile] = useState(initialProfile);
  const [expanded, setExpanded] = useState(false);
  function name(area: string) {
    if (area === "EU" || area === "EEA" || area === "US-CA" || area === "CA-QC")
      return copy.areas[area];
    return sorted.find((c) => c.code === area)?.label ?? area;
  }
  function picker(second: boolean) {
    return (
      <label>
        {second ? copy.compare : copy.country}
        <select
          value={second ? compare : country}
          onChange={(e) => {
            const code = e.target.value;
            if (second) setCompare(code);
            else {
              setCountry(code);
              if (!code || code === compare) setCompare("");
            }
            setExpanded(false);
          }}
        >
          <option value="">{second ? copy.none : copy.any}</option>
          {sorted
            .filter(({ code }) => !second || code !== country)
            .map(({ code, label }) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
        </select>
      </label>
    );
  }
  const groups = [country, ...(compare ? [compare] : [])].map((code) => ({
    code,
    clauses: items.filter(
      (item) =>
        (!code ||
          matchesCountry(item.areas, code) ||
          (!item.areas.length && !!profile)) &&
        (!profile || item.profiles.some((k) => k === profile)),
    ),
  }));
  return (
    <section className="bya-scope">
      <h2>{copy.title}</h2>
      <p>{copy.intro}</p>
      <div className="bya-scope-controls">
        {picker(false)}
        {country && picker(true)}
        <label>
          {copy.profile}
          <select
            value={profile}
            onChange={(e) => {
              setProfile(e.target.value);
              setExpanded(false);
            }}
          >
            <option value="">{copy.all}</option>
            {profiles.map((k) => (
              <option key={k} value={k}>
                {copy.profiles[k]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div aria-live="polite">
        {groups.map(({ code, clauses }) => (
          <div key={code}>
            {code && <h3>{name(code)}</h3>}
            <p>{clauses.length ? copy.neutral : copy.missing}</p>
            {clauses.slice(0, expanded ? clauses.length : 3).map((item) => (
              <blockquote
                className="bya-passage"
                key={item.url + "-" + item.start}
              >
                <strong>
                  {[
                    ...item.areas.filter((area) => area !== code).map(name),
                    ...item.profiles.map((k) => copy.profiles[k]),
                  ].join(" · ")}
                </strong>
                {item.heading
                  .split("\n")
                  .filter(
                    (text) => text && !item.areas.map(name).includes(text),
                  )
                  .map((text, index) => (
                    <div key={index} dir="auto">
                      {text}
                    </div>
                  ))}
                <div dir="auto">{item.excerpt}</div>
                <footer>
                  <a href={item.url} rel="noopener noreferrer">
                    {item.title} ↗
                  </a>
                </footer>
              </blockquote>
            ))}
          </div>
        ))}
      </div>
      {!expanded && groups.some((g) => g.clauses.length > 3) && (
        <button
          type="button"
          className="bya-more"
          onClick={() => setExpanded(true)}
        >
          {copy.more} +
        </button>
      )}
    </section>
  );
}
