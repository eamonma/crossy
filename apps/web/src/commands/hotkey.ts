// The menu's keyboard chord and how shortcuts read: Command on a Mac (and an iPad with a
// keyboard), Control elsewhere. Pure: the user agent arrives as an argument.
import { Copy } from "@crossy/copy/web";

/** True where the platform's modifier is Command. */
export function isMacPlatform(userAgent: string): boolean {
  return /Mac|iPhone|iPad|iPod/.test(userAgent);
}

interface Chord {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** ⌘K on a Mac, Ctrl+K elsewhere, with no other modifier. */
export function isCommandMenuKey(e: Chord, mac: boolean): boolean {
  if (e.key.length !== 1 || (e.key !== "k" && e.key !== "K")) return false;
  if (e.altKey || e.shiftKey) return false;
  return mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}

/** A modifier shortcut as a row shows it: ⌘B on a Mac, Ctrl+B elsewhere. */
export function shortcutLabel(key: string, mac: boolean): string {
  return mac ? `⌘${key}` : Copy.command.shortcut.ctrl({ key });
}
