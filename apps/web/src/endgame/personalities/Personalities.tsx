// What everyone was like, said in a sentence under a finished room's board once the ceremony is over,
// and on every later visit (design/post-game/PERSONALITIES.md). Yours stands first with its counted
// line. One press on Everyone opens the whole sentence, and one on Only you, the same button, closes it.
// Open, each person's part is washed in the colour the board has them in. Pressing a part lights their
// squares and says their line under it; pressing it again puts the board back. On a desk, pointing at a
// part lights them too.
//
// Someone who placed nothing reads everyone else's straight away. A sentence, never a list with
// counts: two people's numbers are never on screen together. Colour is never the only sign of who:
// a part says its name, and so does the line under it.
//
// A finger has the whole line: a press between two parts, or past the last, goes to the nearest one on the
// line it landed on, and every line is a finger tall. A mouse presses what it is on.
//
// The parts are spans with a button's role, since a button cannot wrap across lines and a long
// sentence must.
import { Copy } from "@crossy/copy/web";
import { useEffect, useId, useRef } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import { wordAt } from "../logTouch";
import { useRoomBits } from "../roomBits";
import { othersSentence, yours } from "./sentence";
import type { PersonalitiesView } from "./usePersonalities";
import "./personalities.css";

export function Personalities({ view }: { view: PersonalitiesView }) {
  const { people } = useRoomBits();
  const hint = useId();
  const { mine, others, tonight, pressed } = view;
  const nameOf = (id: string): string =>
    people.nameOf(id) ?? Copy.common.someone;
  const open = view.open || mine === null;
  const root = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const closes = mine !== null && others.length > 0 && view.open;
  const { toggle } = view;
  useEffect(() => {
    if (!closes) return;
    const onKey = (e: globalThis.KeyboardEvent): void => {
      const el = root.current;
      if (e.key !== "Escape" || e.defaultPrevented || el === null) return;
      // Off the finished board the words wait under the log, and Escape is not theirs.
      if (el.closest("[inert]") !== null) return;
      if ((e.target as Element | null)?.closest?.("[role=dialog]")) return;
      e.preventDefault();
      // The part that had the keyboard goes with the sentence.
      if (el.contains(document.activeElement)) button.current?.focus();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closes, toggle]);

  /** A finger that landed on no part. */
  const near = (e: React.MouseEvent<HTMLElement>): void => {
    const { pointerType } = e.nativeEvent as globalThis.PointerEvent;
    if (pointerType === "mouse" || (e.target as Element).closest(".ps-part"))
      return;
    const drawn = [
      ...e.currentTarget.querySelectorAll<HTMLElement>("[data-who]"),
    ].flatMap((el) =>
      [...el.getClientRects()].map((r) => ({ r, who: el.dataset["who"]! })),
    );
    const at = wordAt(
      { x: e.clientX, y: e.clientY },
      drawn.map(({ r }) => r),
    );
    if (at !== null) view.press(drawn[at]!.who);
  };
  const shown =
    pressed === null
      ? null
      : pressed === mine?.userId
        ? mine
        : (others.find((p) => p.userId === pressed) ?? null);

  const part = (userId: string, text: string) => (
    <Part
      key={userId}
      who={userId}
      text={text}
      color={people.colorOf(userId)}
      pressed={pressed === userId}
      hint={hint}
      onPress={() => view.press(userId)}
      onPoint={(on) => view.point(on ? userId : null)}
    />
  );

  return (
    <section
      ref={root}
      className="ps"
      data-part="personalities"
      data-open={open ? "" : undefined}
      aria-label={Copy.personality.everyoneName}
    >
      <span id={hint} className="sr-only">
        {Copy.personality.light}
      </span>
      {open ? (
        <div className="ps-open">
          {/* The parts are the buttons; this only finds the one a finger meant. */}
          <p className="ps-say" onClick={near}>
            {mine !== null && <>{part(mine.userId, yours(mine, tonight))} </>}
            {othersSentence(others, nameOf).map((piece, i) =>
              "text" in piece ? (
                <span key={i}>{piece.text}</span>
              ) : (
                part(piece.userId, piece.part)
              ),
            )}
          </p>
        </div>
      ) : (
        <div>
          <p className="ps-mine">{yours(mine, tonight)}</p>
          <p className="ps-line">{mine.line}</p>
        </div>
      )}
      {/* Under a sentence longer than the column these two stay in sight (Tail.tsx). */}
      <div className="ps-keep">
        {open && (
          <p
            className="ps-line ps-under"
            data-said={shown === null ? undefined : ""}
            aria-live="polite"
          >
            {shown !== null && (
              <>
                <i
                  className="eg-dot"
                  style={{ background: people.colorOf(shown.userId) }}
                />
                <b>{shown === mine ? Copy.room.you : nameOf(shown.userId)}</b>{" "}
                {shown.line}
              </>
            )}
          </p>
        )}
        {mine !== null && others.length > 0 && (
          <button
            ref={button}
            type="button"
            className="ps-all"
            aria-expanded={open}
            onClick={toggle}
          >
            {open
              ? Copy.personality.onlyYou
              : others.length === 1
                ? nameOf(others[0]!.userId)
                : Copy.personality.everyone}
          </button>
        )}
      </div>
    </section>
  );
}

function Part({
  who,
  text,
  color,
  pressed,
  hint,
  onPress,
  onPoint,
}: {
  who: string;
  text: string;
  color: string;
  pressed: boolean;
  hint: string;
  onPress: () => void;
  onPoint: (on: boolean) => void;
}) {
  const mouse = (on: boolean) => (e: PointerEvent) => {
    if (e.pointerType === "mouse") onPoint(on);
  };
  return (
    <span
      role="button"
      tabIndex={0}
      className="ps-part"
      data-who={who}
      aria-pressed={pressed}
      aria-describedby={hint}
      style={{ "--c": color } as CSSProperties}
      onClick={onPress}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        if (!e.repeat) onPress();
      }}
      // A move, not an arrival: words that appear under a still pointer light nothing.
      onPointerMove={mouse(true)}
      onPointerLeave={mouse(false)}
    >
      {text}
    </span>
  );
}
