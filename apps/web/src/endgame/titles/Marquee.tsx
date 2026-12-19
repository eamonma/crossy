// The Marquee (design/post-game/ENDGAME.md 5.9, ruling 55): after the finish the room's titles stand
// as a credits row with the room (under the board, never above it: EndgameRoom.tsx), "The proofreader · Mara", "The seesaw · Ivo and Sena", the
// rarest first (marqueeOrder.ts). Each is a button that plays its title's moment alone on the reveal
// stage. On a phone the lead shows and +N opens the rest. The porcelain animals standing on the
// board are the where; the clue list's Titles section stays the full list, with its lines. Titles
// stay off the share card (ruling 38).
import { Copy } from "@crossy/copy/web";
import { useEffect, useId, useRef, useState } from "react";
import { joinList } from "../../ui/listJoin";
import type { Credit } from "./credits";
import { marqueeOf } from "./marqueeOrder";
import "./credits-row.css";

export function Marquee({
  credits,
  onPlay,
  playing,
  arrive,
}: {
  /** The titles as sent, in playing order. */
  credits: readonly Credit[];
  /** Play one title's moment alone: its index into `credits`. */
  onPlay: (index: number) => void;
  /** The title whose moment is playing, or null. */
  playing: number | null;
  /** It comes in after the finish's ceremony, so it eases in rather than appearing. */
  arrive: boolean;
}) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const hint = useId();
  const root = useRef<HTMLElement>(null);
  const { order, lead, more } = marqueeOf(credits);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  if (lead === null) return null;
  const play = (i: number) => {
    setOpen(false);
    onPlay(i);
  };
  const item = (i: number) => (
    <CreditButton
      key={i}
      credit={credits[i]!}
      hint={hint}
      playing={playing === i}
      onPlay={() => play(i)}
    />
  );
  return (
    <nav
      ref={root}
      className="tm-marquee"
      data-arrive={arrive || undefined}
      aria-label={Copy.endgame.reveal.list.title}
    >
      <span id={hint} className="sr-only">
        {Copy.endgame.reveal.marquee.play}
      </span>
      <ol className="tm-row" data-wide="">
        {order.map((i) => (
          <li key={i} className="tm-item">
            {item(i)}
          </li>
        ))}
      </ol>
      <div className="tm-row" data-narrow="">
        <div className="tm-item tm-lead">{item(lead)}</div>
        {more > 0 && (
          <button
            type="button"
            className="tm-more"
            aria-expanded={open}
            aria-controls={panel}
            aria-label={Copy.endgame.reveal.marquee.moreLabel({ count: more })}
            onClick={() => setOpen((o) => !o)}
          >
            {Copy.endgame.reveal.marquee.more({ count: more })}
          </button>
        )}
      </div>
      {open && (
        <ol id={panel} className="tm-panel">
          {order.slice(1).map((i) => (
            <li key={i}>{item(i)}</li>
          ))}
        </ol>
      )}
    </nav>
  );
}

function CreditButton({
  credit,
  hint,
  playing,
  onPlay,
}: {
  credit: Credit;
  /** The spoken hint's id: what pressing it does. */
  hint: string;
  playing: boolean;
  onPlay: () => void;
}) {
  const people = credit.people;
  const names = joinList(people.map((p) => p.name));
  return (
    <button
      type="button"
      className="tm-credit"
      data-playing={playing || undefined}
      aria-label={
        people.length === 0
          ? credit.name
          : Copy.endgame.reveal.marquee.item({
              name: credit.name,
              people: names,
            })
      }
      aria-describedby={hint}
      title={credit.line}
      onClick={onPlay}
    >
      <span className="tm-name">{credit.name}</span>
      {people.length > 0 && (
        <span className="tm-who" aria-hidden>
          <span className="tm-sep">·</span>
          {people.map((p) => (
            <i key={p.id} className="tm-dot" style={{ background: p.color }} />
          ))}
          <span className="tm-names">{names}</span>
        </span>
      )}
    </button>
  );
}
