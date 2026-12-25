"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  inventoryLimit,
  parseServices,
  searchServices,
  type Service,
  type PublicVersion,
} from "@/domain/footprint";
import type { ReadingForm } from "./ReadingForm";
import { FootprintSave } from "./FootprintSave";
import sprite from "./footprint.webp";
import marks from "@/data/footprint-logos.json";
import styles from "./Footprint.module.css";

type View = "pick" | "review" | "report";
type Props = {
  locale: "fr" | "en";
  country: string;
  countries: readonly { value: string; label: string }[];
  services: Service[];
  reading: boolean;
  canSave: boolean;
};

function Capture({ version, fr }: { version: PublicVersion; fr: boolean }) {
  return (
    <div className={styles.capture}>
      {fr ? "Version capturée le " : "Version captured on "}
      <time dateTime={version.captured}>
        {new Intl.DateTimeFormat(fr ? "fr" : "en", {
          dateStyle: "medium",
          timeZone: "UTC",
        }).format(new Date(version.captured))}
      </time>
      {" · "}
      <code title={version.sha256}>{version.sha256.slice(0, 12)}</code>
      {!version.recent && (
        <strong>{fr ? " · À revérifier" : " · Needs rechecking"}</strong>
      )}
    </div>
  );
}

function Ask({ service, fr }: { service: Service; fr: boolean }) {
  const [Question, setQuestion] = useState<typeof ReadingForm>();
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  async function loadQuestion() {
    setFailed(false);
    setLoading(true);
    try {
      const { ReadingForm } = await import("./ReadingForm");
      setQuestion(() => ReadingForm);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  const label = fr ? "Poser ma question" : "Ask my question";
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open && !Question && !loading) void loadQuestion();
      }}
    >
      <summary aria-label={label + " · " + service.name}>{label}</summary>
      {loading && (
        <p role="status">
          {fr ? "Ouverture du formulaire…" : "Opening the form…"}
        </p>
      )}
      {failed && (
        <p role="status">
          {fr
            ? "Connexion indisponible. Fermez puis rouvrez cette section pour réessayer."
            : "Connection unavailable. Close and reopen this section to retry."}
        </p>
      )}
      {Question && (
        <>
          <p>
            {fr
              ? "Précisez votre pays et votre situation sans numéro, code ni donnée personnelle. À l’envoi, SilentDiff analyse ce service et votre question en ligne. Le reste du bilan reste sur cet appareil."
              : "Include your country and situation without numbers, codes or personal details. When you submit, SilentDiff analyses this service and your question online. The rest of your checkup stays on this device."}
          </p>
          <Question
            locale={fr ? "fr" : "en"}
            kind="link"
            startWithQuestion
            initialService={service.readingName ?? service.name}
          />
        </>
      )}
    </details>
  );
}

function readingTip(service: Service, fr: boolean) {
  const titles = service.documents.map((doc) => doc.title).join(" ");
  if (/privacy|confidentialité|données personnelles/iu.test(titles))
    return fr
      ? "Cherchez comment demander une copie de vos données dans la politique de confidentialité."
      : "Check the privacy policy for how to request a copy of your data.";
  if (/pricing|tarifs?|fees|frais/iu.test(titles))
    return fr
      ? "Vérifiez les frais de votre offre et les conditions de renouvellement."
      : "Check your plan’s fees and renewal terms.";
  if (/terms|conditions|CGU/iu.test(titles))
    return fr
      ? "Avant de quitter le service, vérifiez comment fermer votre compte et ce que vous pourriez perdre."
      : "Before you leave, check how to close your account and what you could lose.";
  return fr
    ? "Vérifiez la date d’entrée en vigueur et les offres concernées."
    : "Check the effective date and which plans the document covers.";
}

function Mark({ service }: { service: Service }) {
  const [failed, setFailed] = useState(false);
  const size = 36;
  const { columns } = marks;
  return service.logo !== undefined && !failed ? (
    <span
      aria-hidden="true"
      style={{
        overflow: "hidden",
        display: "block",
        flexShrink: 0,
        width: size,
        height: size,
      }}
    >
      <img
        src={sprite.src}
        alt=""
        width={columns * size}
        style={{
          display: "block",
          maxWidth: "none",
          height: "auto",
          transform: `translate(${-(service.logo % columns) * size}px,${-Math.floor(service.logo / columns) * size}px)`,
        }}
        className={service.invert ? "logo-invert-dark" : undefined}
        onError={() => setFailed(true)}
      />
    </span>
  ) : (
    <span aria-hidden="true" className={styles.initials}>
      {service.name.slice(0, 2).toUpperCase()}
    </span>
  );
}

function ServicePages({
  list,
  fr,
  children,
}: {
  list: Service[];
  fr: boolean;
  children: (service: Service) => ReactNode;
}) {
  const [page, setPage] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  const size = 24;
  const last = Math.ceil(list.length / size) - 1;
  const current = Math.min(page, last);
  function go(next: number) {
    setPage(next);
    top.current?.focus();
    top.current?.scrollIntoView({ block: "start" });
  }
  return (
    <>
      <div ref={top} tabIndex={-1} className={styles.pages}>
        {last > 0 && (
          <span aria-live="polite">
            Page {current + 1} / {last + 1}
          </span>
        )}
      </div>
      {list.slice(current * size, (current + 1) * size).map(children)}
      {last > 0 && (
        <div className={styles.actions}>
          <button
            className="btn-pill btn-outline"
            disabled={!current}
            onClick={() => go(current - 1)}
          >
            ← {fr ? "Précédent" : "Previous"}
          </button>
          <button
            className="btn-pill btn-outline"
            disabled={current === last}
            onClick={() => go(current + 1)}
          >
            {fr ? "Suivant" : "Next"} →
          </button>
        </div>
      )}
    </>
  );
}

const emptyStats = {
  blocks: 0,
  added: 0,
  matched: 0,
  duplicates: 0,
  ignored: 0,
  corrections: 0,
  removed: 0,
  milliseconds: 0,
};
export function Footprint({
  locale,
  country,
  countries,
  services,
  reading,
  canSave,
}: Props) {
  const fr = locale === "fr";
  const [market, setMarket] = useState(country);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [limit, setLimit] = useState(12);
  const [resetCount, setResetCount] = useState(0);
  const [inventory, setInventory] = useState<Service[]>([]);
  const [selected, setSelected] = useState(new Set<string>());
  const [view, setView] = useState<View>("pick");
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<Service>();
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [stats, setStats] = useState(emptyStats);
  const [firstReport, setFirstReport] = useState<number>();
  const [firstPick, setFirstPick] = useState<number>();
  const start = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    start.current = performance.now();
    function back(event: PopStateEvent) {
      const target: unknown = event.state?.footprint;
      setView(target === "review" || target === "report" ? target : "pick");
      setConfirm(false);
      heading.current?.focus({ preventScroll: true });
    }
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  function show(next: View) {
    if (next === "report" && firstReport === undefined)
      setFirstReport(Math.round(performance.now() - start.current));
    // Store only the step, never names or choices.
    if (view !== next) window.history.pushState({ footprint: next }, "");
    setView(next);
    setConfirm(false);
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    });
  }
  const chosen = inventory.filter((s) => selected.has(s.id));
  const read = chosen.filter((s) => s.finding);
  const captured = chosen.filter(
    (s) => s.finding?.version || s.documents.some((d) => d.version),
  );
  const indexed = chosen.filter(
    (s) => s.documents.length || s.finding || s.recheck,
  );
  const save = canSave && (
    <FootprintSave
      key={view + resetCount}
      locale={locale}
      services={services}
      chosen={chosen}
      restore={(items) => {
        const existing = new Set(inventory.map((s) => s.id));
        const additions = items.filter((s) => !existing.has(s.id));
        if (additions.length + inventory.length > inventoryLimit) {
          window.alert(
            fr
              ? "Retirez des services avant de restaurer la sauvegarde."
              : "Remove services before restoring this selection.",
          );
          return;
        }
        setInventory([...inventory, ...additions]);
        setSelected(new Set([...selected, ...items.map((s) => s.id)]));
        show("report");
      }}
    />
  );
  const local = services.filter((s) => s.countries.includes(market));
  const suggestions = [
    ...local,
    ...services.filter((s) => !s.countries.length),
  ];
  const pool = query.trim() ? services : suggestions;
  const groups = [...new Set(pool.flatMap((s) => s.categories))];
  const matches = searchServices(pool, query).filter(
    (s) => !category || s.categories.includes(category),
  );

  function select(next: Set<string>) {
    if (next.size && firstPick === undefined)
      setFirstPick(Math.round(performance.now() - start.current));
    setSelected(next);
  }
  function toggle(service: Service) {
    const next = new Set(selected);
    if (next.has(service.id)) next.delete(service.id);
    else {
      next.add(service.id);
      if (!inventory.some((s) => s.id === service.id))
        setInventory([...inventory, service]);
    }
    select(next);
  }

  function remove(service: Service) {
    setStats({ ...stats, removed: stats.removed + 1 });
    setInventory(inventory.filter((s) => s.id !== service.id));
    if (selected.has(service.id)) toggle(service);
    if (editing === service) cancel();
    setNotice("");
  }
  function cancel() {
    setText("");
    setEditing(undefined);
    setNotice("");
  }
  function ingest() {
    const remaining = inventory.filter((s) => s !== editing);
    const before = performance.now();
    const { added, duplicates, ignored } = parseServices(
      services,
      text,
      remaining,
    );
    const elapsed = performance.now() - before;
    const replacement = added[0];
    if (
      editing &&
      (!replacement || added.length !== 1 || ignored || duplicates)
    ) {
      setNotice(
        fr
          ? "Indiquez un seul nom valide et différent des autres services."
          : "Enter one valid name that is not already in your list.",
      );
      return;
    }
    if (editing && replacement) {
      setInventory(inventory.map((s) => (s === editing ? replacement : s)));
      const next = new Set(selected);
      if (next.delete(editing.id)) next.add(replacement.id);
      setSelected(next);
    } else {
      if (added.length) setInventory([...added, ...inventory]);
    }
    if (added.length) cancel();
    const known = added.filter((s) => !s.id.startsWith("custom:")).length;
    setStats(
      editing
        ? { ...stats, corrections: stats.corrections + 1 }
        : {
            ...stats,
            blocks: stats.blocks + 1,
            added: stats.added + added.length,
            matched: stats.matched + known,
            duplicates: stats.duplicates + duplicates,
            ignored: stats.ignored + ignored,
            milliseconds: stats.milliseconds + elapsed,
          },
    );
    setNotice(
      fr
        ? `Ajouts ou corrections : ${added.length} · Reconnus : ${known} · Doublons : ${duplicates} · Lignes écartées : ${ignored}`
        : `Added or corrected: ${added.length} · Recognised: ${known} · Duplicates: ${duplicates} · Skipped: ${ignored}`,
    );
  }
  function clear() {
    setResetCount((value) => value + 1);
    cancel();
    setMarket(country);
    start.current = performance.now();
    setStats(emptyStats);
    setFirstReport(undefined);
    setFirstPick(undefined);
    setSelected(new Set());
    setInventory([]);
    setQuery("");
    setCategory("");
    setLimit(12);
    show("pick");
  }

  const metrics = (
    <details className={styles.metrics}>
      <summary>
        {fr ? "Mesures locales de cet essai" : "Local session measurements"}
      </summary>
      <p>
        {fr
          ? "Depuis l’ouverture ou le dernier effacement. Seuls les ajouts par texte sont comptés dans les blocs. Les correspondances restent à vérifier."
          : "Since opening or clearing this page. Blocks only count text imports. Matches still need review."}
      </p>
      <ul>
        <li>
          {fr ? "Première sélection" : "First selection"} ·{" "}
          {firstPick === undefined ? "—" : firstPick + " ms"}
        </li>
        <li>
          {fr ? "Premier bilan" : "First checkup"} ·{" "}
          {firstReport === undefined ? "—" : firstReport + " ms"}
        </li>
        <li>
          {fr ? "Blocs traités" : "Blocks processed"} · {stats.blocks}
        </li>
        <li>
          {fr ? "Correspondances / ajouts" : "Matches / additions"} ·{" "}
          {stats.matched} / {stats.added}
        </li>
        <li>
          {fr ? "Doublons / lignes écartées" : "Duplicates / skipped lines"} ·{" "}
          {stats.duplicates} / {stats.ignored}
        </li>
        <li>
          {fr ? "Corrections / retraits" : "Edits / removals"} ·{" "}
          {stats.corrections} / {stats.removed}
        </li>
        <li>
          {fr ? "Analyse du texte seule" : "Text processing only"} ·{" "}
          {stats.milliseconds.toFixed(1)} ms
        </li>
      </ul>
    </details>
  );
  const full = inventory.length >= inventoryLimit;
  const pick = view === "pick";
  const report = view === "report" && chosen.length > 0;
  const erase = confirm ? (
    <div className={styles.actions}>
      <button className="btn-pill btn-ink" onClick={clear}>
        {fr ? "Effacer sur cet appareil" : "Clear on this device"}
      </button>
      <button
        className="btn-pill btn-outline"
        onClick={() => setConfirm(false)}
      >
        {fr ? "Annuler" : "Cancel"}
      </button>
    </div>
  ) : (
    <button className={styles.link} onClick={() => setConfirm(true)}>
      {fr ? "Effacer le bilan local" : "Clear local checkup"}
    </button>
  );
  const review = fr ? "Ma sélection" : "My selection";
  const add = fr
    ? "Ajouter un service ou coller une liste"
    : "Add a service or paste a list";
  return (
    <div className={styles.root} translate="no">
      <div className={styles.top}>
        {pick ? (
          <span className={styles.label}>
            {fr ? "Mon empreinte numérique" : "My digital footprint"}
          </span>
        ) : (
          <button className={styles.link} onClick={() => show("pick")}>
            ← {fr ? "Choisir mes applications" : "Choose my apps"}
          </button>
        )}
        {pick && (
          <label className={styles.country}>
            {fr ? "Suggestions pour" : "Suggestions for"}
            <select
              value={market}
              onChange={(e) => {
                setMarket(e.target.value);
                setLimit(12);
                setCategory("");
              }}
            >
              <option value="">{fr ? "International" : "Worldwide"}</option>
              {countries.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <h1 tabIndex={-1} ref={heading}>
        {pick
          ? fr
            ? "Quelles applications utilisez-vous au quotidien ?"
            : "Which apps do you use every day?"
          : report
            ? fr
              ? "Mon bilan numérique"
              : "My digital checkup"
            : review}
      </h1>

      {full && !report && (
        <p role="status">
          {fr
            ? `Limite de ${inventoryLimit} services atteinte. Retirez un élément pour ajouter un autre service.`
            : `You've reached the ${inventoryLimit}-service limit. Remove an item to add another.`}
        </p>
      )}
      {pick ? (
        <>
          <p>
            {fr
              ? "Choisissez vos applis pour lire leurs conditions. Vos choix restent ici jusqu’au rechargement."
              : "Choose apps to read their terms. Your choices stay here until you reload."}
          </p>
          {save}
          {full && (
            <p role="status">
              {fr
                ? "Votre liste contient 1 500 services. Retirez un nom pour en ajouter un autre."
                : "Your list contains 1,500 services. Remove one to add another."}
            </p>
          )}
          <div className={styles.controls}>
            <label className={styles.search}>
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="10" cy="10" r="7" />
                <path d="m15 15 6 6" />
              </svg>
              <input
                type="search"
                aria-label={
                  fr ? "Rechercher une application" : "Search for an app"
                }
                placeholder={fr ? "Nom ou domaine" : "Name or domain"}
                spellCheck={false}
                autoComplete="off"
                autoCorrect="off"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(12);
                  setCategory("");
                }}
              />
            </label>
            <select
              aria-label={fr ? "Catégorie" : "Category"}
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setLimit(12);
              }}
            >
              <option value="">{fr ? "Catégories" : "Categories"}</option>
              {groups.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </div>
          <div className={styles.grid}>
            {matches.slice(0, limit).map((s) => (
              <button
                key={s.id}
                disabled={full && !inventory.includes(s)}
                aria-pressed={selected.has(s.id)}
                onClick={() => toggle(s)}
                className={styles.tile}
              >
                <Mark service={s} />
                <span>{s.name}</span>
              </button>
            ))}
          </div>
          {!matches.length && (
            <p role="status">
              {fr
                ? "Aucun résultat. Vous pouvez ajouter le nom vous-même."
                : "No matches. You can add the name yourself."}
            </p>
          )}
          <div className={styles.actions}>
            {matches.length > limit && (
              <button
                className="btn-pill btn-outline"
                onClick={() => setLimit(limit + 12)}
              >
                {fr ? "Voir plus" : "Show more"}
              </button>
            )}
            <button
              className={styles.link}
              onClick={() => {
                if (!text && !editing) setText(query);
                show("review");
              }}
            >
              + {add}
            </button>
          </div>
          {(inventory.length > 0 || text || query || stats.blocks > 0) && erase}
        </>
      ) : report ? (
        <>
          <div className={styles.summary}>
            <strong>
              {indexed.length} / {chosen.length}
            </strong>
            <div>
              {fr
                ? "Services avec une source publique"
                : "Services with a public source"}
              <div>
                {fr ? "Avec une version archivée" : "With an archived version"}{" "}
                · {captured.length} / {chosen.length}
              </div>
              <div>
                {fr ? "Avec un extrait commenté" : "With a reviewed excerpt"} ·{" "}
                {read.length} / {chosen.length}
              </div>
            </div>
          </div>
          <p>
            {fr
              ? "Les liens ↗ ouvrent les sites des éditeurs. Vérifiez le pays et l’offre. Les conditions décrivent ce que le service prévoit, sans établir ce qu’il a fait de vos données."
              : "Links ↗ open publisher sites. Check the country and plan. Terms describe policies and cannot tell you what actually happened to your data."}
          </p>
          {save}
          <ServicePages
            fr={fr}
            list={[...read, ...chosen.filter((s) => !s.finding)]}
          >
            {(s) => (
              <article className={styles.result} key={s.id}>
                <h2>
                  <Mark service={s} />
                  {s.name}
                </h2>
                {!s.finding && s.documents.length > 0 && (
                  <p>{readingTip(s, fr)}</p>
                )}
                {s.finding && (
                  <>
                    <small>
                      {s.finding.scope} ·{" "}
                      {s.finding.version
                        ? fr
                          ? "Extrait retrouvé dans la version archivée"
                          : "Excerpt matched in the archived version"
                        : fr
                          ? "Lecture éditoriale · version non confirmée"
                          : "Editorial reading · version unconfirmed"}
                    </small>
                    <p>{s.finding.text}</p>
                    <blockquote>{s.finding.quote}</blockquote>
                    <a
                      href={s.finding.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {fr ? "Lire la source" : "Read source"} ↗
                    </a>{" "}
                    · {s.finding.region} · {fr ? "Lu le" : "Read on"}{" "}
                    <time dateTime={s.finding.date}>
                      {new Intl.DateTimeFormat(locale, {
                        dateStyle: "medium",
                        timeZone: "UTC",
                      }).format(new Date(s.finding.date))}
                    </time>
                    {s.finding.version && (
                      <Capture version={s.finding.version} fr={fr} />
                    )}
                  </>
                )}
                {s.recheck && (
                  <p>
                    {fr ? "Extrait à revérifier." : "Excerpt needs review."}{" "}
                    <a
                      target="_blank"
                      rel="noopener noreferrer"
                      href={s.recheck}
                    >
                      {fr ? "Consulter la source" : "Check the source"} ↗
                    </a>
                  </p>
                )}
                {s.documents.length > 0 ? (
                  <details>
                    <summary>
                      {fr ? "Documents publics" : "Public documents"} (
                      {s.documents.length})
                    </summary>
                    {s.documents.map((doc) => (
                      <div key={doc.url}>
                        <a
                          href={doc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {doc.title} ↗
                        </a>{" "}
                        · {doc.region}
                        {doc.version && (
                          <Capture version={doc.version} fr={fr} />
                        )}
                      </div>
                    ))}
                  </details>
                ) : (
                  !s.finding &&
                  !s.recheck && (
                    <p>
                      {fr
                        ? "Aucune source dans ce bilan. Vérifiez le nom du service."
                        : "No source in this checkup. Check the service name."}
                    </p>
                  )
                )}
                {reading && s.domain && <Ask service={s} fr={fr} />}
              </article>
            )}
          </ServicePages>
          <div className={styles.actions}>
            <button
              className="btn-pill btn-accent"
              onClick={() => show("review")}
            >
              {fr ? "Modifier ma sélection" : "Edit my selection"}
            </button>
            {erase}
          </div>
          {metrics}
        </>
      ) : (
        <>
          <p>
            {fr
              ? "Tapez un nom ou collez les noms copiés depuis vos connexions Google, un par ligne. Évitez les liens et les identifiants. La liste reste en mémoire sur cette page, sans suivi ni ajout au profil."
              : "Type a name or paste names from your Google connections, one per line. Leave out links and identifiers. The list stays in memory on this page. Nothing is monitored or saved to your profile."}
          </p>
          <label>
            {editing ? (fr ? "Corriger le nom" : "Correct name") : add}
            <textarea
              ref={field}
              rows={editing ? 1 : 3}
              value={text}
              placeholder={"WhatsApp\nGoogle Drive"}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={150000}
              onChange={(e) => {
                setText(e.target.value);
                setNotice("");
              }}
            />
          </label>
          <div className={styles.actions}>
            <button
              className="btn-pill btn-ink"
              onClick={ingest}
              disabled={!text.trim() || (full && !editing)}
            >
              {editing
                ? fr
                  ? "Corriger"
                  : "Update"
                : fr
                  ? "Ajouter à la liste"
                  : "Add to list"}
            </button>
            {(text || editing) && (
              <button className={styles.link} onClick={cancel}>
                {fr ? "Annuler" : "Cancel"}
              </button>
            )}
          </div>
          <p role="status">{notice}</p>
          {full && (
            <p>
              {fr
                ? "Limite de 1 500 services atteinte. Vérifiez les lignes écartées."
                : "Limit of 1,500 services reached. Check the skipped lines."}
            </p>
          )}
          {metrics}
          {!inventory.length && (text || stats.blocks > 0) && erase}
          {!!inventory.length && (
            <>
              <div className={styles.top}>
                <button
                  className={styles.link}
                  onClick={() =>
                    select(
                      selected.size === inventory.length
                        ? new Set()
                        : new Set(inventory.map((s) => s.id)),
                    )
                  }
                >
                  {selected.size === inventory.length
                    ? fr
                      ? "Tout désélectionner"
                      : "Deselect all"
                    : fr
                      ? "Tout sélectionner"
                      : "Select all"}{" "}
                  ({inventory.length})
                </button>
                {erase}
              </div>
              <ServicePages fr={fr} list={inventory} key={inventory[0]?.id}>
                {(s) => (
                  <div key={s.id} className={styles.row}>
                    <label>
                      <input
                        type="checkbox"
                        checked={selected.has(s.id)}
                        onChange={() => toggle(s)}
                      />
                      <span>
                        {s.name}
                        <small>
                          {s.id.startsWith("custom:")
                            ? fr
                              ? "Nom à vérifier"
                              : "Check name"
                            : s.domain}
                        </small>
                      </span>
                    </label>
                    <button
                      className={styles.link}
                      disabled={!!text && editing !== s}
                      aria-label={(fr ? "Corriger " : "Edit ") + s.name}
                      onClick={() => {
                        setEditing(s);
                        setNotice("");
                        setText(s.name);
                        field.current?.focus();
                        field.current?.scrollIntoView({ block: "center" });
                      }}
                    >
                      {fr ? "Corriger" : "Edit"}
                    </button>
                    <button
                      className={styles.close}
                      aria-label={(fr ? "Retirer " : "Remove ") + s.name}
                      onClick={() => remove(s)}
                    >
                      ×
                    </button>
                  </div>
                )}
              </ServicePages>
            </>
          )}
        </>
      )}
      {!report && (
        <div className={styles.bar}>
          <div>
            {pick ? (
              <button className={styles.link} onClick={() => show("review")}>
                {review} ({chosen.length})
              </button>
            ) : (
              <span aria-live="polite">
                {chosen.length} / {inventory.length}
              </span>
            )}
            <button
              className="btn-pill btn-accent"
              disabled={!chosen.length}
              onClick={() => show("report")}
            >
              {fr ? "Voir mon bilan" : "View checkup"} →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
