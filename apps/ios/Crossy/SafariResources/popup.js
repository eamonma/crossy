"use strict";
(() => {
  // ../../packages/copy/generated/extension.ts
  var plural = /* @__PURE__ */ new Intl.PluralRules("en");
  var integer = /* @__PURE__ */ new Intl.NumberFormat("en");
  var arrival = {
    welcome: {
      continueWith: (args) => {
        switch (args.provider) {
          case "apple":
            return "Continue with Apple";
          case "discord":
            return "Continue with Discord";
          case "hisbaan":
            return "Continue with Hisbaan";
          case "email":
            return "Continue with email";
          default:
            return "Continue";
        }
      },
      anotherWay: "Continue another way",
      anotherWayHint: "Sign in with Hisbaan, or get a one-time code by email.",
      signInFailed: "Sign-in didn't finish. Try again."
    },
    email: {
      back: "Back"
    }
  };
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
  var create = {
    error: {
      invalidPuzzle: "Crossy couldn't read a crossword from the page.",
      unsolvableSquare: "The puzzle has a square no letter can fill, so the puzzle can't be solved in Crossy.",
      rebusTooLong: (args) => {
        switch (plural.select(args.max)) {
          case "one":
            return "One square holds too many letters. Crossy allows " + integer.format(args.max) + " character in a square at most.";
          default:
            return "One square holds too many letters. Crossy allows " + integer.format(args.max) + " characters in a square at most.";
        }
      },
      oversizeGrid: (args) => "The grid is bigger than " + integer.format(args.size) + " by " + integer.format(args.size) + ", the largest size Crossy supports.",
      ambiguousSolution: "The puzzle has more than one answer for a square, which Crossy doesn't support yet.",
      degenerateGrid: "The grid has no squares to fill.",
      diagramless: "The puzzle is diagramless, which Crossy doesn't support yet.",
      solutionMissing: "The crossword's answers aren't published yet, so Crossy can't add the crossword.",
      unknownFormat: "Crossy can't read crosswords from the site yet."
    }
  };
  var pill = {
    play: "Play in Crossy",
    opening: "Opening Crossy\u2026",
    retry: "Couldn't reach Crossy. Try again.",
    finishInPopup: "Open Crossy to finish",
    refused: "Can't open this puzzle",
    hide: "Hide on this site"
  };

  // src/diagnostic.ts
  var PREFIX = "[Crossy]";
  var MAX_VALUE = 160;
  var SECRET_NAME = /token|authorization|cookie|email|password|secret|apikey/i;
  var URL_TEXT = /\bhttps?:\/\/[^\s"'<>]+/gi;
  var BEARER = /\bbearer\s+\S+/gi;
  var JWT = /\beyJ[\w-]*\.[\w-]*\.[\w-]*/g;
  var EMAIL = /[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[^\s@<>()"',;]+/g;
  var OPAQUE = /[A-Za-z0-9_\-+/=]{32,}/g;
  function originAndPath(url) {
    try {
      const parsed = new URL(url);
      return `${parsed.origin}${parsed.pathname}`;
    } catch {
      return "[url]";
    }
  }
  function scrub(value) {
    const clean = value.replace(URL_TEXT, originAndPath).replace(BEARER, "[redacted]").replace(JWT, "[redacted]").replace(EMAIL, "[email]").replace(OPAQUE, "[redacted]");
    return clean.length > MAX_VALUE ? `${clean.slice(0, MAX_VALUE)}\u2026` : clean;
  }
  function formatDiagnostic(where, detail) {
    const parts = Object.entries(detail).filter(
      ([name, value]) => value !== void 0 && value !== null && value !== "" && !SECRET_NAME.test(name)
    ).map(
      ([name, value]) => `${name}=${typeof value === "number" ? value : scrub(String(value))}`
    );
    return [`${PREFIX} ${where}:`, ...parts].join(" ");
  }
  function warnDiagnostic(where, detail) {
    console.warn(formatDiagnostic(where, detail));
  }

  // src/api.ts
  async function postPuzzle(apiBaseUrl, token, envelope) {
    const url = `${apiBaseUrl}/puzzles`;
    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json"
        },
        body: JSON.stringify(envelope)
      });
    } catch (e) {
      warnDiagnostic("ingest", { reason: "unreachable", url });
      throw e;
    }
    let body = null;
    try {
      body = await response.json();
    } catch {
    }
    if ((response.status === 201 || response.status === 200) && body !== null) {
      return { ok: true, puzzleId: body.puzzleId };
    }
    if (typeof body === "object" && body !== null && "error" in body) {
      const rejection = body;
      if (typeof rejection.error === "string") {
        warnDiagnostic("ingest", {
          status: response.status,
          code: rejection.error,
          message: typeof rejection.message === "string" ? rejection.message : null
        });
        return { ok: false, code: rejection.error };
      }
    }
    const code = `HTTP_${response.status}`;
    warnDiagnostic("ingest", { status: response.status, code });
    return { ok: false, code };
  }

  // src/auth/alignment.ts
  function alignmentState(session, web) {
    if (session === null) {
      return web === null ? { kind: "signed-out" } : { kind: "connect", provider: web.provider, name: web.displayName };
    }
    if (web === null) return { kind: "aligned" };
    if (session.userId !== null && session.userId !== web.userId) {
      return { kind: "mismatch", provider: web.provider, name: web.displayName };
    }
    return { kind: "aligned" };
  }

  // src/settings.ts
  var DEFAULT_API_BASE = "https://rest.crossy.party";
  var DEFAULT_AUTH_BASE = "https://api.crossy.party";
  var WEB_ORIGIN = "https://crossy.party";
  function playIntentUrl(puzzleId) {
    return `${WEB_ORIGIN}/puzzles?play=${encodeURIComponent(puzzleId)}`;
  }
  function appPlayUrl(puzzleId) {
    return `crossy://play/${encodeURIComponent(puzzleId)}`;
  }
  function selectPlayUrl(userAgent) {
    return /iP(hone|ad|od)/.test(userAgent) ? appPlayUrl : playIntentUrl;
  }
  var AUTH_CALLBACK_URL = `${WEB_ORIGIN}/auth/ext/callback`;
  var EMAIL_PAGE_URL = `${WEB_ORIGIN}/auth/ext/email`;
  var DEFAULT_PUBLISHABLE_KEY = "sb_publishable_Ms9_XHXO1KwRAbtxM0JrSA_drJ0r7Pd";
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
  async function loadBases(dev) {
    const overrides = dev ? await loadOverrides() : {};
    return {
      apiBaseUrl: overrides.apiBaseUrl ?? DEFAULT_API_BASE,
      authBaseUrl: overrides.authBaseUrl ?? DEFAULT_AUTH_BASE,
      publishableKey: overrides.publishableKey ?? DEFAULT_PUBLISHABLE_KEY
    };
  }
  function originPattern(baseUrl) {
    const parsed = new URL(baseUrl);
    return `${parsed.protocol}//${parsed.hostname}/*`;
  }
  function requestOriginPermissions(baseUrls) {
    const origins = baseUrls.map(originPattern);
    return chrome.permissions.request({ origins });
  }
  var pictureOrigins = (pictures) => [
    ...new Set(pictures.map(({ url }) => new URL(url).origin))
  ];
  var REFUSED_KEY = "picturesRefused";
  async function refusedPictures() {
    const stored = await chrome.storage.local.get(REFUSED_KEY);
    const raw = stored[REFUSED_KEY];
    return Array.isArray(raw) ? raw.filter((one) => typeof one === "string") : [];
  }
  async function requestIngestPermissions(apiBaseUrl, pictures) {
    const allowed = await requestOriginPermissions([apiBaseUrl, ...pictures]);
    if (pictures.length === 0) return allowed;
    const goesOn = allowed || await chrome.permissions.contains({
      origins: [originPattern(apiBaseUrl)]
    });
    if (goesOn) {
      const others = (await refusedPictures()).filter(
        (one) => !pictures.includes(one)
      );
      await chrome.storage.local.set({
        [REFUSED_KEY]: allowed ? others : [...others, ...pictures]
      });
    }
    return goesOn;
  }
  function signInOrigins(method, bases2) {
    const servers = [bases2.authBaseUrl, bases2.apiBaseUrl];
    return method === "email" ? [...servers, WEB_ORIGIN] : servers;
  }
  var PUZZLE_SITE_ORIGINS = [
    "https://www.nytimes.com/*",
    "https://www.theguardian.com/*",
    "https://theguardian.com/*",
    "https://*.amuselabs.com/*",
    "https://www.washingtonpost.com/*"
  ];
  function requestPuzzleSitePermissions() {
    return chrome.permissions.request({ origins: [...PUZZLE_SITE_ORIGINS] });
  }
  function hasPuzzleSitePermissions() {
    return chrome.permissions.contains({ origins: [...PUZZLE_SITE_ORIGINS] });
  }

  // src/auth/flow.ts
  var SUPABASE_PROVIDER = {
    discord: "discord",
    apple: "apple",
    hisbaan: "custom:hisbaan"
  };
  function isSignInMethod(value) {
    return value === "email" || typeof value === "string" && Object.hasOwn(SUPABASE_PROVIDER, value);
  }

  // src/auth/store.ts
  var SESSION_KEY = "authSession";
  var WEB_IDENTITY_KEY = "webIdentity";
  function chromeLocalArea() {
    return {
      get: (key) => chrome.storage.local.get(key),
      set: (items) => chrome.storage.local.set(items),
      remove: (key) => chrome.storage.local.remove(key)
    };
  }
  function chromeSessionArea() {
    return {
      get: (key) => chrome.storage.session.get(key),
      set: (items) => chrome.storage.session.set(items),
      remove: (key) => chrome.storage.session.remove(key)
    };
  }
  async function loadSession(area) {
    const stored = await area.get(SESSION_KEY);
    const raw = stored[SESSION_KEY];
    if (typeof raw !== "object" || raw === null) return null;
    const s = raw;
    if (typeof s.accessToken !== "string" || s.accessToken === "") return null;
    if (typeof s.refreshToken !== "string" || s.refreshToken === "") return null;
    if (typeof s.expiresAt !== "number") return null;
    return {
      accessToken: s.accessToken,
      refreshToken: s.refreshToken,
      expiresAt: s.expiresAt,
      userId: typeof s.userId === "string" ? s.userId : null,
      email: typeof s.email === "string" ? s.email : null,
      displayName: typeof s.displayName === "string" ? s.displayName : common.someone
    };
  }
  async function loadWebIdentity(area) {
    const stored = await area.get(WEB_IDENTITY_KEY);
    const raw = stored[WEB_IDENTITY_KEY];
    if (typeof raw !== "object" || raw === null) return null;
    const w = raw;
    if (typeof w.userId !== "string" || w.userId === "") return null;
    if (!isSignInMethod(w.provider)) return null;
    if (typeof w.displayName !== "string") return null;
    return { userId: w.userId, provider: w.provider, displayName: w.displayName };
  }

  // src/auth/email.ts
  var ATTEMPT_KEY = "emailAttempt";
  var ATTEMPT_TTL_MS = 60 * 60 * 1e3;
  async function loadAttempt(area, nowMs) {
    const raw = (await area.get(ATTEMPT_KEY))[ATTEMPT_KEY];
    if (typeof raw !== "object" || raw === null) return null;
    const { tabId, startedAtMs } = raw;
    if (typeof tabId !== "number" || typeof startedAtMs !== "number") return null;
    return nowMs - startedAtMs <= ATTEMPT_TTL_MS ? { tabId, startedAtMs } : null;
  }
  async function emailAttemptWaiting(area, nowMs) {
    return await loadAttempt(area, nowMs) !== null;
  }

  // src/auth/messages.ts
  var AUTH_SIGN_IN = "crossy/auth/sign-in";
  var AUTH_SILENT_SIGN_IN = "crossy/auth/silent-sign-in";
  var AUTH_SIGN_OUT = "crossy/auth/sign-out";
  var AUTH_TOKEN = "crossy/auth/token";
  var AUTH_EMAIL_START = "crossy/auth/email-start";

  // src/popup-silent.ts
  function failAfter(ms, setTimeoutFn) {
    return new Promise((resolve) => {
      setTimeoutFn(() => resolve({ ok: false }), ms);
    });
  }
  async function silentSignInThenRender(deps) {
    const setTimeoutFn = deps.setTimeoutFn ?? setTimeout;
    deps.showChecking();
    let reply;
    try {
      reply = await Promise.race([
        deps.requestSilent(),
        failAfter(deps.timeoutMs, setTimeoutFn)
      ]);
    } catch {
      reply = { ok: false };
    }
    if (reply.ok) deps.onSignedIn();
    else deps.onSignedOut();
  }

  // src/envelope.ts
  function buildEnvelope(format, document2) {
    return { format, document: document2 };
  }

  // ../../packages/protocol/src/art.ts
  var PICTURE_PLACES = ["board", "ending"];
  var PICTURE_MAX_BYTES = 4 << 20;

  // ../../packages/protocol/src/puzzle-files.ts
  var PUZZLE_FILE_MAX_BYTES = 1 << 20;
  var PUZZLE_BODY_MAX_BYTES = 2 << 20;
  var PUZZLE_AND_PICTURES_MAX_BYTES = PUZZLE_BODY_MAX_BYTES + PICTURE_PLACES.length * 4 * Math.ceil(PICTURE_MAX_BYTES / 3);

  // ../../packages/protocol/src/screen-options.ts
  var SCREEN_OPTIONS_OFF = Object.freeze({
    openClues: false,
    joinCode: false
  });

  // ../../packages/protocol/src/seat.ts
  var SCREEN_CODE_TTL_MS = 10 * 60 * 1e3;
  var SCREEN_COLLECT_GRACE_MS = 2 * 60 * 1e3;
  var SEAT_TTL_MS = 12 * 60 * 60 * 1e3;
  var SEAT_IDLE_GRACE_MS = 2 * 60 * 60 * 1e3;

  // ../../packages/protocol/src/live-activity.ts
  var LIVE_ACTIVITY_MAX_AGE_MS = 12 * 60 * 60 * 1e3;

  // ../../packages/protocol/src/display-name.ts
  var ALWAYS_DISALLOWED_SCALAR_RANGES = [
    { from: 0, to: 31 },
    // C0 controls (newline, tab, ...)
    { from: 127, to: 159 },
    // DEL and C1 controls
    { from: 8234, to: 8238 },
    // LRE, RLE, PDF, LRO, RLO
    { from: 8294, to: 8297 }
    // LRI, RLI, FSI, PDI
  ];
  var ZERO_WIDTH_SCALAR_RANGES = [
    { from: 8203, to: 8205 },
    // ZWSP, ZWNJ, ZWJ
    { from: 8288, to: 8288 },
    // word joiner
    { from: 65279, to: 65279 }
    // byte-order mark
  ];
  var DISALLOWED_SCALAR_RANGES = [
    ...ALWAYS_DISALLOWED_SCALAR_RANGES,
    ...ZERO_WIDTH_SCALAR_RANGES
  ];
  var COLLAPSIBLE_WHITESPACE = "\\u0020\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000";
  var SPACES = new RegExp(`[${COLLAPSIBLE_WHITESPACE}]+`, "g");
  var characters = new Intl.Segmenter("en", { granularity: "grapheme" });

  // ../../packages/protocol/src/slop/wire.ts
  var SLOP_SIZES = [9, 15];
  var SLOP_LEVELS = ["easy", "medium", "hard"];
  var SLOP_OPEN_MS = 60 * 60 * 1e3;

  // ../../packages/protocol/src/slop/read.ts
  var oneOf = (all) => (v) => all.includes(v);
  var isSize = oneOf(SLOP_SIZES);
  var isLevel = oneOf(SLOP_LEVELS);
  var isState = oneOf([
    "queued",
    "words",
    "grid",
    "clues",
    "checks",
    "ready",
    "stopped",
    "failed",
    "refused"
  ]);
  var isFrom = oneOf(["you", "room", "crew", "house"]);
  var isLinkState = oneOf([
    "waiting",
    "on",
    "solved",
    "closed",
    "neverMade"
  ]);

  // ../../packages/protocol/src/crews/state.ts
  var QUESTION_KEPT_MS = 30 * 24 * 60 * 6e4;
  var ASK_AGAIN_MS = 30 * 24 * 60 * 6e4;

  // ../../packages/protocol/src/crews/quiet.ts
  var GONE_BY_MS = 24 * 60 * 6e4;

  // ../../packages/protocol/src/crews/notification.ts
  var HOUR_MS = 60 * 6e4;
  var WORTH_MS = {
    puzzle: 4 * HOUR_MS,
    wait: 4 * HOUR_MS,
    crew: 24 * HOUR_MS
  };

  // ../../packages/protocol/src/slop/words.ts
  var SPACES2 = new RegExp(`[\\t\\n\\r${COLLAPSIBLE_WHITESPACE}]+`, "g");

  // ../../packages/protocol/src/slop/limits.ts
  var PUZZLE_USD = 1.5;
  var MINUTE_MS = 6e4;
  var MONTH_USD = 100;
  var AT_ONCE = 2;
  var SLOP_LIMITS = {
    /** "In any 24 hours" is counted back from now, so nobody has to say whose midnight it is. */
    dayMs: 24 * 60 * 6e4,
    /**
     * Asks no maker has taken up. A whole puzzle has three minutes with its wait counted, so a longer line
     * would only be a line of asks that fail.
     */
    line: 10,
    atOnce: AT_ONCE,
    /**
     * The most one puzzle may use of the model, and what an ask that is running holds of the two below. The
     * dearest of twenty test puzzles used 0.44 and the middle ones 0.18 to 0.35. The rest is for a call that
     * dropped, which counts at the most it could have cost, about 0.37 for the model that writes.
     */
    puzzleUsd: PUZZLE_USD,
    /**
     * The most the ending of one puzzle may use (design/slop/ARCHITECTURE.md section 2a). Four used 0.30, 0.46,
     * 0.49 and 0.70. A call that stages counts at 0.56 at the most, so there is room for one that dropped. After
     * that the first show stands, and nobody looks at it again.
     */
    endingUsd: 1.25,
    /** How long an ending has from when its puzzle became a game. The three calls took two to five minutes. */
    endingMs: 10 * MINUTE_MS,
    /** How many endings a maker works on beside its puzzles. Nearly all of the time is the model's. */
    endingsAtOnce: 2,
    /**
     * Everybody together, in any 24 hours: some 25 puzzles, or 12 with their endings. An ending is made of what
     * puzzles leave: one is staged only while there is room for every puzzle being made and for one more.
     */
    dayUsd: 10,
    /** Everybody together, in a calendar month (UTC), as the provider's bill has it. */
    monthUsd: MONTH_USD,
    /**
     * Where the maker stops by itself, whatever the API let in. Over the month's limit by what a maker has in
     * its hands, so it cannot cut off a puzzle the API was right to take.
     */
    monthStopUsd: MONTH_USD + AT_ONCE * PUZZLE_USD,
    /**
     * A million tokens, for a call written down before calls had a price: the dearest on the provider's list
     * when this was written, with every token read counted as one written to the cache. Too much, on purpose.
     */
    unpricedUsd: { in: 12.5, out: 50 }
  };

  // ../../packages/protocol/src/plans/limits.ts
  var PLAN_LIMITS = {
    free: { slopPuzzles: { count: 2, hours: 30 * 24 } },
    deluxe: { slopPuzzles: { count: 5, hours: 24 } }
  };

  // ../../packages/protocol/src/plans/count.ts
  var HOUR_MS2 = 60 * 6e4;

  // ../../packages/protocol/src/device.ts
  var APPLE_TOKEN = /^[0-9a-f]{32,512}$/;
  var ANDROID_TOKEN = /^[\x21-\x7e]{1,512}$/;
  var matching = (pattern) => (v) => typeof v === "string" && pattern.test(v);
  var isAppleToken = matching(APPLE_TOKEN);
  var isAndroidToken = matching(ANDROID_TOKEN);

  // ../../packages/protocol/src/asks/phone.ts
  var ASK_QUIET_MS = 5 * 6e4;

  // ../../packages/protocol/src/asks/notification.ts
  var ASK_WORTH_MS = 4 * 60 * 6e4;

  // src/nyt/pictures.ts
  var PLACES = [
    ["beforeStart", "board"],
    ["afterSolve", "ending"]
  ];
  var at2 = (value, key) => typeof value === "object" && value !== null ? value[key] : void 0;
  function overlaysOf(document2) {
    const overlays = at2(at2(at2(document2, "body"), 0), "overlays");
    return PLACES.flatMap(([name, place]) => {
      const number = at2(overlays, name);
      const url = typeof number === "number" ? at2(at2(at2(document2, "assets"), number - 1), "uri") : void 0;
      return typeof url === "string" ? [{ place, url }] : [];
    });
  }

  // src/pictures.ts
  function namedPictures({
    format,
    document: document2
  }) {
    const named = format === "nyt" ? overlaysOf(document2) : [];
    return named.filter(
      ({ url }) => URL.canParse(url) && new URL(url).protocol === "https:"
    );
  }
  var TIMEOUT_MS = 1e4;
  function base64(bytes) {
    let text = "";
    for (let at3 = 0; at3 < bytes.length; at3 += 32768)
      text += String.fromCharCode(...bytes.subarray(at3, at3 + 32768));
    return btoa(text);
  }
  async function readPicture({ place, url }, read) {
    try {
      const answer = await read(url, {
        credentials: "include",
        signal: AbortSignal.timeout(TIMEOUT_MS)
      });
      if (!answer.ok) throw new Error(`status ${answer.status}`);
      const picture = await answer.blob();
      if (picture.size > PICTURE_MAX_BYTES) throw new Error("size");
      return {
        place,
        data: base64(new Uint8Array(await picture.arrayBuffer()))
      };
    } catch (why) {
      warnDiagnostic("picture", { place, reason: String(why) });
      return null;
    }
  }
  async function withPictures(envelope, read = (...asked) => fetch(...asked)) {
    const sent = await Promise.all(
      namedPictures(envelope).map((named) => readPicture(named, read))
    );
    const pictures = sent.filter((one) => one !== null);
    return pictures.length === 0 ? envelope : { ...envelope, pictures };
  }

  // src/messaging.ts
  var EXTRACT_REQUEST = "crossy/extract";
  async function requestExtraction(send) {
    const ask = async (reply) => await reply.catch(() => null) ?? null;
    return await ask(send({ type: EXTRACT_REQUEST })) ?? await ask(send({ type: EXTRACT_REQUEST, settle: true }, { frameId: 0 }));
  }

  // src/page-text.ts
  function popupText() {
    return { status: browserExtension.popup.looking };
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

  // src/cells-words/detect.ts
  var GAME_PATH = "/games-static/games-crossword/";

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
  function pillSiteForUrl(url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return null;
    }
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname;
    if ((host === "www.theguardian.com" || host === "theguardian.com") && parsed.pathname.startsWith("/crosswords/")) {
      return "guardian";
    }
    if (host === "www.nytimes.com" && parsed.pathname.startsWith("/crosswords/game/")) {
      return "nyt";
    }
    if (host === "www.washingtonpost.com" && (/^\/games\/crossword(\/|$)/.test(parsed.pathname) || parsed.pathname.startsWith(GAME_PATH))) {
      return "cells-words";
    }
    return null;
  }
  function pillReSummonSite(url, disabled) {
    const site = pillSiteForUrl(url);
    if (site === null || disabled[site] !== true) return null;
    return site;
  }

  // src/popup-lines.ts
  function extractFailureLine(reason) {
    const popup2 = browserExtension.popup;
    switch (reason) {
      case "notPuzzlePage":
        return popup2.unsupported;
      case "noPuzzle":
        return popup2.noPuzzle;
      case "unreadable":
        return popup2.unreadable;
      case "unavailable":
        return popup2.unavailable;
    }
  }
  function signInFailureLine(reason) {
    switch (reason) {
      case "network":
        return common.errors.network;
      case "cancelled":
      case "failed":
        return arrival.welcome.signInFailed;
    }
  }
  function identityLine(name, email) {
    const identity = browserExtension.popup.identity;
    return email !== null && email !== name ? identity.signedInWithEmail({ name, email }) : identity.signedIn({ name });
  }

  // src/rejection.ts
  var MAX_REBUS_LENGTH = 10;
  var MAX_DIMENSION = 25;
  function rejectionSentence(code) {
    const error = create.error;
    switch (code) {
      case "UNAUTHORIZED":
        return common.errors.unauthorized;
      case "FULL_ACCOUNT_REQUIRED":
        return common.errors.fullAccountRequired;
      case "VALIDATION":
        return error.invalidPuzzle;
      case "UNKNOWN_FORMAT":
        return error.unknownFormat;
      case "SOLUTION_MISSING":
        return error.solutionMissing;
      case "DIAGRAMLESS":
        return error.diagramless;
      case "OVERSIZE_GRID":
        return error.oversizeGrid({ size: MAX_DIMENSION });
      case "DEGENERATE_GRID":
        return error.degenerateGrid;
      case "REBUS_TOO_LONG":
        return error.rebusTooLong({ max: MAX_REBUS_LENGTH });
      case "UNSOLVABLE_CELL":
        return error.unsolvableSquare;
      case "AMBIGUOUS_SOLUTION":
        return error.ambiguousSolution;
      default:
        return common.errors.unknown;
    }
  }

  // src/popup.ts
  var bases;
  var identityEl = document.getElementById("identity");
  var statusEl = document.getElementById("status");
  var actionsEl = document.getElementById("actions");
  var resultEl = document.getElementById("result");
  var pillNoteEl = document.getElementById("pill-note");
  var siteAccessEl = document.getElementById(
    "site-access"
  );
  var alignNoteEl = document.getElementById(
    "align-note"
  );
  var popup = browserExtension.popup;
  applyPageText(document, common.appName, popupText());
  var FIRST_WAYS = [
    { method: "discord", tone: "primary" },
    { method: "apple", tone: "quiet" }
  ];
  var OTHER_WAYS = [
    { method: "hisbaan", tone: "quiet" },
    { method: "email", tone: "quiet" }
  ];
  var SILENT_TIMEOUT_MS = 4e3;
  function showResult(text, isError) {
    resultEl.classList.toggle("error", isError);
    resultEl.textContent = text;
  }
  function renderChecking() {
    identityEl.textContent = "";
    statusEl.textContent = popup.signIn.checking;
    showResult("", false);
    alignNoteEl.replaceChildren();
    actionsEl.replaceChildren();
  }
  async function extractFromActiveTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return null;
    const tabId = tab.id;
    return requestExtraction(
      (message, options) => options === void 0 ? chrome.tabs.sendMessage(tabId, message) : chrome.tabs.sendMessage(tabId, message, options)
    );
  }
  function startSignIn(method, signOutFirst) {
    void (async () => {
      const granted = await requestOriginPermissions(
        signInOrigins(method, bases)
      );
      if (!granted) {
        statusEl.textContent = popup.signIn.needsAccess;
        return;
      }
      if (signOutFirst) {
        await chrome.runtime.sendMessage({ type: AUTH_SIGN_OUT });
      }
      if (method === "email") {
        statusEl.textContent = popup.signIn.finishInTab;
        const opened = await chrome.runtime.sendMessage({
          type: AUTH_EMAIL_START
        });
        if (!opened.ok) statusEl.textContent = signInFailureLine(opened.reason);
        return;
      }
      statusEl.textContent = popup.signIn.finishInWindow;
      const reply = await chrome.runtime.sendMessage({
        type: AUTH_SIGN_IN,
        provider: method
      });
      if (reply.ok) {
        void init();
      } else {
        statusEl.textContent = signInFailureLine(reply.reason);
      }
    })();
  }
  function signInButton(label, tone, method, signOutFirst = false) {
    const button = document.createElement("button");
    button.className = tone;
    button.textContent = label;
    button.addEventListener("click", () => startSignIn(method, signOutFirst));
    return button;
  }
  function wayButtons(ways) {
    return ways.map(
      ({ method, tone }) => signInButton(
        arrival.welcome.continueWith({ provider: method }),
        tone,
        method
      )
    );
  }
  function quietLink(label, onClick) {
    const link = document.createElement("button");
    link.className = "linklike";
    link.textContent = label;
    link.addEventListener("click", onClick);
    return link;
  }
  function renderSignedOut(line = popup.signIn.prompt) {
    identityEl.textContent = "";
    statusEl.textContent = line;
    showResult("", false);
    alignNoteEl.replaceChildren();
    actionsEl.replaceChildren(
      ...wayButtons(FIRST_WAYS),
      quietLink(arrival.welcome.anotherWay, renderOtherWays)
    );
  }
  function renderOtherWays() {
    statusEl.textContent = arrival.welcome.anotherWayHint;
    const ways = wayButtons(OTHER_WAYS);
    actionsEl.replaceChildren(
      ...ways,
      quietLink(arrival.email.back, () => renderSignedOut())
    );
    ways[0]?.focus();
  }
  function renderConnect(state) {
    identityEl.textContent = "";
    statusEl.textContent = popup.connect.webAccount({ name: state.name });
    showResult("", false);
    alignNoteEl.replaceChildren();
    const cont = signInButton(
      popup.connect.continueAs({ name: state.name }),
      "primary",
      state.provider
    );
    const other = quietLink(popup.connect.otherAccount, () => renderSignedOut());
    actionsEl.replaceChildren(cont, other);
  }
  function renderAlignNote(state) {
    if (state.kind !== "mismatch") {
      alignNoteEl.replaceChildren();
      return;
    }
    alignNoteEl.className = "align-warn";
    const warn = document.createElement("span");
    warn.textContent = popup.mismatch.warning({ name: state.name });
    const swtch = signInButton(
      popup.mismatch.switchAccount({ name: state.name }),
      "linklike",
      state.provider,
      true
    );
    alignNoteEl.replaceChildren(warn, swtch);
  }
  async function ingest(extraction) {
    const envelope = buildEnvelope(extraction.format, extraction.document);
    const granted = await requestIngestPermissions(
      bases.apiBaseUrl,
      pictureOrigins(namedPictures(envelope))
    );
    if (!granted) {
      return {
        ok: false,
        sessionEnded: false,
        line: popup.ingest.needsAccess
      };
    }
    const token = await chrome.runtime.sendMessage({
      type: AUTH_TOKEN
    });
    if (!token.ok) {
      if (token.reason === "signed_out") {
        return { ok: false, sessionEnded: true, line: "" };
      }
      return {
        ok: false,
        sessionEnded: false,
        line: common.errors.network
      };
    }
    let outcome;
    try {
      outcome = await postPuzzle(
        bases.apiBaseUrl,
        token.accessToken,
        await withPictures(envelope)
      );
    } catch {
      return {
        ok: false,
        sessionEnded: false,
        line: common.errors.network
      };
    }
    if (outcome.ok) return { ok: true, puzzleId: outcome.puzzleId };
    return {
      ok: false,
      sessionEnded: false,
      line: rejectionSentence(outcome.code)
    };
  }
  function renderIngest(extraction) {
    statusEl.textContent = popup.found;
    const play = document.createElement("button");
    play.className = "primary";
    play.textContent = pill.play;
    const setBusy = (busy) => {
      play.disabled = busy;
    };
    const fail = (run) => {
      if (run.sessionEnded) {
        renderSignedOut();
        statusEl.textContent = common.errors.unauthorized;
        return;
      }
      showResult(run.line, true);
      setBusy(false);
    };
    play.addEventListener("click", () => {
      setBusy(true);
      showResult(pill.opening, false);
      void (async () => {
        const run = await ingest(extraction);
        if (!run.ok) {
          fail(run);
          return;
        }
        await chrome.tabs.create({
          url: selectPlayUrl(navigator.userAgent)(run.puzzleId)
        });
        window.close();
      })();
    });
    actionsEl.replaceChildren(play);
  }
  async function renderSignedIn(who) {
    const signOut = document.createElement("button");
    signOut.className = "linklike";
    signOut.textContent = common.signOut;
    signOut.addEventListener("click", () => {
      signOut.disabled = true;
      void (async () => {
        await chrome.runtime.sendMessage({ type: AUTH_SIGN_OUT });
        renderSignedOut();
      })();
    });
    const name = document.createElement("span");
    name.textContent = identityLine(who.displayName, who.email);
    identityEl.replaceChildren(name, signOut);
    const extraction = await extractFromActiveTab();
    if (extraction === null) {
      statusEl.textContent = popup.unsupported;
      actionsEl.replaceChildren();
      return;
    }
    if (!extraction.ok) {
      statusEl.textContent = extractFailureLine(extraction.reason);
      actionsEl.replaceChildren();
      return;
    }
    renderIngest(extraction);
  }
  var silentInFlight = false;
  async function activeTabUrl() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab?.url ?? null;
  }
  async function renderPillNote() {
    const url = await activeTabUrl();
    const site = url === null ? null : pillReSummonSite(url, await loadPillDisabled());
    if (site === null) {
      pillNoteEl.replaceChildren();
      return;
    }
    const text = document.createElement("span");
    text.textContent = popup.pillHidden.status;
    const show = document.createElement("button");
    show.className = "linklike";
    show.textContent = popup.pillHidden.show;
    show.addEventListener("click", () => {
      show.disabled = true;
      void showAgain(site);
    });
    pillNoteEl.replaceChildren(text, show);
  }
  async function showAgain(site) {
    await setPillDisabled(site, false);
    pillNoteEl.replaceChildren(popup.pillHidden.shown);
  }
  async function renderSiteAccess() {
    let held;
    try {
      held = await hasPuzzleSitePermissions();
    } catch {
      held = false;
    }
    if (held) {
      siteAccessEl.replaceChildren();
      return;
    }
    const text = document.createElement("span");
    text.textContent = popup.siteAccess.prompt;
    const turnOn = document.createElement("button");
    turnOn.className = "linklike";
    turnOn.textContent = popup.siteAccess.turnOn;
    turnOn.addEventListener("click", () => {
      turnOn.disabled = true;
      void (async () => {
        const granted = await requestPuzzleSitePermissions();
        if (granted) {
          siteAccessEl.replaceChildren(popup.siteAccess.granted);
          return;
        }
        text.textContent = popup.siteAccess.declined;
        turnOn.disabled = false;
      })();
    });
    siteAccessEl.replaceChildren(text, turnOn);
  }
  async function init() {
    bases = await loadBases(false);
    await renderPillNote();
    await renderSiteAccess();
    const area = chromeLocalArea();
    const session = await loadSession(area);
    const state = alignmentState(session, await loadWebIdentity(area));
    if (session !== null) {
      await renderSignedIn({
        displayName: session.displayName,
        email: session.email
      });
      renderAlignNote(state);
      return;
    }
    if (await emailAttemptWaiting(chromeSessionArea(), Date.now())) {
      renderSignedOut(popup.signIn.finishInTab);
      return;
    }
    silentInFlight = true;
    await silentSignInThenRender({
      requestSilent: () => chrome.runtime.sendMessage({
        type: AUTH_SILENT_SIGN_IN
      }),
      showChecking: renderChecking,
      onSignedIn: () => {
        silentInFlight = false;
        void init();
      },
      onSignedOut: () => {
        silentInFlight = false;
        if (state.kind === "connect") renderConnect(state);
        else renderSignedOut();
      },
      timeoutMs: SILENT_TIMEOUT_MS
    });
  }
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (silentInFlight) return;
    if (areaName === "local" && SESSION_KEY in changes) void init();
  });
  void init();
})();
