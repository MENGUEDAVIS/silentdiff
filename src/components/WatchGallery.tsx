"use client";

import Link from "next/link";
import { useState } from "react";
import type { LiveSubscription } from "@/application/runtime-state";
import type { ChangeSummary } from "@/db/changes";
import { catalogueIcon } from "@/data/popular-sources";
import { classifyChangeAreas } from "@/domain/change-territory";
import { cataloguePath, documentLink } from "@/domain/discovery";
import type { SubscriptionAction } from "@/domain/subscription";
import { areaName } from "@/i18n/reading-scope";
import type { Locale } from "@/i18n/messages";
import { categoryName, displayDate, statusName } from "@/i18n/workspace";
import { CheckSchedule } from "./CheckSchedule";
import { CompanyLogo } from "./CompanyLogo";
import { SilentTips } from "./SilentTips";
import styles from "./WatchGallery.module.css";

interface FeedProps {
  locale: Locale;
  country: string;
  changes: readonly ChangeSummary[];
  demo: boolean;
}

interface WatchProps extends FeedProps {
  readingEnabled: boolean;
  companyBrief?: React.ReactNode;
  watches: readonly LiveSubscription[];
  company?: string;
  alerts: string;
  renderedAt: string;
  disabled: boolean;
  busy: boolean;
  checkingId: string | null;
  selectedId: string | null;
  inspect: (id: string | null) => void;
  check: (id: string) => void;
  mutate: (id: string, action: SubscriptionAction) => void;
  renewal: (watch: LiveSubscription) => string;
  follow: () => void;
  guide: () => void;
}

function Brand({ watch }: { watch: LiveSubscription }) {
  const icon = /^\/logos\/[\w.-]+$/u.test(watch.logoUrl)
    ? watch
    : catalogueIcon(watch.domain, watch.sourceUrl);
  return (
    <span className={styles.mark}>
      <CompanyLogo name={watch.companyName} icon={icon} size={40} />
    </span>
  );
}

function matchesQuery(item: ChangeSummary | LiveSubscription, term: string) {
  return [
    item.companyName,
    item.sourceUrl,
    item.documentTitle,
    "domain" in item ? item.domain : "",
  ].some((value) => value.toLowerCase().includes(term));
}

function Filters({
  locale,
  query,
  setQuery,
  children,
}: {
  locale: Locale;
  query: string;
  setQuery: (term: string) => void;
  children: React.ReactNode;
}) {
  const label =
    locale === "fr" ? "Entreprise, page ou lien" : "Company, page or URL";
  return (
    <div className={styles.filters}>
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {children}
    </div>
  );
}

export function WatchGallery(props: WatchProps) {
  const { watches, company, locale, changes, alerts } = props;
  const fr = locale === "fr";
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  if (company) {
    const pages = watches.filter((w) => w.domain === company);
    const sources = new Set(pages.map((w) => w.sourceUrl));
    const related = changes.filter((change) => sources.has(change.sourceUrl));
    const first = pages[0];
    return (
      <div className={styles.desk}>
        <Link className={styles.back} href={`/${locale}/app`}>
          ← {fr ? "Toutes les entreprises" : "All companies"}
        </Link>
        {first ? (
          <>
            <header className={styles.identity}>
              <Brand watch={first} />
              <div>
                <h2>{first.companyName}</h2>
                <span>{company}</span>
              </div>
            </header>
            {props.companyBrief}
            <nav
              className={styles.index}
              aria-label={fr ? "Sommaire" : "On this page"}
            >
              <a href="#pages">
                {fr ? "Pages suivies" : "Watched pages"} · {pages.length}
              </a>
              <a href="#updates">
                {fr ? "Changements" : "Changes"} · {related.length}
              </a>
            </nav>
            <section id="pages" className={styles.pages}>
              {pages.map((watch) => (
                <WatchedPage key={watch.id} watch={watch} controls={props} />
              ))}
            </section>
            <section id="updates">
              <h3>{fr ? "Changements récents" : "Recent changes"}</h3>
              <ChangeFeed
                locale={locale}
                country={props.country}
                demo={props.demo}
                changes={related}
              />
            </section>
          </>
        ) : (
          <p role="status">
            {fr
              ? "Vous ne suivez aucune page de cette entreprise."
              : "You are not watching any pages from this company."}
          </p>
        )}
      </div>
    );
  }
  const tips = (
    <SilentTips
      locale={locale}
      readingEnabled={props.readingEnabled}
      workspace
    />
  );
  if (!watches.length)
    return (
      <>
        <div className={styles.empty}>
          <h2>
            {fr
              ? "Quelle entreprise voulez-vous suivre ?"
              : "Which company would you like to follow?"}
          </h2>
          <p>
            {fr
              ? "Entrez son nom de domaine ou le lien d’une page. Vous choisirez ensuite les documents à surveiller."
              : "Enter its domain or a page URL, then choose which documents to watch."}
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className="btn-pill btn-accent"
              onClick={props.follow}
            >
              {fr ? "Suivre une entreprise" : "Follow a company"}
            </button>
            <button
              type="button"
              className="btn-pill btn-outline"
              onClick={props.guide}
            >
              {fr ? "Voir le guide" : "Quick guide"}
            </button>
          </div>
        </div>
        {tips}
      </>
    );
  const term = query.trim().toLowerCase();
  const groups = new Map<string, LiveSubscription[]>();
  for (const watch of watches) {
    if (
      !matchesQuery(watch, term) ||
      (category && watch.category !== category) ||
      (status && effectiveStatus(watch, props.disabled) !== status)
    )
      continue;
    const group = groups.get(watch.domain);
    if (group) group.push(watch);
    else groups.set(watch.domain, [watch]);
  }
  const categories = Array.from(new Set(watches.map((w) => w.category)));
  const statuses = Array.from(
    new Set(watches.map((w) => effectiveStatus(w, props.disabled))),
  );
  return (
    <div className={styles.desk}>
      <div className={styles.overview}>
        <h2>{fr ? "Entreprises suivies" : "Companies you follow"}</h2>
        <span>
          {fr ? "Alertes par e-mail" : "Email alerts"} · {alerts}
        </span>
      </div>
      <Filters locale={locale} query={query} setQuery={setQuery}>
        {(categories.length > 1 || category) && (
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            aria-label={fr ? "Catégorie" : "Category"}
          >
            <option value="">
              {fr ? "Toutes catégories" : "All categories"}
            </option>
            {categories.map((value) => (
              <option key={value} value={value}>
                {categoryName(value, locale)}
              </option>
            ))}
          </select>
        )}
        {(statuses.length > 1 || status) && (
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            aria-label={fr ? "Statut" : "Status"}
          >
            <option value="">{fr ? "Tous les statuts" : "All statuses"}</option>
            {statuses.map((value) => (
              <option key={value} value={value}>
                {statusName(value, locale)}
              </option>
            ))}
          </select>
        )}
      </Filters>
      {!groups.size && (
        <p role="status">
          {fr
            ? "Aucune page ne correspond à ces critères."
            : "No pages match these filters."}
        </p>
      )}
      <div className={styles.gallery}>
        {Array.from(groups, ([domain, pages]) => {
          const first = pages[0];
          if (!first) return null;
          const statuses = new Set(
            pages.map((w) => effectiveStatus(w, props.disabled)),
          );
          const pageCount = pages.length;
          return (
            <Link
              key={domain}
              prefetch={false}
              className={styles.tile}
              href={`/${locale}/app?company=${encodeURIComponent(domain)}`}
            >
              <Brand watch={first} />
              <strong>{first.companyName}</strong>
              <span className={styles.domain}>{domain}</span>
              <span className={styles.count}>
                {pageCount} {pageCount === 1 ? "page" : "pages"}{" "}
                <span aria-hidden="true">→</span>
              </span>
              {Array.from(statuses, (value) => (
                <span className={styles.status} data-state={value} key={value}>
                  {statusName(value, locale)}
                </span>
              ))}
            </Link>
          );
        })}
      </div>
      {tips}
    </div>
  );
}

function effectiveStatus(watch: LiveSubscription, disabled: boolean) {
  if (
    (disabled || watch.monitoringStatus === "paused") &&
    (watch.status === "active" || watch.status === "expiring")
  )
    return "paused";
  return watch.status;
}

function WatchedPage({
  watch,
  controls,
}: {
  watch: LiveSubscription;
  controls: WatchProps;
}) {
  const { locale, disabled, busy, selectedId, inspect, mutate } = controls;
  const fr = locale === "fr";
  const selected = selectedId === watch.id;
  const homepage =
    !documentLink(watch.sourceUrl) && URL.canParse(watch.sourceUrl)
      ? new URL(watch.sourceUrl).hostname
      : null;
  const status = effectiveStatus(watch, disabled);
  const category = categoryName(watch.category, locale);
  return (
    <article className={styles.page}>
      <div className={styles.overview}>
        <h3>{watch.documentTitle}</h3>
        <span className={styles.status} data-state={status}>
          {statusName(status, locale)}
        </span>
      </div>
      {category.toLowerCase() !== watch.documentTitle.toLowerCase() && (
        <div className={styles.domain}>{category}</div>
      )}
      <a
        className={styles.source}
        href={watch.sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        {watch.sourceUrl} ↗
      </a>
      <div className={styles.schedule}>
        {fr ? "Fin du suivi" : "Monitoring ends"} ·{" "}
        {displayDate(watch.expiresAt, locale)}
        {!controls.demo && (
          <CheckSchedule
            locale={locale}
            watch={watch}
            renderedAt={controls.renderedAt}
            disabled={disabled}
          />
        )}
      </div>
      <div className={styles.actions}>
        <button
          type="button"
          className="btn-pill btn-outline"
          disabled={busy || !(status === "active" || status === "expiring")}
          onClick={() => controls.check(watch.id)}
        >
          {controls.checkingId === watch.id
            ? fr
              ? "Vérification…"
              : "Checking…"
            : fr
              ? "Vérifier maintenant"
              : "Check now"}
        </button>
        <button
          type="button"
          className="btn-pill btn-outline"
          aria-expanded={selected}
          onClick={() => inspect(selected ? null : watch.id)}
        >
          {selected
            ? fr
              ? "Fermer"
              : "Close"
            : fr
              ? "Gérer le suivi"
              : "Manage watch"}
        </button>
      </div>
      {selected && (
        <div className={styles.manage}>
          {homepage && (
            <p>
              {fr
                ? "Seule la page d’accueil est suivie."
                : "Only the homepage is being watched."}{" "}
              <Link
                prefetch={false}
                href={cataloguePath(locale, homepage, ["tos"])}
              >
                {fr ? "Rechercher les CGU" : "Find the terms"}
              </Link>
            </p>
          )}
          <div className={styles.actions}>
            <button
              type="button"
              className="btn-pill btn-accent"
              disabled={busy || disabled}
              onClick={() => mutate(watch.id, "renew")}
            >
              {fr ? "Renouveler jusqu’au" : "Renew until"}{" "}
              {controls.renewal(watch)}
            </button>
            <button
              type="button"
              className="btn-pill btn-outline"
              disabled={
                busy ||
                watch.status === "expired" ||
                (watch.status === "paused" && disabled)
              }
              onClick={() =>
                mutate(watch.id, watch.status === "paused" ? "resume" : "pause")
              }
            >
              {watch.status === "paused"
                ? fr
                  ? "Reprendre"
                  : "Resume"
                : fr
                  ? "Mettre en pause"
                  : "Pause"}
            </button>
            <button
              type="button"
              className="btn-pill btn-outline"
              disabled={busy}
              onClick={() => mutate(watch.id, "cancel")}
            >
              {fr ? "Arrêter de suivre" : "Unfollow"}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

export function ChangeFeed({ locale, country, changes, demo }: FeedProps) {
  const fr = locale === "fr";
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("relevant");
  const term = query.trim().toLowerCase();
  const items = changes.map((change) => ({
    change,
    area: classifyChangeAreas(change.areas, country),
  }));
  const other = items.filter((item) => item.area === "other").length;
  const shown = items.filter(
    ({ change, area }) =>
      (!other ||
        scope === "all" ||
        (scope === "other" ? area === "other" : area !== "other")) &&
      matchesQuery(change, term),
  );
  if (!changes.length)
    return (
      <p className="notice-inline">
        {fr
          ? "Aucun changement détecté sur ces pages."
          : "No changes detected on these pages."}
      </p>
    );
  return (
    <div className={styles.desk}>
      {(changes.length > 1 || other > 0 || query) && (
        <Filters locale={locale} query={query} setQuery={setQuery}>
          {other > 0 && (
            <select
              value={scope}
              onChange={(event) => setScope(event.target.value)}
              aria-label={fr ? "Zone géographique" : "Region"}
            >
              <option value="relevant">
                {fr ? "Mon pays et cas généraux" : "My country and general"} (
                {changes.length - other})
              </option>
              <option value="other">
                {fr ? "Autres régions" : "Other regions"} ({other})
              </option>
              <option value="all">
                {fr ? "Toutes les régions" : "All regions"} ({changes.length})
              </option>
            </select>
          )}
        </Filters>
      )}
      {!shown.length && (
        <p role="status">
          {fr
            ? "Aucun changement pour ces critères."
            : "No changes match these filters."}
        </p>
      )}
      <div className={styles.changes}>
        {shown.map(({ change, area }) => {
          const domain = URL.canParse(change.sourceUrl)
            ? new URL(change.sourceUrl).hostname
            : "";
          return (
            <Link
              key={change.id}
              prefetch={false}
              href={`/${locale}/app/changes/${encodeURIComponent(change.id)}`}
              className={styles.preview}
            >
              <div className={styles.paper}>
                <div className={styles.byline}>
                  <CompanyLogo
                    size={32}
                    icon={catalogueIcon(domain)}
                    name={change.companyName}
                  />
                  <strong>{change.companyName}</strong>
                </div>
                <div className={styles.delta}>
                  <span>+{change.addedCount}</span>
                  <span>−{change.removedCount}</span>
                </div>
                <div className={styles.bar} aria-hidden="true">
                  <span style={{ flexGrow: change.addedCount }} />
                  <span style={{ flexGrow: change.removedCount }} />
                </div>
                <small>
                  {fr
                    ? "Lignes ajoutées et supprimées"
                    : "Lines added and removed"}
                </small>
              </div>
              <div className={styles.description}>
                <time dateTime={change.detectedAt}>
                  {displayDate(change.detectedAt, locale)}
                </time>
                <h3>
                  {demo && change.documentTitle === "Pricing"
                    ? categoryName("pricing", locale)
                    : change.documentTitle}
                </h3>
                {demo && (
                  <span className="badge badge-warn">
                    {fr ? "Exemple simulé" : "Simulated example"}
                  </span>
                )}
                {area !== "general" && (
                  <span className="badge badge-blue">
                    {area === "local"
                      ? fr
                        ? "Mon pays"
                        : "My country"
                      : fr
                        ? "Autre région"
                        : "Other region"}
                    {change.areas?.[0] &&
                      ` · ${areaName(change.areas[0], locale)}`}
                  </span>
                )}
                {change.summary && <p>{change.summary}</p>}
                <span className={styles.domain}>{change.sourceUrl}</span>
                <strong>
                  {fr ? "Comparer les versions" : "Compare versions"} →
                </strong>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
