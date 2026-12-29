// The words the popup and options pages start with. Their HTML is structure only: each page sets
// its title, the logo's spoken name and every element's text from the catalog as its script
// loads, so there is no second copy of the English in public/*.html (page-text.test.ts holds
// that). Rendering from script, rather than templating the HTML at build, keeps the build a plain
// esbuild run and the committed Safari copy a straight mirror of dist. Each page's map is a
// function, so the other page's bundle never builds it.

import * as Copy from "@crossy/copy/extension";

/** Element id to its text, for public/popup.html. */
export function popupText(): Readonly<Record<string, string>> {
  return { status: Copy.browserExtension.popup.looking };
}

/** Element id to its text, for public/options.html. */
export function optionsText(): Readonly<Record<string, string>> {
  const options = Copy.browserExtension.options;
  return {
    lede: options.lede,
    pillHeading: options.pill.heading,
    pillLede: options.pill.lede,
    pillGuardianLabel: options.pill.show({ site: "guardian" }),
    pillNytLabel: options.pill.show({ site: "nyt" }),
    pillCellsWordsLabel: options.pill.show({ site: "cellsWords" }),
  };
}

/** Element id to its text, for public/options.html's local-development section. Only a
 *  development build reveals that section and sets these (options-local-dev.ts). */
export function localDevText(): Readonly<Record<string, string>> {
  const options = Copy.browserExtension.options;
  return {
    advancedHeading: options.advanced.heading,
    advancedLede: options.advanced.lede,
    apiBaseLabel: options.advanced.apiBase,
    authBaseLabel: options.advanced.authBase,
    publishableKeyLabel: options.advanced.publishableKey,
    save: options.advanced.save,
    reset: options.advanced.reset,
  };
}

/** Title the page, name its logo, and fill each element the map names. */
export function applyPageText(
  doc: Document,
  title: string,
  text: Readonly<Record<string, string>>,
): void {
  doc.title = title;
  for (const lockup of doc.querySelectorAll(".lockup"))
    lockup.setAttribute("aria-label", Copy.common.appName);
  for (const [id, value] of Object.entries(text)) {
    const el = doc.getElementById(id);
    if (el !== null) el.textContent = value;
  }
}
