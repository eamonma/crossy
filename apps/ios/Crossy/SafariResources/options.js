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
      unreadable: "Crossy couldn't read the crossword on this page.",
      unavailable: "Couldn't load this crossword from the site. Reload the page and try again.",
      signIn: {
        prompt: "Sign in to add puzzles to your Crossy library.",
        checking: "Checking your Crossy sign-in\u2026",
        needsAccess: "Crossy needs permission to reach its servers to sign you in.",
        finishInWindow: "Finish signing in with the window that opened, then reopen this popup.",
        finishInTab: "Enter the code from your email in the tab that opened."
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
        show: "Show the button",
        shown: "Shown. Reload the page to see the button."
      },
      siteAccess: {
        prompt: "Let Crossy read crossword sites to add puzzles.",
        turnOn: "Turn on",
        granted: "Access on. Reload the crossword page to add the crossword.",
        declined: "Still off. Allow Crossy for these sites, then tap again."
      }
    },
    options: {
      title: "Crossy settings",
      lede: "The extension talks to Crossy production, and you sign in from the popup.",
      pill: {
        heading: "On the page",
        lede: "Supported crossword pages show a small Play in Crossy button. Hide the button per site here, or from the button itself.",
        show: (args) => {
          switch (args.site) {
            case "guardian":
              return "Show Play in Crossy on The Guardian";
            case "nyt":
              return "Show Play in Crossy on The New York Times";
            case "cellsWords":
              return "Show Play in Crossy on washingtonpost.com";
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
        savedWithoutAccess: "Saved, but you didn't allow access to a host. Crossy asks again the next time.",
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
      fullAccountRequired: "Guests can't do that. Sign in first.",
      unknown: "Something went wrong. Try again."
    },
    someone: "Someone"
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
      pillCellsWordsLabel: options.pill.show({ site: "cellsWords" })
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
  var SITES = ["guardian", "nyt", "cells-words"];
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
  var WEB_ORIGIN = "https://crossy.party";
  var AUTH_CALLBACK_URL = `${WEB_ORIGIN}/auth/ext/callback`;
  var EMAIL_PAGE_URL = `${WEB_ORIGIN}/auth/ext/email`;

  // src/options.ts
  applyPageText(document, browserExtension.options.title, optionsText());
  if (false) wireLocalDev(document);
  var pillGuardianEl = document.getElementById(
    "pillGuardian"
  );
  var pillNytEl = document.getElementById("pillNyt");
  var pillCellsWordsEl = document.getElementById(
    "pillCellsWords"
  );
  async function initPillToggles() {
    const disabled = await loadPillDisabled();
    pillGuardianEl.checked = disabled.guardian !== true;
    pillNytEl.checked = disabled.nyt !== true;
    pillCellsWordsEl.checked = disabled["cells-words"] !== true;
  }
  pillGuardianEl.addEventListener("change", () => {
    void setPillDisabled("guardian", !pillGuardianEl.checked);
  });
  pillNytEl.addEventListener("change", () => {
    void setPillDisabled("nyt", !pillNytEl.checked);
  });
  pillCellsWordsEl.addEventListener("change", () => {
    void setPillDisabled("cells-words", !pillCellsWordsEl.checked);
  });
  void initPillToggles();
})();
