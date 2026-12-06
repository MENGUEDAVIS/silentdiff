/* SilentDiff v2 — Shared Interactive Prototype Controller
 * Handles: EN/FR i18n, Light/Dark theme, accessible mobile drawer,
 * and the 4-step Company-First Discovery flow (with loading, candidates, empty, error, direct URL).
 */

(function () {
  const root = document.documentElement;
  const params = new URLSearchParams(window.location.search);
  let lang = params.get("lang") === "fr" ? "fr" : "en";
  let theme = params.get("theme") === "dark" ? "dark" : "light";

  function applyThemeAndLang() {
    root.setAttribute("data-theme", theme);
    root.setAttribute("lang", lang);

    document.querySelectorAll("[data-en]").forEach((el) => {
      const val = el.getAttribute("data-" + lang);
      if (val !== null) el.textContent = val;
    });
    document.querySelectorAll("[data-placeholder-en]").forEach((el) => {
      const val = el.getAttribute("data-placeholder-" + lang);
      if (val !== null) el.setAttribute("placeholder", val);
    });

    document.querySelectorAll("[data-lang-toggle]").forEach((btn) => {
      btn.textContent = lang === "en" ? "FR" : "EN";
    });
    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      btn.textContent =
        theme === "light"
          ? lang === "en"
            ? "Dark"
            : "Sombre"
          : lang === "en"
            ? "Light"
            : "Clair";
    });
    window.dispatchEvent(new CustomEvent("silentdiff:i18n", { detail: { lang, theme } }));
  }

  document.addEventListener("click", (e) => {
    const langBtn = e.target.closest("[data-lang-toggle]");
    if (langBtn) {
      lang = lang === "en" ? "fr" : "en";
      applyThemeAndLang();
      return;
    }
    const themeBtn = e.target.closest("[data-theme-toggle]");
    if (themeBtn) {
      theme = theme === "light" ? "dark" : "light";
      applyThemeAndLang();
      return;
    }
    const menuBtn = e.target.closest("[data-mobile-menu-btn]");
    if (menuBtn) {
      const drawer = document.getElementById("mobile-drawer");
      if (drawer) {
        const expanded = menuBtn.getAttribute("aria-expanded") === "true";
        menuBtn.setAttribute("aria-expanded", String(!expanded));
        drawer.hidden = expanded;
      }
    }
  });

  // Reusable Company-First Discovery Widget
  window.initSilentDiffDiscovery = function initSilentDiffDiscovery(containerId) {
    const host = document.getElementById(containerId);
    if (!host) return;

    const CATEGORIES = [
      { id: "tos", en: "Terms of Service", fr: "Conditions d'utilisation" },
      { id: "privacy", en: "Privacy & Data", fr: "Confidentialité et données" },
      { id: "pricing", en: "Pricing & Plans", fr: "Tarifs et forfaits" },
      { id: "api", en: "API & Documentation", fr: "API et documentation" },
      { id: "licenses", en: "Licenses & Policies", fr: "Licences et politiques" },
      { id: "other", en: "Other public changes", fr: "Autres changements publics" },
    ];

    const CANDIDATES_BY_CAT = {
      tos: [
        {
          titleEn: "Terms of Service",
          titleFr: "Conditions générales d'utilisation",
          descEn: "Main user agreement, termination clauses, and dispute resolution.",
          descFr: "Contrat principal, clauses de résiliation et règlement des litiges.",
          path: "/legal/terms",
          region: "Global · EN",
          shared: true,
        },
        {
          titleEn: "Service-Specific Terms (EU)",
          titleFr: "Conditions spécifiques aux services (UE)",
          descEn: "Regional addendum for European business and consumer accounts.",
          descFr: "Avenant régional pour les comptes professionnels et particuliers en Europe.",
          path: "/eu/legal/service-terms",
          region: "EU · EN/FR",
          shared: false,
        },
      ],
      privacy: [
        {
          titleEn: "Privacy Policy",
          titleFr: "Politique de confidentialité",
          descEn: "Data retention, third-party sharing, AI training opt-out, and user rights.",
          descFr: "Conservation des données, partage tiers, refus d'entraînement IA et droits.",
          path: "/privacy",
          region: "Global · EN",
          shared: true,
        },
      ],
      pricing: [
        {
          titleEn: "Pricing & Plan Limits",
          titleFr: "Tarifs et limites des forfaits",
          descEn: "Monthly seat pricing, free tier quotas, and overage billing terms.",
          descFr: "Tarifs mensuels, quotas gratuits et conditions de dépassement.",
          path: "/pricing",
          region: "USD · EN",
          shared: true,
        },
      ],
      api: [
        {
          titleEn: "API Rate Limits & Deprecations",
          titleFr: "Limites API et dépréciations",
          descEn: "Authentication changes, rate limits, and sunset timelines.",
          descFr: "Changements d'authentification, limites d'appels et dates de fin de support.",
          path: "/docs/api/limits",
          region: "Docs · EN",
          shared: false,
        },
      ],
      licenses: [
        {
          titleEn: "Acceptable Use & Licensing",
          titleFr: "Utilisation acceptable et licences",
          descEn: "Permitted commercial use, redistribution rules, and restrictions.",
          descFr: "Usage commercial autorisé, règles de redistribution et restrictions.",
          path: "/legal/acceptable-use",
          region: "Global · EN",
          shared: false,
        },
      ],
      other: [
        {
          titleEn: "Public Changelog & Announcements",
          titleFr: "Journal des modifications publiques",
          descEn: "Major product and policy announcements published by the company.",
          descFr: "Annonces majeures de produits et de politiques publiées par l'entreprise.",
          path: "/changelog",
          region: "Global · EN",
          shared: false,
        },
      ],
    };

    const selectedCats = new Set(["tos", "pricing"]);
    let directMode = false;
    let step = "start"; // start | loading | results | email | empty | error
    let selectedDocs = new Set([0]);
    let lastCandidates = [];

    const elDomain = host.querySelector("[data-domain-input]");
    const elCatGrid = host.querySelector("[data-cat-grid]");
    const elCatCount = host.querySelector("[data-cat-count]");
    const elDiscoverBtn = host.querySelector("[data-discover-btn]");
    const elDirectToggle = host.querySelector("[data-direct-toggle]");
    const elStepStart = host.querySelector('[data-step="start"]');
    const elStepLoading = host.querySelector('[data-step="loading"]');
    const elStepResults = host.querySelector('[data-step="results"]');
    const elStepEmail = host.querySelector('[data-step="email"]');
    const elCandList = host.querySelector("[data-candidates]");
    const elCandTitle = host.querySelector("[data-company-heading]");
    const elDocCount = host.querySelector("[data-doc-count]");
    const elContinueBtn = host.querySelector("[data-continue-btn]");
    const elStateNotice = host.querySelector("[data-state-notice]");

    function setStep(next) {
      step = next;
      [elStepStart, elStepLoading, elStepResults, elStepEmail].forEach((el) => {
        if (el) el.hidden = el.getAttribute("data-step") !== next;
      });
      host.querySelectorAll("[data-stepper-item]").forEach((s) => {
        const key = s.getAttribute("data-stepper-item");
        s.classList.toggle("is-active", key === next || (next === "loading" && key === "results"));
      });
    }

    function renderCategories() {
      if (!elCatGrid) return;
      elCatGrid.replaceChildren();
      CATEGORIES.forEach((cat) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cat-btn";
        btn.setAttribute("aria-pressed", String(selectedCats.has(cat.id)));
        const label = document.createElement("span");
        label.textContent = lang === "fr" ? cat.fr : cat.en;
        const chk = document.createElement("span");
        chk.className = "cat-check";
        chk.setAttribute("aria-hidden", "true");
        chk.textContent = "✓";
        btn.append(label, chk);
        btn.onclick = () => {
          if (selectedCats.has(cat.id)) {
            selectedCats.delete(cat.id);
          } else if (selectedCats.size < 2) {
            selectedCats.add(cat.id);
          }
          renderCategories();
        };
        elCatGrid.append(btn);
      });
      if (elCatCount) {
        elCatCount.textContent =
          lang === "fr"
            ? `${selectedCats.size} / 2 catégories sélectionnées`
            : `${selectedCats.size} / 2 categories selected`;
      }
      if (elDiscoverBtn) {
        const hasDomain = elDomain && elDomain.value.trim().length > 2;
        elDiscoverBtn.disabled = !hasDomain || (!directMode && selectedCats.size === 0);
      }
    }

    function renderCandidates(domain) {
      if (!elCandList) return;
      elCandList.replaceChildren();
      const cleanHost = domain.replace(/^https?:\/\//i, "").split("/")[0] || "example.com";

      if (cleanHost === "empty.example") {
        if (elStateNotice) {
          elStateNotice.className = "notice-box notice-warn";
          elStateNotice.textContent =
            lang === "fr"
              ? "Aucun document public vérifié n'a été trouvé pour ce domaine. Essayez une URL directe."
              : "No verified public documents were found on this domain. Try submitting a direct document URL.";
        }
        elContinueBtn.disabled = true;
        return;
      }

      if (cleanHost === "blocked.example") {
        if (elStateNotice) {
          elStateNotice.className = "notice-box notice-err";
          elStateNotice.textContent =
            lang === "fr"
              ? "Ce domaine bloque l'accès automatisé ou renvoie vers un hôte externe non vérifié. Aucun moniteur n'a été créé."
              : "This domain blocks automated checks or redirects to an unverified external host. No monitor was created.";
        }
        elContinueBtn.disabled = true;
        return;
      }

      if (elStateNotice) {
        elStateNotice.className = "notice-box";
        elStateNotice.textContent =
          lang === "fr"
            ? "Résultats de démonstration uniquement. En mode réel, chaque lien est vérifié sur le domaine officiel avant confirmation."
            : "Demo candidates only. In live mode, each URL is verified on the official company domain before confirmation.";
      }

      lastCandidates = directMode
        ? [
            {
              titleEn: "Submitted Direct Document",
              titleFr: "Document direct soumis",
              descEn: "Verified public HTTPS document submitted directly.",
              descFr: "Document public HTTPS soumis directement.",
              url: domain.startsWith("http") ? domain : "https://" + domain,
              region: "Direct · HTTPS",
              shared: false,
            },
          ]
        : [...selectedCats].flatMap((catId) =>
            (CANDIDATES_BY_CAT[catId] || []).map((c) => ({
              ...c,
              url: `https://${cleanHost}${c.path}`,
            }))
          );

      selectedDocs = new Set(lastCandidates.length ? [0] : []);
      renderCandidateRows();
    }

    function renderCandidateRows() {
      elCandList.replaceChildren();
      lastCandidates.forEach((c, idx) => {
        const label = document.createElement("label");
        label.className = "candidate-item" + (selectedDocs.has(idx) ? " is-selected" : "");
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = selectedDocs.has(idx);
        cb.onchange = () => {
          if (cb.checked) {
            if (selectedDocs.size >= 3) {
              cb.checked = false;
              return;
            }
            selectedDocs.add(idx);
          } else {
            selectedDocs.delete(idx);
          }
          renderCandidateRows();
        };

        const body = document.createElement("div");
        const head = document.createElement("div");
        head.className = "candidate-head";

        const title = document.createElement("span");
        title.className = "candidate-title";
        title.textContent = lang === "fr" ? c.titleFr : c.titleEn;

        const reg = document.createElement("span");
        reg.className = "badge badge-neutral";
        reg.textContent = c.region;

        head.append(title, reg);
        if (c.shared) {
          const sh = document.createElement("span");
          sh.className = "badge badge-ok";
          sh.textContent = lang === "fr" ? "Déjà suivi · suivi instantané" : "Already monitored · instant follow";
          head.append(sh);
        }

        const desc = document.createElement("p");
        desc.className = "candidate-desc";
        desc.textContent = lang === "fr" ? c.descFr : c.descEn;

        const url = document.createElement("div");
        url.className = "candidate-url mono";
        url.textContent = c.url;

        body.append(head, desc, url);
        label.append(cb, body);
        elCandList.append(label);
      });

      if (elDocCount) {
        elDocCount.textContent =
          lang === "fr"
            ? `${selectedDocs.size} / 3 documents sélectionnés`
            : `${selectedDocs.size} / 3 documents selected`;
      }
      if (elContinueBtn) {
        elContinueBtn.disabled = selectedDocs.size === 0;
      }
    }

    if (elDomain) elDomain.addEventListener("input", renderCategories);

    if (elDirectToggle) {
      elDirectToggle.addEventListener("click", () => {
        directMode = !directMode;
        const catWrap = host.querySelector("[data-cat-wrap]");
        if (catWrap) catWrap.hidden = directMode;
        if (elDomain) {
          elDomain.value = "";
          elDomain.placeholder = directMode
            ? "https://stripe.com/legal/ssa"
            : "stripe.com";
          elDomain.focus();
        }
        elDirectToggle.textContent = directMode
          ? lang === "fr"
            ? "Revenir à la recherche par entreprise"
            : "Switch back to company discovery"
          : lang === "fr"
            ? "Utiliser une URL directe"
            : "Use direct document URL";
        renderCategories();
      });
    }

    if (elDiscoverBtn) {
      elDiscoverBtn.addEventListener("click", () => {
        const domain = elDomain.value.trim();
        if (!domain) return;
        setStep("loading");
        const items = host.querySelectorAll(".progress-item");
        items.forEach((it) => it.classList.remove("is-done"));
        setTimeout(() => items[0] && items[0].classList.add("is-done"), 180);
        setTimeout(() => items[1] && items[1].classList.add("is-done"), 420);
        setTimeout(() => {
          items[2] && items[2].classList.add("is-done");
          if (elCandTitle) elCandTitle.textContent = domain;
          renderCandidates(domain);
          setStep("results");
        }, 680);
      });
    }

    host.querySelectorAll("[data-back-start]").forEach((btn) =>
      btn.addEventListener("click", () => setStep("start"))
    );
    if (elContinueBtn) {
      elContinueBtn.addEventListener("click", () => setStep("email"));
    }

    document.querySelectorAll("[data-quick-company]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (elDomain) {
          elDomain.value = btn.getAttribute("data-quick-company");
          directMode = false;
          const catWrap = host.querySelector("[data-cat-wrap]");
          if (catWrap) catWrap.hidden = false;
          setStep("start");
          renderCategories();
          elDomain.focus();
        }
      });
    });

    window.addEventListener("silentdiff:i18n", () => {
      renderCategories();
      if (step === "results") renderCandidateRows();
    });

    renderCategories();
    setStep("start");
  };

  applyThemeAndLang();
})();
