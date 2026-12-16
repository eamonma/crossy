// The options page's local-development section: point a development build at a local stack by
// overriding the API base, the auth base and the publishable key. Only a development build calls
// this (options.ts, behind __CROSSY_DEV__); a production bundle leaves this module out, and
// options.html ships the section hidden. Saving requests the optional host permission for each
// overridden origin (on demand, inside the click gesture, never at install).

import * as Copy from "@crossy/copy/extension";
import { localDevText } from "./page-text";
import {
  clearOverrides,
  DEFAULT_API_BASE,
  DEFAULT_AUTH_BASE,
  loadOverrides,
  normalizeBaseUrl,
  requestOriginPermissions,
  saveOverrides,
} from "./settings";
import type { Overrides } from "./settings";

/** Reveal the section, fill its words and wire its fields. */
export function wireLocalDev(doc: Document): void {
  const section = doc.getElementById("localDev");
  if (section === null) return;
  for (const [id, value] of Object.entries(localDevText())) {
    const el = doc.getElementById(id);
    if (el !== null) el.textContent = value;
  }
  section.hidden = false;

  const apiBaseUrlEl = doc.getElementById("apiBaseUrl") as HTMLInputElement;
  const authBaseUrlEl = doc.getElementById("authBaseUrl") as HTMLInputElement;
  const publishableKeyEl = doc.getElementById(
    "publishableKey",
  ) as HTMLInputElement;
  const saveEl = doc.getElementById("save") as HTMLButtonElement;
  const resetEl = doc.getElementById("reset") as HTMLButtonElement;
  const statusEl = doc.getElementById("status") as HTMLParagraphElement;
  const advanced = Copy.browserExtension.options.advanced;

  async function init(): Promise<void> {
    const overrides = await loadOverrides();
    apiBaseUrlEl.value = overrides.apiBaseUrl ?? "";
    authBaseUrlEl.value = overrides.authBaseUrl ?? "";
    publishableKeyEl.value = overrides.publishableKey ?? "";
    apiBaseUrlEl.placeholder = DEFAULT_API_BASE;
    authBaseUrlEl.placeholder = DEFAULT_AUTH_BASE;
  }

  saveEl.addEventListener("click", () => {
    const overrides: {
      apiBaseUrl?: string;
      authBaseUrl?: string;
      publishableKey?: string;
    } = {};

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
      (base): base is string => base !== undefined,
    );
    void (async () => {
      // One request carrying every origin, first await: Firefox drops the gesture
      // after any await, so a second sequential request would throw (settings.ts).
      const granted =
        toRequest.length === 0 || (await requestOriginPermissions(toRequest));
      await saveOverrides(overrides as Overrides);
      statusEl.textContent = granted
        ? advanced.saved
        : advanced.savedWithoutAccess;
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
}
