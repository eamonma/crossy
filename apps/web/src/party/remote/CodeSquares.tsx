// A TV's code as six of the board's squares, two threes, the way the TV shows it. A real input lies
// over them with its text unseen, so typing, paste and a screen reader all meet a field; the
// squares are its picture and are hidden from assistive tech. The square the next key
// lands in wears your colour, as your cursor does on the board.
import { useState } from "react";
import type { CSSProperties, Ref } from "react";
import { Copy } from "@crossy/copy/web";
import { SCREEN_CODE_LENGTH } from "@crossy/protocol";

/** entering: typing. busy: on its way. refused: the code stands, quiet, until the next key.
 * done: accepted. */
export type SquaresState = "entering" | "busy" | "refused" | "done";

export function CodeSquares({
  ref,
  code,
  state,
  invalid,
  describedBy,
  you,
  onType,
  onSubmit,
}: {
  ref?: Ref<HTMLInputElement>;
  code: string;
  state: SquaresState;
  invalid: boolean;
  describedBy?: string;
  /** Your colour, as a CSS colour. */
  you?: string | undefined;
  /** The field's whole new value, as typed or pasted. */
  onType: (raw: string) => void;
  onSubmit: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const cursorAt =
    !focused || state === "busy" || state === "done"
      ? null
      : state === "refused"
        ? 0
        : code.length < SCREEN_CODE_LENGTH
          ? code.length
          : null;
  const half = SCREEN_CODE_LENGTH / 2;
  return (
    <div
      data-part="tv-squares"
      className="tv-squares focus-host"
      data-quiet={state === "refused" || undefined}
      data-busy={state === "busy" || undefined}
      data-done={state === "done" || undefined}
      style={
        you === undefined ? undefined : ({ "--you": you } as CSSProperties)
      }
    >
      {[0, 1].map((group) => (
        <div
          key={group}
          data-part="tv-squares-group"
          className="tv-squares-group"
          aria-hidden="true"
        >
          {Array.from({ length: half }, (_, i) => {
            const at = group * half + i;
            return (
              <span
                key={i}
                data-part="tv-square"
                className="tv-square"
                data-cursor={cursorAt === at || undefined}
                style={{ "--i": at } as CSSProperties}
              >
                {code[at] ?? ""}
              </span>
            );
          })}
        </div>
      ))}
      <input
        ref={ref}
        className="tv-squares-field"
        type="text"
        value={code}
        onChange={(e) => onType(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onSubmit();
          }
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        aria-label={Copy.remote.tv.codeLabel}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="characters"
        spellCheck={false}
        enterKeyHint="go"
      />
    </div>
  );
}
