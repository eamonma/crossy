"use strict";
(() => {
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

  // src/auth/flow.ts
  var SUPABASE_PROVIDER = {
    discord: "discord",
    apple: "apple",
    hisbaan: "custom:hisbaan"
  };
  function isSignInMethod(value) {
    return value === "email" || typeof value === "string" && Object.hasOwn(SUPABASE_PROVIDER, value);
  }
  function buildAuthorizeUrl(authBaseUrl, provider, redirectUri, codeChallenge) {
    const params = new URLSearchParams({
      provider: SUPABASE_PROVIDER[provider],
      redirect_to: redirectUri,
      code_challenge: codeChallenge,
      code_challenge_method: "s256"
    });
    return `${authBaseUrl}/auth/v1/authorize?${params.toString()}`;
  }
  function extractCode(redirectUrl) {
    let parsed;
    try {
      parsed = new URL(redirectUrl);
    } catch {
      return { ok: false, error: "unparseableRedirect", description: null };
    }
    const query = parsed.searchParams;
    const code = query.get("code");
    if (code !== null && code !== "") return { ok: true, code };
    const fragment = new URLSearchParams(parsed.hash.replace(/^#/, ""));
    return {
      ok: false,
      error: query.get("error") ?? fragment.get("error"),
      description: query.get("error_description") ?? fragment.get("error_description")
    };
  }

  // src/auth/gotrue.ts
  async function post(target, path, body, fetchFn, accessToken) {
    const headers = {
      apikey: target.publishableKey,
      "content-type": "application/json"
    };
    if (accessToken !== void 0)
      headers["authorization"] = `Bearer ${accessToken}`;
    let response;
    try {
      response = await fetchFn(`${target.authBaseUrl}${path}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body)
      });
    } catch {
      return { ok: false, status: null };
    }
    if (!response.ok) return { ok: false, status: response.status };
    try {
      return { ok: true, body: await response.json() };
    } catch {
      return { ok: true, body: null };
    }
  }
  function exchangeCode(target, authCode, codeVerifier, fetchFn = fetch) {
    return post(
      target,
      "/auth/v1/token?grant_type=pkce",
      { auth_code: authCode, code_verifier: codeVerifier },
      fetchFn
    );
  }
  function verifyEmailCode(target, email2, code, fetchFn = fetch) {
    return post(
      target,
      "/auth/v1/verify",
      { type: "email", email: email2, token: code },
      fetchFn
    );
  }
  function refreshGrant(target, refreshToken, fetchFn = fetch) {
    return post(
      target,
      "/auth/v1/token?grant_type=refresh_token",
      { refresh_token: refreshToken },
      fetchFn
    );
  }
  async function revokeSession(target, accessToken, fetchFn = fetch) {
    await post(target, "/auth/v1/logout?scope=local", {}, fetchFn, accessToken);
  }

  // src/auth/pkce.ts
  var B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  function base64UrlEncode(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
      const b0 = bytes[i];
      const b1 = bytes[i + 1];
      const b2 = bytes[i + 2];
      out += B64URL[b0 >> 2];
      out += B64URL[(b0 & 3) << 4 | (b1 ?? 0) >> 4];
      if (b1 !== void 0) out += B64URL[(b1 & 15) << 2 | (b2 ?? 0) >> 6];
      if (b2 !== void 0) out += B64URL[b2 & 63];
    }
    return out;
  }
  function generateVerifier(randomBytes2) {
    return base64UrlEncode(randomBytes2);
  }
  async function s256Challenge(verifier) {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(verifier)
    );
    return base64UrlEncode(new Uint8Array(digest));
  }

  // ../../packages/copy/generated/extension.ts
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

  // src/auth/session.ts
  var REFRESH_MARGIN_SEC = 60;
  var ALARM_LEAD_SEC = 300;
  var ALARM_FLOOR_SEC = 30;
  var APPLE_PRIVATE_RELAY_SUFFIX = "@privaterelay.appleid.com";
  function displayNameOf(user) {
    const meta = typeof user["user_metadata"] === "object" && user["user_metadata"] !== null ? user["user_metadata"] : {};
    for (const key of ["full_name", "name", "user_name", "preferred_username"]) {
      const value = meta[key];
      if (typeof value === "string" && value.trim() !== "") return value;
    }
    const email2 = typeof user["email"] === "string" ? user["email"] : "";
    if (email2 !== "" && !email2.endsWith(APPLE_PRIVATE_RELAY_SUFFIX)) {
      const local = email2.split("@")[0];
      if (local !== void 0 && local !== "") return local;
    }
    return common.someone;
  }
  function sessionFromTokenResponse(raw, nowSec2) {
    if (typeof raw !== "object" || raw === null) return null;
    const r = raw;
    const accessToken = r["access_token"];
    const refreshToken = r["refresh_token"];
    if (typeof accessToken !== "string" || accessToken === "") return null;
    if (typeof refreshToken !== "string" || refreshToken === "") return null;
    let expiresAt;
    if (typeof r["expires_at"] === "number") {
      expiresAt = r["expires_at"];
    } else if (typeof r["expires_in"] === "number") {
      expiresAt = nowSec2 + r["expires_in"];
    } else {
      return null;
    }
    const user = typeof r["user"] === "object" && r["user"] !== null ? r["user"] : {};
    const email2 = typeof user["email"] === "string" ? user["email"] : null;
    const userId = typeof user["id"] === "string" ? user["id"] : null;
    return {
      accessToken,
      refreshToken,
      expiresAt,
      userId,
      email: email2,
      displayName: displayNameOf(user)
    };
  }
  function needsRefresh(expiresAt, nowSec2, marginSec = REFRESH_MARGIN_SEC) {
    return expiresAt - nowSec2 <= marginSec;
  }
  function refreshAlarmWhenMs(expiresAt, nowSec2) {
    const target = Math.max(expiresAt - ALARM_LEAD_SEC, nowSec2 + ALARM_FLOOR_SEC);
    return target * 1e3;
  }
  function classifyRefreshFailure(status) {
    if (status === 400 || status === 401 || status === 403) return "signed_out";
    return "retry";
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
  async function loadSession(area2) {
    const stored = await area2.get(SESSION_KEY);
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
  async function saveSession(session, area2) {
    await area2.set({ [SESSION_KEY]: session });
  }
  async function clearSession(area2) {
    await area2.remove(SESSION_KEY);
  }
  async function loadWebIdentity(area2) {
    const stored = await area2.get(WEB_IDENTITY_KEY);
    const raw = stored[WEB_IDENTITY_KEY];
    if (typeof raw !== "object" || raw === null) return null;
    const w = raw;
    if (typeof w.userId !== "string" || w.userId === "") return null;
    if (!isSignInMethod(w.provider)) return null;
    if (typeof w.displayName !== "string") return null;
    return { userId: w.userId, provider: w.provider, displayName: w.displayName };
  }
  async function saveWebIdentity(identity, area2) {
    if (identity === null) {
      await area2.remove(WEB_IDENTITY_KEY);
      return;
    }
    await area2.set({ [WEB_IDENTITY_KEY]: identity });
  }

  // src/auth/attempt.ts
  async function runPkceAttempt(provider, deps) {
    const bytes = new Uint8Array(32);
    deps.randomBytes(bytes);
    const verifier = generateVerifier(bytes);
    const challenge = await s256Challenge(verifier);
    const url = buildAuthorizeUrl(
      deps.target.authBaseUrl,
      provider,
      deps.redirectUri,
      challenge
    );
    let redirect;
    try {
      redirect = await deps.launch(url);
    } catch (e) {
      return {
        ok: false,
        reason: "cancelled",
        detail: { step: "launch", error: e instanceof Error ? e.message : null }
      };
    }
    if (redirect === void 0) {
      return { ok: false, reason: "cancelled", detail: { step: "launch" } };
    }
    const extraction = extractCode(redirect);
    if (!extraction.ok) {
      return {
        ok: false,
        reason: "failed",
        detail: {
          step: "redirect",
          error: extraction.error,
          description: extraction.description
        }
      };
    }
    const result = await exchangeCode(
      deps.target,
      extraction.code,
      verifier,
      deps.fetchFn
    );
    if (!result.ok) {
      return result.status === null ? {
        ok: false,
        reason: "network",
        detail: { step: "exchange", url: deps.target.authBaseUrl }
      } : {
        ok: false,
        reason: "failed",
        detail: { step: "exchange", status: result.status }
      };
    }
    const session = sessionFromTokenResponse(result.body, deps.nowSec());
    if (session === null) {
      return { ok: false, reason: "failed", detail: { step: "session" } };
    }
    await saveSession(session, deps.area);
    return { ok: true, session };
  }

  // src/auth/callback.ts
  var AUTH_CALLBACK = "crossy/auth/callback";
  var PendingCaptures = class {
    waiters = /* @__PURE__ */ new Map();
    /**
     * Await the redirect for a tab. A second register for the same tab cancels the first
     * (its flow was abandoned), so at most one capture is ever pending per tab.
     */
    register(tabId) {
      this.settle(tabId, void 0);
      return new Promise((resolve) => {
        this.waiters.set(tabId, resolve);
      });
    }
    /** Resolve the tab's waiter with the captured redirect URL. False if none is pending. */
    deliver(tabId, url) {
      return this.settle(tabId, url);
    }
    /** Resolve the tab's waiter as a cancel (undefined). False if none is pending. */
    cancel(tabId) {
      return this.settle(tabId, void 0);
    }
    settle(tabId, value) {
      const resolve = this.waiters.get(tabId);
      if (resolve === void 0) return false;
      this.waiters.delete(tabId);
      resolve(value);
      return true;
    }
  };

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
  var pictureOrigins = (pictures) => [
    ...new Set(pictures.map(({ url }) => new URL(url).origin))
  ];
  var REFUSED_KEY = "picturesRefused";
  async function refusedPictures() {
    const stored = await chrome.storage.local.get(REFUSED_KEY);
    const raw = stored[REFUSED_KEY];
    return Array.isArray(raw) ? raw.filter((one) => typeof one === "string") : [];
  }
  async function mayAskForPictures(pictures) {
    const refused = await refusedPictures();
    const held = await Promise.all(
      pictures.filter((one) => !refused.includes(one)).map(
        (one) => chrome.permissions.contains({ origins: [originPattern(one)] })
      )
    );
    return held.includes(false);
  }

  // src/auth/email.ts
  var ATTEMPT_KEY = "emailAttempt";
  var ATTEMPT_TTL_MS = 60 * 60 * 1e3;
  var MAX_EMAIL = 320;
  var CODE = /^\d{6,10}$/;
  async function loadAttempt(area2, nowMs) {
    const raw = (await area2.get(ATTEMPT_KEY))[ATTEMPT_KEY];
    if (typeof raw !== "object" || raw === null) return null;
    const { tabId, startedAtMs } = raw;
    if (typeof tabId !== "number" || typeof startedAtMs !== "number") return null;
    return nowMs - startedAtMs <= ATTEMPT_TTL_MS ? { tabId, startedAtMs } : null;
  }
  function emailPageTab(sender) {
    if (sender.frameId !== 0 || sender.url === void 0) return null;
    let url;
    try {
      url = new URL(sender.url);
    } catch {
      return null;
    }
    if (`${url.origin}${url.pathname}` !== EMAIL_PAGE_URL) return null;
    return sender.tab?.id ?? null;
  }
  var EmailSignIn = class {
    constructor(deps) {
      this.deps = deps;
    }
    deps;
    /** The page may ask before the tab it is in is on record; everyone waits for that. */
    starting = Promise.resolve();
    delivering = false;
    /** Open the page and wait for its code. A page already waiting comes forward instead: it may hold
     *  an address whose code is on its way, and it keeps that across the reload. */
    start() {
      const started = this.starting.then(() => this.open());
      this.starting = started.catch(() => void 0);
      return started;
    }
    async open() {
      const { attempts, openTab, showTab, nowMs } = this.deps;
      const now = await loadAttempt(attempts, nowMs());
      let tabId = now?.tabId;
      if (tabId === void 0 || !await showTab(tabId, EMAIL_PAGE_URL))
        tabId = await openTab(EMAIL_PAGE_URL).catch(() => void 0);
      if (tabId === void 0) {
        await attempts.remove(ATTEMPT_KEY);
        return { ok: false, reason: "failed" };
      }
      const attempt2 = { tabId, startedAtMs: nowMs() };
      await attempts.set({ [ATTEMPT_KEY]: attempt2 });
      return { ok: true };
    }
    async current() {
      await this.starting;
      return loadAttempt(this.deps.attempts, this.deps.nowMs());
    }
    /** Whether any code is awaited. */
    async waiting() {
      return await this.current() !== null;
    }
    /** Whether a code is awaited from this sender. */
    async awaits(sender) {
      const tabId = emailPageTab(sender);
      return tabId !== null && (await this.current())?.tabId === tabId;
    }
    /** Stop waiting: another sign-in took over. */
    async cancel() {
      await this.starting;
      await this.deps.attempts.remove(ATTEMPT_KEY);
    }
    /** A closed tab gives up, unless its code is already being checked: that one was sent. */
    async tabClosed(tabId) {
      if (this.delivering) return;
      if ((await this.current())?.tabId === tabId) await this.cancel();
    }
    /**
     * Check the code the page handed over and, if it is good, keep the session and stop waiting. Any
     * other answer leaves the attempt as it was, so the person can correct the code or ask for another.
     */
    async deliver(sender, email2, code) {
      if (this.delivering) return "ended";
      this.delivering = true;
      try {
        const attempt2 = await this.current();
        if (attempt2 === null || emailPageTab(sender) !== attempt2.tabId)
          return "ended";
        if (typeof email2 !== "string" || email2 === "" || email2.length > MAX_EMAIL)
          return "rejected";
        if (typeof code !== "string" || !CODE.test(code)) return "rejected";
        return await this.verify(attempt2, email2, code);
      } finally {
        this.delivering = false;
      }
    }
    async verify(attempt2, email2, code) {
      const { attempts, sessions, nowMs, fetchFn, onSignedIn } = this.deps;
      const target = await this.deps.target();
      const result = await verifyEmailCode(target, email2, code, fetchFn);
      if (!result.ok) {
        const { status } = result;
        warnDiagnostic("emailSignIn", { step: "verify", status });
        if (status === null || status >= 500) return "network";
        return status === 429 ? "rate_limited" : "rejected";
      }
      const session = sessionFromTokenResponse(
        result.body,
        Math.floor(nowMs() / 1e3)
      );
      if (session === null) {
        warnDiagnostic("emailSignIn", { step: "session" });
        return "rejected";
      }
      const now = await loadAttempt(attempts, attempt2.startedAtMs);
      if (now?.tabId !== attempt2.tabId) {
        await revokeSession(target, session.accessToken, fetchFn);
        return "ended";
      }
      await saveSession(session, sessions);
      await attempts.remove(ATTEMPT_KEY);
      onSignedIn(session, attempt2.tabId);
      return "ok";
    }
  };

  // src/auth/launcher.ts
  function identityLauncher(identity) {
    return {
      redirectUri: identity.getRedirectURL(),
      capture: (url, interactive) => identity.launchWebAuthFlow({ url, interactive })
    };
  }
  function tabRedirectLauncher(deps) {
    return {
      redirectUri: deps.redirectUri,
      capture: async (authorizeUrl, interactive) => {
        if (!interactive) return void 0;
        const tabId = await deps.createTab(authorizeUrl);
        if (tabId === void 0) return void 0;
        const waiter = deps.pending.register(tabId);
        const cancelTimer = deps.startTimer(
          deps.timeoutMs,
          () => deps.pending.cancel(tabId)
        );
        try {
          return await waiter;
        } finally {
          cancelTimer();
          await deps.removeTab(tabId);
        }
      }
    };
  }

  // src/auth/messages.ts
  var AUTH_SIGN_IN = "crossy/auth/sign-in";
  var AUTH_SILENT_SIGN_IN = "crossy/auth/silent-sign-in";
  var AUTH_WEB_SIGNAL = "crossy/auth/web-signal";
  var AUTH_SIGN_OUT = "crossy/auth/sign-out";
  var AUTH_TOKEN = "crossy/auth/token";
  var AUTH_EMAIL_START = "crossy/auth/email-start";
  var AUTH_EMAIL_STATE = "crossy/auth/email-state";
  var AUTH_EMAIL_CODE = "crossy/auth/email-code";

  // src/auth/refresh.ts
  async function refreshStoredSession(deps) {
    const fetchFn = deps.fetchFn ?? fetch;
    const nowSec2 = deps.nowSec ?? (() => Math.floor(Date.now() / 1e3));
    const current = await loadSession(deps.area);
    if (current === null) return { ok: false, failure: "no_session" };
    const result = await refreshGrant(deps.target, current.refreshToken, fetchFn);
    if (!result.ok) {
      const failure = classifyRefreshFailure(result.status);
      if (failure === "signed_out") await clearSession(deps.area);
      return { ok: false, failure };
    }
    const next = sessionFromTokenResponse(result.body, nowSec2());
    if (next === null) {
      return { ok: false, failure: "retry" };
    }
    await saveSession(next, deps.area);
    return { ok: true, session: next };
  }

  // src/auth/silent.ts
  function silentProviderFor(web) {
    if (web === null) return "discord";
    return web.provider === "email" ? null : web.provider;
  }
  var SilentSignIn = class {
    constructor(deps) {
      this.deps = deps;
    }
    deps;
    inflight = null;
    run() {
      this.inflight ??= this.once().finally(() => {
        this.inflight = null;
      });
      return this.inflight;
    }
    async once() {
      try {
        if (await this.deps.interactiveInFlight()) return { ok: false };
        if (await this.deps.alreadySignedIn()) return { ok: false };
        return await this.deps.attempt();
      } catch {
        return { ok: false };
      }
    }
  };

  // src/envelope.ts
  function buildEnvelope(format, document) {
    return { format, document };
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
  function overlaysOf(document) {
    const overlays = at2(at2(at2(document, "body"), 0), "overlays");
    return PLACES.flatMap(([name, place]) => {
      const number = at2(overlays, name);
      const url = typeof number === "number" ? at2(at2(at2(document, "assets"), number - 1), "uri") : void 0;
      return typeof url === "string" ? [{ place, url }] : [];
    });
  }

  // src/pictures.ts
  function namedPictures({
    format,
    document
  }) {
    const named = format === "nyt" ? overlaysOf(document) : [];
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

  // src/pill/messages.ts
  var PLAY_REQUEST = "crossy/play";
  var PILL_REPORT = "crossy/pill/report";
  var PILL_SHOW = "crossy/pill/show";
  var PILL_ASK = "crossy/pill/ask";
  var PILL_HELD = "crossy/pill/held";

  // src/pill/play-handler.ts
  async function handlePlayRequest(envelope, deps) {
    const granted = await deps.containsOrigins([originPattern(deps.apiBaseUrl)]);
    if (!granted) return { ok: false, reason: "no_permission" };
    const token = await deps.freshAccessToken();
    if (!token.ok) return { ok: false, reason: token.reason };
    const whole = await deps.withPictures(envelope);
    const unread = namedPictures(envelope).filter(
      ({ place }) => !whole.pictures?.some((one) => one.place === place)
    );
    if (unread.length > 0 && await deps.mayAskFor(pictureOrigins(unread)))
      return { ok: false, reason: "no_permission" };
    let outcome;
    try {
      outcome = await deps.postPuzzle(deps.apiBaseUrl, token.accessToken, whole);
    } catch {
      return { ok: false, reason: "network" };
    }
    if (!outcome.ok) {
      return { ok: false, reason: "rejected", code: outcome.code };
    }
    await deps.openTab(deps.playUrl(outcome.puzzleId));
    return { ok: true };
  }

  // src/cells-words/detect.ts
  var GAME_PATH = "/games-static/games-crossword/";
  function isGamesPage(url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return false;
    }
    return parsed.origin === "https://www.washingtonpost.com" && (parsed.pathname.startsWith("/games/") || parsed.pathname.startsWith(GAME_PATH));
  }

  // src/pill/relay.ts
  async function relayPill(message, sender, extensionId, deps) {
    const tabId = sender.tab?.id;
    if (sender.id !== extensionId || tabId === void 0) return null;
    if (sender.url === void 0 || !isGamesPage(sender.url)) return null;
    const { type, key, frameId } = message;
    try {
      if (type === PILL_REPORT) {
        if (sender.frameId === void 0 || sender.frameId === 0) return null;
        if (key !== null && typeof key !== "string") return null;
        const show = { type: PILL_SHOW, frameId: sender.frameId, key };
        await deps.toFrame(tabId, 0, show);
        return null;
      }
      if (type !== PILL_ASK || sender.frameId !== 0) return null;
      if (typeof key !== "string" || typeof frameId !== "number") return null;
      const held = { type: PILL_HELD, key };
      return await deps.toFrame(tabId, frameId, held) ?? null;
    } catch {
      return null;
    }
  }

  // src/background.ts
  var ext = typeof browser === "undefined" ? chrome : browser;
  var REFRESH_ALARM = "crossy/auth/refresh";
  var LEGACY_SETTINGS_KEY = "settings";
  var area = chromeLocalArea();
  var AUTH_TAB_TIMEOUT_MS = 5 * 6e4;
  var pending = new PendingCaptures();
  function selectLauncher() {
    const identity = ext.identity;
    if (identity !== void 0 && typeof identity.launchWebAuthFlow === "function" && typeof identity.getRedirectURL === "function") {
      return identityLauncher(identity);
    }
    return tabRedirectLauncher({
      redirectUri: AUTH_CALLBACK_URL,
      pending,
      createTab: async (url) => (await ext.tabs.create({ url })).id,
      removeTab: async (tabId) => {
        try {
          await ext.tabs.remove(tabId);
        } catch {
        }
      },
      timeoutMs: AUTH_TAB_TIMEOUT_MS,
      startTimer: (ms, onFire) => {
        const handle = setTimeout(onFire, ms);
        return () => clearTimeout(handle);
      }
    });
  }
  var launcher = selectLauncher();
  function nowSec() {
    return Math.floor(Date.now() / 1e3);
  }
  async function authTarget() {
    const bases = await loadBases(false);
    return {
      authBaseUrl: bases.authBaseUrl,
      publishableKey: bases.publishableKey
    };
  }
  function armAlarm(expiresAt) {
    void ext.alarms.create(REFRESH_ALARM, {
      when: refreshAlarmWhenMs(expiresAt, nowSec())
    });
  }
  var inflightRefresh = null;
  function singleFlightRefresh() {
    inflightRefresh ??= (async () => {
      try {
        return await refreshStoredSession({ target: await authTarget(), area });
      } finally {
        inflightRefresh = null;
      }
    })();
    return inflightRefresh;
  }
  async function runScheduledRefresh() {
    const outcome = await singleFlightRefresh();
    if (outcome.ok) {
      armAlarm(outcome.session.expiresAt);
      return;
    }
    if (outcome.failure === "retry") {
      void ext.alarms.create(REFRESH_ALARM, { delayInMinutes: 1 });
    }
  }
  function randomBytes(out) {
    crypto.getRandomValues(out);
  }
  var interactiveInFlight = false;
  var EMAIL_TAB_LINGER_MS = 1200;
  var EMAIL_VERIFY_TIMEOUT_MS = 2e4;
  var email = new EmailSignIn({
    attempts: chromeSessionArea(),
    sessions: area,
    target: authTarget,
    openTab: async (url) => (await ext.tabs.create({ url })).id,
    showTab: async (tabId, url) => {
      try {
        const tab = await ext.tabs.update(tabId, { active: true, url });
        if (tab === void 0) return false;
        await ext.windows?.update(tab.windowId, { focused: true });
        return true;
      } catch {
        return false;
      }
    },
    nowMs: () => Date.now(),
    fetchFn: (input, init) => fetch(input, {
      ...init,
      signal: AbortSignal.timeout(EMAIL_VERIFY_TIMEOUT_MS)
    }),
    onSignedIn: (session, tabId) => {
      armAlarm(session.expiresAt);
      setTimeout(() => {
        ext.tabs.remove(tabId).catch(() => void 0);
      }, EMAIL_TAB_LINGER_MS);
    }
  });
  async function signIn(provider) {
    interactiveInFlight = true;
    try {
      await email.cancel();
      const result = await runPkceAttempt(provider, {
        target: await authTarget(),
        area,
        redirectUri: launcher.redirectUri,
        launch: (url) => launcher.capture(url, true),
        randomBytes,
        nowSec
      });
      if (!result.ok) {
        warnDiagnostic("signIn", { reason: result.reason, ...result.detail });
        return { ok: false, reason: result.reason };
      }
      armAlarm(result.session.expiresAt);
      return { ok: true };
    } finally {
      interactiveInFlight = false;
    }
  }
  var silent = new SilentSignIn({
    interactiveInFlight: async () => interactiveInFlight || await email.waiting(),
    alreadySignedIn: async () => await loadSession(area) !== null,
    attempt: async () => {
      const provider = silentProviderFor(await loadWebIdentity(area));
      if (provider === null) return { ok: false };
      const result = await runPkceAttempt(provider, {
        target: await authTarget(),
        area,
        redirectUri: launcher.redirectUri,
        launch: (url) => launcher.capture(url, false),
        randomBytes,
        nowSec
      });
      if (!result.ok) return { ok: false };
      armAlarm(result.session.expiresAt);
      return { ok: true };
    }
  });
  async function handleWebSignal(identity) {
    await saveWebIdentity(identity, area);
    if (identity === null) return { ok: false };
    return silent.run();
  }
  async function signOut() {
    const session = await loadSession(area);
    if (session !== null) {
      await revokeSession(await authTarget(), session.accessToken);
    }
    await clearSession(area);
    await ext.alarms.clear(REFRESH_ALARM);
  }
  async function freshAccessToken() {
    const session = await loadSession(area);
    if (session === null) return { ok: false, reason: "signed_out" };
    if (!needsRefresh(session.expiresAt, nowSec())) {
      return { ok: true, accessToken: session.accessToken };
    }
    const outcome = await singleFlightRefresh();
    if (outcome.ok) {
      armAlarm(outcome.session.expiresAt);
      return { ok: true, accessToken: outcome.session.accessToken };
    }
    return {
      ok: false,
      reason: outcome.failure === "retry" ? "network" : "signed_out"
    };
  }
  var playUrl = selectPlayUrl(navigator.userAgent);
  async function playFromPill(request) {
    const bases = await loadBases(false);
    return handlePlayRequest(buildEnvelope(request.format, request.document), {
      apiBaseUrl: bases.apiBaseUrl,
      containsOrigins: (origins) => ext.permissions.contains({ origins: [...origins] }),
      freshAccessToken,
      withPictures,
      mayAskFor: mayAskForPictures,
      postPuzzle,
      playUrl,
      openTab: async (url) => {
        await ext.tabs.create({ url });
      }
    });
  }
  ext.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const type = message?.type;
    if (type === AUTH_CALLBACK) {
      const tabId = sender.tab?.id;
      if (tabId !== void 0) {
        pending.deliver(tabId, message.url);
      }
      sendResponse({ ok: true });
      return false;
    }
    if (type === PLAY_REQUEST) {
      void playFromPill(message).then(sendResponse);
      return true;
    }
    if (type === PILL_REPORT || type === PILL_ASK) {
      void relayPill(message, sender, ext.runtime.id, {
        toFrame: (tabId, frameId, sent) => ext.tabs.sendMessage(tabId, sent, { frameId })
      }).then(sendResponse);
      return true;
    }
    if (type === AUTH_SIGN_IN) {
      const { provider } = message;
      void signIn(provider).then(sendResponse);
      return true;
    }
    if (type === AUTH_EMAIL_START) {
      void email.start().then(sendResponse);
      return true;
    }
    if (type === AUTH_EMAIL_STATE) {
      void email.awaits(sender).then(sendResponse);
      return true;
    }
    if (type === AUTH_EMAIL_CODE) {
      const handed = message;
      void email.deliver(sender, handed.email, handed.code).then(sendResponse);
      return true;
    }
    if (type === AUTH_SILENT_SIGN_IN) {
      void silent.run().then(sendResponse);
      return true;
    }
    if (type === AUTH_WEB_SIGNAL) {
      void handleWebSignal(message.identity).then(
        sendResponse
      );
      return true;
    }
    if (type === AUTH_SIGN_OUT) {
      void signOut().then(() => sendResponse({ ok: true }));
      return true;
    }
    if (type === AUTH_TOKEN) {
      void freshAccessToken().then(sendResponse);
      return true;
    }
    return false;
  });
  ext.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== REFRESH_ALARM) return;
    void runScheduledRefresh();
  });
  ext.tabs.onRemoved.addListener((tabId) => {
    pending.cancel(tabId);
    void email.tabClosed(tabId);
  });
  async function rearm() {
    const session = await loadSession(area);
    if (session === null) return;
    if (needsRefresh(session.expiresAt, nowSec())) {
      await runScheduledRefresh();
    } else {
      armAlarm(session.expiresAt);
    }
  }
  ext.runtime.onStartup.addListener(() => void rearm());
  ext.runtime.onInstalled.addListener(() => {
    void chrome.storage.local.remove(LEGACY_SETTINGS_KEY);
    void rearm();
  });
})();
