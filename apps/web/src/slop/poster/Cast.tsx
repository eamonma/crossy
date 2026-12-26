// The poster's field: a real textarea, and its letters cast in gold under it. The two have one face, one size
// and one width, so their rows break at the same places and the caret, a selection and a spelling mark land
// on the letters. The browser has the text, the selection, paste and the keyboard.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";
import { Copy } from "@crossy/copy/web";
import { typeset } from "../say";
import { AIR, setting } from "./setting";
import type { Advance, Face, Setting } from "./setting";

const FACES: Readonly<Record<Face, string>> = {
  wide: '"Bowlby One", Impact, system-ui, sans-serif',
  narrow: "Anton, Impact, system-ui, sans-serif",
};
/** An example is cast with air between its letters. */
const airy: Advance = (face, character) => advance(face, character) + AIR;
let pen: CanvasRenderingContext2D | null = null;
const known = new Map<string, number>();
const advance: Advance = (face, character) => {
  const key = `${face}${character}`;
  let wide = known.get(key);
  if (wide === undefined) {
    pen ??= document.createElement("canvas").getContext("2d");
    if (pen === null) return 0.7;
    pen.font = `100px ${FACES[face]}`;
    // As the stylesheet sets them.
    wide = pen.measureText(character.toUpperCase()).width / 100;
    known.set(key, wide);
  }
  return wide;
};

/** Where the caret is, or null while there is none to draw. The browser's own is a hair, whatever the size of
 * the letters. */
function useCaret(field: RefObject<HTMLTextAreaElement | null>): number | null {
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const look = (): void => {
      const { current } = field;
      if (current === null) return;
      setAt(
        document.activeElement === current &&
          !current.readOnly &&
          current.selectionStart === current.selectionEnd
          ? current.selectionEnd
          : null,
      );
    };
    look();
    const events = ["selectionchange", "focusin", "focusout", "input"];
    for (const name of events) document.addEventListener(name, look);
    return () => {
      for (const name of events) document.removeEventListener(name, look);
    };
  }, [field]);
  return at;
}

/** Until the faces are here there is nothing to measure. */
const SOON: Setting = { face: "wide", em: 44, rows: 1, scrolls: false };

export function Cast({
  words,
  here,
  example,
  done = false,
  field,
  readOnly,
  onType,
  onEnter,
  onFocus,
  onBlur,
  wrong,
}: {
  words: string;
  /** The poster's faces are here (useFaces.ts). Letters in some other face would be the wrong size, and
   * then jump. */
  here: boolean;
  /** Something to type, which stands there quietly while nothing is typed and nobody is about to. */
  example: string | null;
  /** Nobody is in the middle of a word (setting.ts). */
  done?: boolean;
  field: RefObject<HTMLTextAreaElement | null>;
  readOnly: boolean;
  onType: (words: string) => void;
  onEnter: () => void;
  onFocus: () => void;
  onBlur: () => void;
  /** The id of what says why the words cannot be taken, or null. */
  wrong: string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ wide: 0, tall: 0 });
  useLayoutEffect(() => {
    const at = box.current!;
    const look = (): void => {
      // The words have the width between the paddings, and all of the height.
      const { paddingLeft, paddingRight } = getComputedStyle(at);
      const wide =
        at.clientWidth -
        (parseFloat(paddingLeft) || 0) -
        (parseFloat(paddingRight) || 0);
      const tall = at.clientHeight;
      setRoom((was) =>
        was.wide === wide && was.tall === tall ? was : { wide, tall },
      );
    };
    look();
    const watch = new ResizeObserver(look);
    watch.observe(at);
    return () => watch.disconnect();
  }, []);

  const shown = words !== "" ? words : example !== null ? typeset(example) : "";
  // The last character is one of no width, so a space at the end of a row counts. After an example it would
  // only take air for itself.
  const end = words === "" && shown !== "" ? "" : "\u200b";
  const caret = useCaret(field);
  const last = useRef<{ room: typeof room; set: Setting } | null>(null);
  const set = here
    ? setting(
        // An empty poster has a caret as large as one word's letters.
        shown === "" ? "a" : shown,
        room,
        words === "" ? airy : advance,
        last.current?.room === room ? last.current.set : null,
        done,
      )
    : SOON;
  useLayoutEffect(() => {
    last.current = words === "" || !here ? null : { room, set };
  });

  return (
    <div ref={box} className="sp-room" data-scrolls={set.scrolls || undefined}>
      <div
        className="sp-cast ph-no-capture"
        data-face={set.face}
        data-many={set.rows > 4 || undefined}
        data-example={words === "" || undefined}
        data-soon={!here || undefined}
        style={
          {
            fontSize: `${set.em.toFixed(1)}px`,
            ...(words === "" && { letterSpacing: `${AIR}em` }),
            ...(set.measure !== undefined && {
              width: `${set.measure}px`,
              marginInline: "auto",
            }),
          } as CSSProperties
        }
      >
        <i aria-hidden>
          {shown}
          {end}
        </i>
        <b aria-hidden>
          {shown}
          {end}
        </b>
        {/* The caret stands in a copy of the words that nobody sees, and that breaks where the field breaks. */}
        {caret !== null && (
          <span className="sp-caret" aria-hidden>
            {words.slice(0, caret)}
            {/* Its key starts the blink again, so it is never out while somebody types. */}
            <em key={`${caret}:${words.length}`} />
            {/* Before the example, while there is nothing else. */}
            {words === "" ? shown : words.slice(caret)}
            {end}
          </span>
        )}
        <textarea
          ref={field}
          className="sp-field ph-no-capture"
          rows={1}
          value={words}
          readOnly={readOnly}
          aria-label={Copy.slop.ask.words}
          // Never seen. A screen reader is told that it is an example, not something typed.
          placeholder={
            example !== null
              ? Copy.slop.ask.exampleSaid({ words: typeset(example) })
              : undefined
          }
          enterKeyHint="next"
          autoComplete="off"
          autoCapitalize="none"
          aria-invalid={wrong !== null || undefined}
          {...(wrong !== null && { "aria-describedby": wrong })}
          onChange={(e) => onType(e.target.value.replace(/\s*\n\s*/g, " "))}
          onFocus={onFocus}
          onBlur={onBlur}
          // One line, however many rows it takes: Enter goes on, as the phone's keyboard says.
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            onEnter();
          }}
        />
      </div>
    </div>
  );
}
