"use strict";
(() => {
  // ../../packages/copy/generated/extension.ts
  var browserExtension = {
    store: {
      description: "Add the crossword on the page you are reading to your Crossy library."
    },
    toolbar: {
      title: "Add to Crossy"
    },
    popup: {
      looking: "Looking for a crossword on this page.",
      found: "Crossword found on this page.",
      unsupported: "Not a supported puzzle page.",
      noPuzzle: "No crossword found on this page.",
      unreadable: "Found a crossword, but Crossy couldn't read it.",
      unavailable: "Couldn't load this crossword from the site. Reload the page and try again.",
      signIn: {
        prompt: "Sign in to add puzzles to your Crossy library.",
        checking: "Checking your Crossy sign-in\u2026",
        needsAccess: "Crossy needs permission to reach its servers to sign you in.",
        finishInWindow: "Finish signing in in the window that opened, then reopen this popup."
      },
      connect: {
        webAccount: (args) => "You're signed in to Crossy on the web as " + args.name + ".",
        continueAs: (args) => "Continue as " + args.name,
        otherAccount: "Use a different account"
      },
      mismatch: {
        warning: (args) => "crossy.party is signed in as " + args.name + ", a different account. Puzzles you add here will not appear in that library.",
        switchAccount: (args) => "Switch to " + args.name
      },
      identity: {
        signedIn: (args) => "Signed in as " + args.name,
        signedInWithEmail: (args) => "Signed in as " + args.name + " (" + args.email + ")"
      },
      ingest: {
        needsAccess: "Crossy needs permission to reach the API to add this puzzle."
      },
      pillHidden: {
        status: "On-page button hidden here.",
        show: "Show it",
        shown: "Shown. Reload the page to see it."
      },
      siteAccess: {
        prompt: "Let Crossy read crossword sites to add puzzles.",
        turnOn: "Turn on",
        granted: "Access on. Reload the crossword page to add it.",
        declined: "Still off. Allow Crossy for these sites, then tap again."
      }
    },
    options: {
      title: "Crossy settings",
      lede: "The extension talks to Crossy production, and you sign in from the popup.",
      pill: {
        heading: "On the page",
        lede: "Supported crossword pages show a small Play in Crossy button. Hide it per site here, or from the button itself.",
        show: (args) => {
          switch (args.site) {
            case "guardian":
              return "Show Play in Crossy on The Guardian";
            case "nyt":
              return "Show Play in Crossy on The New York Times";
            default:
              return "Show Play in Crossy on this site";
          }
        }
      },
      advanced: {
        heading: "Advanced \xB7 local development",
        lede: "Overrides for running against a local stack. Leave every field empty for production.",
        apiBase: "API base override",
        authBase: "Auth base override (Supabase)",
        publishableKey: "Publishable key override",
        save: "Save",
        reset: "Reset to production defaults",
        badApiBase: "The API base override must be an http(s) URL.",
        badAuthBase: "The auth base override must be an http(s) URL.",
        saved: "Saved.",
        savedWithoutAccess: "Saved, but a host permission was declined; you will be asked again on use.",
        wasReset: "Reset to production defaults."
      }
    }
  };
  var common = {
    appName: "Crossy",
    signOut: "Sign out",
    errors: {
      network: "Couldn't reach Crossy. Check your connection and try again.",
      unauthorized: "Your sign-in expired. Sign in again.",
      fullAccountRequired: "This needs a signed-in account.",
      unknown: "Something went wrong. Try again."
    }
  };

  // src/page-text.ts
  function optionsText() {
    const options = browserExtension.options;
    return {
      lede: options.lede,
      pillHeading: options.pill.heading,
      pillLede: options.pill.lede,
      pillGuardianLabel: options.pill.show({ site: "guardian" }),
      pillNytLabel: options.pill.show({ site: "nyt" }),
      advancedHeading: options.advanced.heading,
      advancedLede: options.advanced.lede,
      apiBaseLabel: options.advanced.apiBase,
      authBaseLabel: options.advanced.authBase,
      publishableKeyLabel: options.advanced.publishableKey,
      save: options.advanced.save,
      reset: options.advanced.reset
    };
  }
  function applyPageText(doc, title, text) {
    doc.title = title;
    for (const lockup of doc.querySelectorAll(".lockup"))
      lockup.setAttribute("aria-label", common.appName);
    for (const [id, value] of Object.entries(text)) {
      const el = doc.getElementById(id);
      if (el !== null) el.textContent = value;
    }
  }

  // src/pill/toggle.ts
  var PILL_DISABLED_KEY = "pillDisabled";
  var SITES = ["guardian", "nyt"];
  function parsePillDisabled(raw) {
    if (typeof raw !== "object" || raw === null) return {};
    const disabled = {};
    for (const site of SITES) {
      if (raw[site] === true) disabled[site] = true;
    }
    return disabled;
  }
  async function loadPillDisabled() {
    const stored = await chrome.storage.local.get(PILL_DISABLED_KEY);
    return parsePillDisabled(stored[PILL_DISABLED_KEY]);
  }
  async function setPillDisabled(site, disabled) {
    const current = await loadPillDisabled();
    const next = { ...current };
    if (disabled) next[site] = true;
    else delete next[site];
    await chrome.storage.local.set({ [PILL_DISABLED_KEY]: next });
  }

  // src/settings.ts
  var DEFAULT_API_BASE = "https://rest.crossy.party";
  var DEFAULT_AUTH_BASE = "https://api.crossy.party";
  var WEB_ORIGIN = "https://crossy.party";
  var AUTH_CALLBACK_URL = `${WEB_ORIGIN}/auth/ext/callback`;
  var OVERRIDES_KEY = "overrides";
  async function loadOverrides() {
    const stored = await chrome.storage.local.get(OVERRIDES_KEY);
    const raw = stored[OVERRIDES_KEY];
    if (typeof raw !== "object" || raw === null) return {};
    const { apiBaseUrl, authBaseUrl, publishableKey } = raw;
    const overrides = {};
    if (typeof apiBaseUrl === "string" && apiBaseUrl !== "")
      overrides.apiBaseUrl = apiBaseUrl;
    if (typeof authBaseUrl === "string" && authBaseUrl !== "")
      overrides.authBaseUrl = authBaseUrl;
    if (typeof publishableKey === "string" && publishableKey !== "")
      overrides.publishableKey = publishableKey;
    return overrides;
  }
  async function saveOverrides(overrides) {
    await chrome.storage.local.set({ [OVERRIDES_KEY]: overrides });
  }
  async function clearOverrides() {
    await chrome.storage.local.remove(OVERRIDES_KEY);
  }
  function normalizeBaseUrl(input) {
    const trimmed = input.trim();
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      return null;
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return trimmed.replace(/\/+$/, "");
  }
  function originPattern(baseUrl) {
    const parsed = new URL(baseUrl);
    return `${parsed.protocol}//${parsed.hostname}/*`;
  }
  function requestOriginPermissions(baseUrls) {
    const origins = baseUrls.map(originPattern);
    return chrome.permissions.request({ origins });
  }

  // src/options.ts
  var apiBaseUrlEl = document.getElementById("apiBaseUrl");
  var authBaseUrlEl = document.getElementById(
    "authBaseUrl"
  );
  var publishableKeyEl = document.getElementById(
    "publishableKey"
  );
  var saveEl = document.getElementById("save");
  var resetEl = document.getElementById("reset");
  var statusEl = document.getElementById("status");
  var advanced = browserExtension.options.advanced;
  applyPageText(document, browserExtension.options.title, optionsText());
  async function init() {
    const overrides = await loadOverrides();
    apiBaseUrlEl.value = overrides.apiBaseUrl ?? "";
    authBaseUrlEl.value = overrides.authBaseUrl ?? "";
    publishableKeyEl.value = overrides.publishableKey ?? "";
    apiBaseUrlEl.placeholder = DEFAULT_API_BASE;
    authBaseUrlEl.placeholder = DEFAULT_AUTH_BASE;
  }
  saveEl.addEventListener("click", () => {
    const overrides = {};
    if (apiBaseUrlEl.value.trim() !== "") {
      const normalized = normalizeBaseUrl(apiBaseUrlEl.value);
      if (normalized === null) {
        statusEl.textContent = advanced.badApiBase;
        return;
      }
      overrides.apiBaseUrl = normalized;
    }
    if (authBaseUrlEl.value.trim() !== "") {
      const normalized = normalizeBaseUrl(authBaseUrlEl.value);
      if (normalized === null) {
        statusEl.textContent = advanced.badAuthBase;
        return;
      }
      overrides.authBaseUrl = normalized;
    }
    if (publishableKeyEl.value.trim() !== "") {
      overrides.publishableKey = publishableKeyEl.value.trim();
    }
    const toRequest = [overrides.apiBaseUrl, overrides.authBaseUrl].filter(
      (base) => base !== void 0
    );
    void (async () => {
      const granted = toRequest.length === 0 || await requestOriginPermissions(toRequest);
      await saveOverrides(overrides);
      statusEl.textContent = granted ? advanced.saved : advanced.savedWithoutAccess;
    })();
  });
  resetEl.addEventListener("click", () => {
    void (async () => {
      await clearOverrides();
      await init();
      statusEl.textContent = advanced.wasReset;
    })();
  });
  void init();
  var pillGuardianEl = document.getElementById(
    "pillGuardian"
  );
  var pillNytEl = document.getElementById("pillNyt");
  async function initPillToggles() {
    const disabled = await loadPillDisabled();
    pillGuardianEl.checked = disabled.guardian !== true;
    pillNytEl.checked = disabled.nyt !== true;
  }
  pillGuardianEl.addEventListener("change", () => {
    void setPillDisabled("guardian", !pillGuardianEl.checked);
  });
  pillNytEl.addEventListener("change", () => {
    void setPillDisabled("nyt", !pillNytEl.checked);
  });
  void initPillToggles();
})();
