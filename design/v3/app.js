/* SilentDiff v3. Shared Interactive Controller
 * Real company brand metadata fetched via Context.dev Brand API (2026-12-06).
 */

(function () {
  const root = document.documentElement;
  const params = new URLSearchParams(window.location.search);
  let lang = params.get("lang") === "fr" ? "fr" : "en";
  let theme = params.get("theme") === "dark" ? "dark" : "light";

  const BRANDS = {
    "stripe.com": {
      name: "Stripe",
      logo: "https://media.brand.dev/f84ec17d-0743-4adf-9692-5c8c7cf4c65f.svg",
      invertDark: false,
      docs: {
        tos: [{ titleEn: "Stripe Services Agreement", titleFr: "Contrat de services Stripe", descEn: "Main commercial agreement, account terms, and dispute resolution.", descFr: "Contrat principal, conditions de compte et reglement des litiges.", url: "https://stripe.com/legal/ssa", region: "Global, EN", shared: true }],
        privacy: [{ titleEn: "Stripe Privacy Policy", titleFr: "Politique de confidentialite Stripe", descEn: "Personal data handling, sub-processors, and regional privacy rights.", descFr: "Traitement des donnees personnelles, sous-traitants et droits regionaux.", url: "https://stripe.com/privacy", region: "Global, EN/FR", shared: true }],
        pricing: [{ titleEn: "Stripe Pricing & Fees", titleFr: "Tarifs et frais Stripe", descEn: "Card processing fees, billing tiers, and international conversion rates.", descFr: "Frais de paiement, paliers de facturation et taux internationaux.", url: "https://stripe.com/pricing", region: "Global, EN", shared: true }],
        api: [{ titleEn: "Stripe API Upgrades & Changelog", titleFr: "Mises a jour API Stripe", descEn: "Breaking changes, API versions, and deprecation notices.", descFr: "Changements incompatibles, versions API et avis de depreciation.", url: "https://docs.stripe.com/upgrades", region: "Docs, EN", shared: false }],
      },
    },
    "openai.com": {
      name: "OpenAI",
      logo: "https://media.brand.dev/a7b47394-c02c-46a9-91f9-1c4837404086.svg",
      invertDark: true,
      docs: {
        tos: [{ titleEn: "Terms of Use", titleFr: "Conditions d'utilisation", descEn: "Consumer and service terms, content ownership, and arbitration.", descFr: "Conditions d'usage, propriete du contenu et arbitrage.", url: "https://openai.com/policies/terms-of-use/", region: "Global, EN", shared: true }],
        privacy: [{ titleEn: "Privacy Policy", titleFr: "Politique de confidentialite", descEn: "Data retention, model training controls, and regional notices.", descFr: "Conservation des donnees, controles d'entrainement et mentions regionales.", url: "https://openai.com/policies/privacy-policy/", region: "Global, EN", shared: true }],
        pricing: [{ titleEn: "API & ChatGPT Pricing", titleFr: "Tarifs API et ChatGPT", descEn: "Token rates, subscription plans, and usage limits.", descFr: "Tarifs par token, abonnements et limites d'usage.", url: "https://openai.com/api/pricing/", region: "USD, EN", shared: true }],
      },
    },
    "github.com": {
      name: "GitHub",
      logo: "https://media.brand.dev/3b0c65ee-7044-4a6b-9d77-bf8c1e59e2fa.png",
      invertDark: true,
      docs: {
        tos: [{ titleEn: "GitHub Terms of Service", titleFr: "Conditions d'utilisation GitHub", descEn: "Repository rights, acceptable use, and account termination rules.", descFr: "Droits sur les depots, usage acceptable et cloture de compte.", url: "https://docs.github.com/site-policy/github-terms/github-terms-of-service", region: "Global, EN", shared: true }],
        privacy: [{ titleEn: "GitHub General Privacy Statement", titleFr: "Declaration de confidentialite GitHub", descEn: "How GitHub collects, uses, and shares account and telemetry data.", descFr: "Collecte, utilisation et partage des donnees de compte et telemetrie.", url: "https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement", region: "Global, EN", shared: true }],
        pricing: [{ titleEn: "GitHub Plans & Pricing", titleFr: "Forfaits et tarifs GitHub", descEn: "Team, Enterprise, Actions minutes, and Copilot billing.", descFr: "Forfaits Team, Enterprise, minutes Actions et Copilot.", url: "https://github.com/pricing", region: "USD, EN", shared: true }],
      },
    },
    "anthropic.com": {
      name: "Anthropic",
      logo: "https://media.brand.dev/dfc8aba1-bc98-4794-9071-5a33e460b0e5.svg",
      invertDark: true,
      docs: {
        tos: [{ titleEn: "Consumer & Commercial Terms", titleFr: "Conditions commerciales et particuliers", descEn: "Usage terms for Claude and the Anthropic API.", descFr: "Conditions d'utilisation de Claude et de l'API Anthropic.", url: "https://www.anthropic.com/legal/consumer-terms", region: "Global, EN", shared: true }],
        privacy: [{ titleEn: "Privacy Policy", titleFr: "Politique de confidentialite", descEn: "Data retention, safety review, and privacy rights.", descFr: "Conservation des donnees, revue securite et droits de confidentialite.", url: "https://www.anthropic.com/legal/privacy", region: "Global, EN", shared: true }],
        pricing: [{ titleEn: "Claude & API Pricing", titleFr: "Tarifs Claude et API", descEn: "Model pricing, prompt caching, and plan tiers.", descFr: "Tarifs des modeles, cache de prompt et forfaits.", url: "https://www.anthropic.com/pricing", region: "USD, EN", shared: false }],
      },
    },
    "notion.so": {
      name: "Notion",
      logo: "https://media.brand.dev/0a7f8891-c898-4781-9032-d0b2f53e15a5.svg",
      invertDark: true,
      docs: {
        tos: [{ titleEn: "Master Subscription Agreement", titleFr: "Contrat principal d'abonnement", descEn: "Workspace terms, customer data ownership, and billing.", descFr: "Conditions d'espace de travail, propriete des donnees et facturation.", url: "https://www.notion.so/terms", region: "Global, EN", shared: true }],
        privacy: [{ titleEn: "Privacy Policy", titleFr: "Politique de confidentialite", descEn: "Personal data processing, AI features, and regional compliance.", descFr: "Traitement des donnees, fonctions IA et conformite regionale.", url: "https://www.notion.so/privacy", region: "Global, EN", shared: true }],
        pricing: [{ titleEn: "Plans & Pricing", titleFr: "Forfaits et tarifs", descEn: "Free, Plus, Business, and AI add-on pricing.", descFr: "Forfaits Gratuit, Plus, Business et option IA.", url: "https://www.notion.so/pricing", region: "USD, EN", shared: false }],
      },
    },
  };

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
      btn.textContent = theme === "light"
        ? (lang === "en" ? "Dark" : "Sombre")
        : (lang === "en" ? "Light" : "Clair");
    });
    window.dispatchEvent(new CustomEvent("silentdiff:i18n", { detail: { lang, theme } }));
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-lang-toggle]")) {
      lang = lang === "en" ? "fr" : "en";
      applyThemeAndLang();
      return;
    }
    if (e.target.closest("[data-theme-toggle]")) {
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

  window.initRadarDiscovery = function initRadarDiscovery(containerId) {
    const host = document.getElementById(containerId);
    if (!host) return;

    const CATEGORIES = [
      { id: "tos", en: "Terms of Service", fr: "Conditions d'utilisation" },
      { id: "privacy", en: "Privacy & Data", fr: "Confidentialite et donnees" },
      { id: "pricing", en: "Pricing & Plans", fr: "Tarifs et forfaits" },
      { id: "api", en: "API & Documentation", fr: "API et documentation" },
      { id: "licenses", en: "Licenses & Policies", fr: "Licences et politiques" },
      { id: "other", en: "Other public changes", fr: "Autres changements publics" },
    ];

    const selectedCats = new Set(["tos", "pricing"]);
    let directMode = false;
    let step = "start";
    let selectedDocs = new Set([0]);
    let currentCandidates = [];

    const elDomain = host.querySelector("[data-domain-input]");
    const elCatGrid = host.querySelector("[data-cat-grid]");
    const elCatCount = host.querySelector("[data-cat-count]");
    const elDiscoverBtn = host.querySelector("[data-discover-btn]");
    const elDirectToggle = host.querySelector("[data-direct-toggle]");
    const elCandList = host.querySelector("[data-candidates]");
    const elCandTitle = host.querySelector("[data-company-heading]");
    const elDocCount = host.querySelector("[data-doc-count]");
    const elContinueBtn = host.querySelector("[data-continue-btn]");

    function setStep(next) {
      step = next;
      host.querySelectorAll("[data-step]").forEach((el) => {
        const match = el.getAttribute("data-step") === next;
        el.hidden = !match;
        if (match) {
          el.classList.remove("step-anim");
          void el.offsetWidth;
          el.classList.add("step-anim");
        }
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
          if (selectedCats.has(cat.id)) selectedCats.delete(cat.id);
          else if (selectedCats.size < 2) selectedCats.add(cat.id);
          renderCategories();
        };
        elCatGrid.append(btn);
      });
      if (elCatCount) {
        elCatCount.textContent = lang === "fr"
          ? `${selectedCats.size} sur 2 categories choisies`
          : `${selectedCats.size} of 2 categories selected`;
      }
      if (elDiscoverBtn) {
        const okDomain = elDomain && elDomain.value.trim().length > 2;
        elDiscoverBtn.disabled = !okDomain || (!directMode && selectedCats.size === 0);
      }
    }

    function buildCandidates(rawDomain) {
      const clean = rawDomain.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase();
      if (directMode) {
        return [{
          titleEn: "Submitted document",
          titleFr: "Document soumis directement",
          descEn: "Verified public HTTPS document ready for daily checks.",
          descFr: "Document public HTTPS pret pour la surveillance quotidienne.",
          url: rawDomain.startsWith("http") ? rawDomain : "https://" + rawDomain,
          region: "HTTPS",
          shared: false,
        }];
      }
      const brand = BRANDS[clean];
      if (brand) {
        const matched = [...selectedCats].flatMap((c) => brand.docs[c] || []);
        if (matched.length) return matched;
      }
      return [...selectedCats].map((c) => ({
        titleEn: `${clean} (${c.toUpperCase()})`,
        titleFr: `${clean} (${c.toUpperCase()})`,
        descEn: "Official public page discovered on the company domain.",
        descFr: "Page publique officielle decouverte sur le domaine de l'entreprise.",
        url: `https://${clean}/${c === "tos" ? "terms" : c}`,
        region: "Global",
        shared: false,
      }));
    }

    function renderCandidateRows() {
      if (!elCandList) return;
      elCandList.replaceChildren();
      currentCandidates.forEach((c, idx) => {
        const label = document.createElement("label");
        label.className = "candidate-item" + (selectedDocs.has(idx) ? " is-selected" : "");
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = selectedDocs.has(idx);
        cb.onchange = () => {
          if (cb.checked) {
            if (selectedDocs.size >= 3) { cb.checked = false; return; }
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
          sh.textContent = lang === "fr" ? "Deja suivi" : "Already tracked";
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
        elDocCount.textContent = lang === "fr"
          ? `${selectedDocs.size} sur 3 documents selectionnes`
          : `${selectedDocs.size} of 3 documents selected`;
      }
      if (elContinueBtn) elContinueBtn.disabled = selectedDocs.size === 0;
    }

    if (elDomain) elDomain.addEventListener("input", renderCategories);
    if (elDirectToggle) {
      elDirectToggle.addEventListener("click", () => {
        directMode = !directMode;
        const wrap = host.querySelector("[data-cat-wrap]");
        if (wrap) wrap.hidden = directMode;
        if (elDomain) {
          elDomain.value = "";
          elDomain.placeholder = directMode ? "https://stripe.com/legal/ssa" : "stripe.com";
          elDomain.focus();
        }
        elDirectToggle.textContent = directMode
          ? (lang === "fr" ? "Revenir a la recherche par entreprise" : "Back to company discovery")
          : (lang === "fr" ? "Utiliser une URL directe" : "Use a direct document URL");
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
          currentCandidates = buildCandidates(domain);
          selectedDocs = new Set(currentCandidates.length ? [0] : []);
          if (elCandTitle) elCandTitle.textContent = domain;
          renderCandidateRows();
          setStep("results");
        }, 650);
      });
    }

    host.querySelectorAll("[data-back-start]").forEach((b) => b.addEventListener("click", () => setStep("start")));
    if (elContinueBtn) elContinueBtn.addEventListener("click", () => setStep("email"));

    document.querySelectorAll("[data-quick-company]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (elDomain) {
          elDomain.value = btn.getAttribute("data-quick-company");
          directMode = false;
          const wrap = host.querySelector("[data-cat-wrap]");
          if (wrap) wrap.hidden = false;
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
