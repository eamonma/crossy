// The extension's `_locales/<lang>/messages.json`: the strings the browser itself reads from the
// manifest (`__MSG_name__`), which no script can set. Chrome, Firefox and Safari share the
// format, and a store listing is translated through it. Only entries marked `manifest: true`.
import type { Catalog } from "../catalog";
import { snake } from "../catalog";
import { variantFor } from "./tree";

/** `messages.json` for English, or null when no entry is read from the manifest. */
export function emitExtensionLocale(catalog: Catalog): string | null {
  const messages: Record<string, { message: string; description: string }> = {};
  for (const s of catalog.surfaces) {
    for (const m of s.messages) {
      if (!m.manifest || !m.platforms.includes("extension")) continue;
      messages[snake(m.key)] = {
        // `$` opens a placeholder in a WebExtension message; `$$` is a literal one.
        message: variantFor(m, "extension").text.replace(/\$/g, "$$$$"),
        description: m.note.replace(/\s*\n\s*/g, " "),
      };
    }
  }
  if (Object.keys(messages).length === 0) return null;
  return `${JSON.stringify(messages, null, 2)}\n`;
}
