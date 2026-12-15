// Keyboard (web only): every keyboard shortcut, from the one catalog (shortcuts/catalog.ts), the
// same list the ⌘/ dialog shows. A line under the title teaches ⌘/; it hides on a touch screen,
// where there is no keyboard to press it. Reactions are one row that links to their own section.
import { useMemo } from "react";
import { Copy } from "@crossy/copy/web";
import { SHELL_CHORDS, isMacPlatform } from "../../shortcuts/chords";
import { Keys, ShortcutList } from "../../shortcuts/ShortcutList";
import { Section } from "./layout";

/** A placeholder no copy holds, to split the hint around its keycaps. */
const SLOT = "\u0000";

export function KeyboardSection() {
  const mac = useMemo(
    () =>
      typeof navigator !== "undefined" && isMacPlatform(navigator.userAgent),
    [],
  );
  const [before, after] = Copy.keyboard.hint({ keys: SLOT }).split(SLOT);
  return (
    <Section
      id="keyboard"
      title={Copy.keyboard.section}
      intro={
        <span data-shortcuts-hint="" className="pointer-coarse:hidden">
          {before}
          <Keys chord={SHELL_CHORDS.shortcuts} mac={mac} />
          {after}
        </span>
      }
    >
      <ShortcutList
        mac={mac}
        hrefFor={(section) => `#${section}`}
        className="pt-2"
      />
    </Section>
  );
}
