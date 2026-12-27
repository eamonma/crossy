// The sender's line after a call, when somebody of the room is away (design/solve/ASKING.md A8): the call
// went to whoever is here, and these are the others. Pressing a face asks that person about the clue just
// called. Under a pointer or the focus the small words are that person's name.
import { useLayoutEffect, useRef, useState } from "react";
import { Copy } from "@crossy/copy/web";
import { AskFace } from "./AskFaces";
import type { Askable } from "./people";
import type { Clue } from "../domain/types";
import { sentLine } from "../flare/lines";
import { clueName } from "./words";
import "./asks.css";

/** A face and the space before it. */
const FACE = 32;
const STEP = FACE + 6;
const MOST = 6;
/** What the card has beside the words: its own room and the margins round it. */
const AROUND = 60;

export function CalledLine({
  clue,
  people,
  onAsk,
}: {
  clue: Clue;
  /** Those who are away, the most recently here first. */
  people: readonly Askable[];
  onAsk: (person: Askable) => void;
}) {
  const words = useRef<HTMLSpanElement>(null);
  const [fits, setFits] = useState(Math.min(MOST, people.length));
  const [over, setOver] = useState<Askable | null>(null);
  useLayoutEffect(() => {
    const taken = words.current?.offsetWidth ?? 0;
    const room = Math.floor((window.innerWidth - taken - AROUND) / STEP);
    setFits(Math.max(1, Math.min(MOST, people.length, room)));
  }, [people.length]);
  const label = clueName(clue);
  const said = (person: Askable): string =>
    Copy.asking.menu.person({ name: person.name, label });
  return (
    <div className="called-line">
      <div className="called-line-words">
        <span ref={words} className="called-line-sent">
          {sentLine(clue)}
        </span>
        {/* It takes no width of its own, so a long name never moves the faces. */}
        <span className="called-line-hint" aria-hidden>
          {over?.name ?? Copy.asking.menu.people}
        </span>
      </div>
      <div className="called-line-faces">
        {people.slice(0, fits).map((person) => (
          <button
            key={person.userId}
            type="button"
            className="called-line-face"
            aria-label={said(person)}
            onPointerEnter={() => setOver(person)}
            onPointerLeave={() => setOver(null)}
            onFocus={() => setOver(person)}
            onBlur={() => setOver(null)}
            // The board keeps the keyboard, so typing goes on after a press.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onAsk(person)}
          >
            <AskFace person={person} px={FACE} />
          </button>
        ))}
      </div>
    </div>
  );
}
