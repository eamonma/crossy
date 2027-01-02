// Writes help/shortcuts.json: every keyboard shortcut of the website by its id, with its keys. An article
// names a shortcut and never its keys, so that a key that moves takes the article with it
// (packages/help/README.md). src/shortcuts/helpShortcuts.test.ts holds the file to the list.
import { writeFileSync } from "node:fs";
import {
  HELP_SHORTCUTS,
  shortcutsForHelp,
} from "../src/shortcuts/helpShortcuts";

writeFileSync(HELP_SHORTCUTS, shortcutsForHelp());
console.log("help: wrote help/shortcuts.json");
