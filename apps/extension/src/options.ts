// Options page. Every build shows the pill switches (which publisher pages show Play in Crossy).
// The extension is production-configured out of the box (settings.ts bakes the API base, auth base
// and publishable key), so pointing it at a local stack is a development build's alone: the
// local-development section (options-local-dev.ts) is revealed and wired only behind
// __CROSSY_DEV__, and a production bundle leaves it out. Every word comes from the copy catalog
// (page-text.ts).

import * as Copy from "@crossy/copy/extension";
import { applyPageText, optionsText } from "./page-text";
import { loadPillDisabled, setPillDisabled } from "./pill/toggle";
import { wireLocalDev } from "./options-local-dev";

applyPageText(document, Copy.browserExtension.options.title, optionsText());

if (__CROSSY_DEV__) wireLocalDev(document);

// ---- Pill visibility (src/pill/toggle.ts) ----
// These save on change and need no host permission.

const pillGuardianEl = document.getElementById(
  "pillGuardian",
) as HTMLInputElement;
const pillNytEl = document.getElementById("pillNyt") as HTMLInputElement;
const pillCellsWordsEl = document.getElementById(
  "pillCellsWords",
) as HTMLInputElement;

async function initPillToggles(): Promise<void> {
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
