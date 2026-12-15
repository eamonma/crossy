// The keyboard shortcuts dialog's opener, for surfaces inside the shell that offer a row for it
// (the room's you door). The shell owns the dialog and provides the opener; outside the shell
// there is no dialog, so the hook returns null and the row does not stand.
import { createContext, useContext } from "react";

const OpenerContext = createContext<(() => void) | null>(null);

/** Provides the opener to everything under the shell's content frame. */
export const ShortcutsOpener = OpenerContext;

/** Opens the keyboard shortcuts dialog, or null outside the shell. */
export function useOpenShortcuts(): (() => void) | null {
  return useContext(OpenerContext);
}
