// What everyone was like, said in a sentence under a finished room's board once the ceremony is over,
// and on every later visit (design/post-game/PERSONALITIES.md). Yours stands first with its counted
// line. One press on Everyone opens the whole sentence, each person's part washed in the colour the
// board has them in. Pressing a part lights their squares and says their line under it; pressing it
// again puts the board back. On a desk, pointing at a part lights them too.
//
// Someone who placed nothing reads everyone else's straight away. A sentence, never a list with
// counts: two people's numbers are never on screen together. Colour is never the only sign of who:
// a part says its name, and so does the line under it.
//
// The parts are spans with a button's role, since a button cannot wrap across lines and a long
// sentence must.
import { Copy } from "@crossy/copy/web";
import { useId } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import { useRoomBits } from "../roomBits";
import { othersSentence, yours } from "./sentence";
import type { PersonalitiesView } from "./usePersonalities";
import "./personalities.css";

export function Personalities({ view }: { view: PersonalitiesView }) {
  const { people } = useRoomBits();
  const panel = useId();
  const hint = useId();
  const { mine, others, tonight, pressed } = view;
  const nameOf = (id: string): string =>
    people.nameOf(id) ?? Copy.common.someone;
  const open = view.open || mine === null;
  const shown =
    pressed === null
      ? null
      : pressed === mine?.userId
        ? mine
        : (others.find((p) => p.userId === pressed) ?? null);

  const part = (userId: string, text: string) => (
    <Part
      key={userId}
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
      className="ps"
      data-part="personalities"
      data-open={open ? "" : undefined}
      aria-label={Copy.personality.everyoneName}
    >
      <span id={hint} className="sr-only">
        {Copy.personality.light}
      </span>
      {open ? (
        <div id={panel} className="ps-open">
          <p className="ps-say">
            {mine !== null && <>{part(mine.userId, yours(mine, tonight))} </>}
            {othersSentence(others, nameOf).map((piece, i) =>
              "text" in piece ? (
                <span key={i}>{piece.text}</span>
              ) : (
                part(piece.userId, piece.part)
              ),
            )}
          </p>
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
        </div>
      ) : (
        <>
          <p className="ps-mine">{yours(mine, tonight)}</p>
          <p className="ps-line">{mine.line}</p>
        </>
      )}
      {mine !== null && others.length > 0 && (
        <button
          type="button"
          className="ps-all"
          aria-expanded={open}
          onClick={view.toggle}
        >
          {others.length === 1
            ? nameOf(others[0]!.userId)
            : Copy.personality.everyone}
        </button>
      )}
    </section>
  );
}

function Part({
  text,
  color,
  pressed,
  hint,
  onPress,
  onPoint,
}: {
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
