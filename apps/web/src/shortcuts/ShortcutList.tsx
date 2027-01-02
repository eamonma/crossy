// The keyboard shortcuts list, rendered from the catalog: a quiet heading per group (where its
// keys work), then one row per shortcut, what it does on the left and its keys as keycaps on the
// right. Settings' Keyboard section and the ⌘/ dialog both render this, so the two cannot differ.
// One rhythm from the spacing scale: a row is its 24px keycap line plus 8px above and below, a
// heading sits 16px over its first label, and 24px separates a group from the row before it. Keys
// sit level with the label's first line, so a row with a link under it keeps its keys up top. The
// keys of one chord sit 4px apart, two chords 8px.
// Keycaps are drawn for the eye and hidden from assistive tech; each row speaks its keys once as
// plain text instead.
import { useId } from "react";
import { Copy } from "@crossy/copy/web";
import { Keycap } from "../reactions/Keycap";
import { cx } from "../ui/primitives";
import { GROUPS, SHORTCUTS, keycaps, shownChords } from "./catalog";
import type { Shortcut } from "./catalog";
import type { Chord } from "./chords";

/** One character outside ASCII: a key's symbol rather than its name. */
const GLYPH = /^[^\x20-\x7e]$/;

export function Keys({ chord, mac }: { chord: Chord; mac: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      {keycaps(chord, mac).map((cap, i) => (
        <Keycap
          key={i}
          size="md"
          // A lone symbol (⌘ ⇧ ⌫) falls back out of the mono face and draws small; the UI face
          // draws it at the size of the letters beside it.
          className={GLYPH.test(cap) ? "font-sans text-ui" : undefined}
        >
          {cap}
        </Keycap>
      ))}
      {chord.held === true && (
        <span className="ml-1 text-caption text-text-subtle" aria-hidden>
          {Copy.keyboard.key.held}
        </span>
      )}
    </span>
  );
}

function spoken(s: Shortcut, mac: boolean): string {
  return shownChords(s)
    .map((c) => keycaps(c, mac).join(" "))
    .join(", ");
}

function Row({
  s,
  mac,
  hrefFor,
  onLink,
}: {
  s: Shortcut;
  mac: boolean;
  hrefFor: (section: string) => string;
  onLink?: ((section: string) => void) | undefined;
}) {
  return (
    <li className="flex flex-wrap items-start justify-end gap-x-5 gap-y-1 py-2">
      {/* With no width for words and keys, the keys go under. */}
      <div className="min-w-0 grow basis-32 text-ui text-text">
        <div className="flex min-h-5 items-center">{s.label}</div>
        {s.link !== undefined && (
          <div className="text-caption">
            <a
              href={hrefFor(s.link.section)}
              onClick={(e) => {
                if (onLink === undefined) return;
                e.preventDefault();
                onLink(s.link!.section);
              }}
              className="text-text-accent rounded-2 underline-offset-2 hover:underline"
            >
              {s.link.label}
            </a>
          </div>
        )}
      </div>
      <div className="flex min-h-5 max-w-full shrink-0 flex-wrap items-center justify-end gap-2">
        <span className="sr-only">{spoken(s, mac)}</span>
        {shownChords(s).map((chord, i) => (
          <Keys key={i} chord={chord} mac={mac} />
        ))}
      </div>
    </li>
  );
}

export function ShortcutList({
  mac,
  hrefFor,
  onLink,
  className,
}: {
  mac: boolean;
  /** Where a row's Settings link points. */
  hrefFor: (section: string) => string;
  /** Takes a link click in place of the browser's own navigation. */
  onLink?: (section: string) => void;
  className?: string;
}) {
  // Settings and the dialog can both be on screen: each list keeps its own heading ids.
  const uid = useId();
  return (
    <div className={cx("flex flex-col gap-4", className)}>
      {GROUPS.map((group) => (
        <section key={group.id} aria-labelledby={`${uid}-${group.id}`}>
          <h3
            id={`${uid}-${group.id}`}
            className="m-0 font-sans text-ui font-medium text-text-muted"
          >
            {group.heading}
          </h3>
          <ul className="m-0 mt-2 list-none p-0">
            {SHORTCUTS.filter((s) => s.group === group.id).map((s) => (
              <Row
                key={s.id}
                s={s}
                mac={mac}
                hrefFor={hrefFor}
                onLink={onLink}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
