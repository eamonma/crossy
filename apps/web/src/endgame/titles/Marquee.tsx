// The Marquee (design/post-game/ENDGAME.md 5.9, ruling 55): after the finish the room's titles stand
// as a credits row with the room (under the board, never above it: EndgameRoom.tsx), "The proofreader · Mara", "The seesaw · Ivo and Sena", the
// rarest first (marqueeOrder.ts). Each is a button that plays its title's moment alone on the reveal
// stage. On a phone the lead shows and +N opens the rest. The porcelain animals standing on the
// board are the where; the clue list's Titles section stays the full list, with its lines. Titles
// stay off the share card (ruling 38).
//
// Names are never cut short or shrunk (as on iOS and Android). The wide row scrolls sideways; on a
// phone, who does not fit beside the lead's title goes beneath it, one to a line if need be, and
// the head grows to hold them (creditFit.ts). The +N list sets its credits the same way.
import { Copy } from "@crossy/copy/web";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { joinList } from "../../ui/listJoin";
import { creditForm } from "./creditFit";
import type { CreditForm } from "./creditFit";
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
  const list = useRef<HTMLOListElement>(null);
  const { order, lead, more } = marqueeOf(credits);

  // The +N list stands over the room down to the column's foot (its `--c-foot`, on a phone) and
  // scrolls past that: its names beneath their titles can run taller than the room under the head.
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    const foot = parseFloat(getComputedStyle(el).getPropertyValue("--c-foot"));
    const room =
      window.innerHeight -
      el.getBoundingClientRect().top -
      (Number.isFinite(foot) ? foot : 0) -
      8;
    el.style.maxHeight = `${Math.max(120, room)}px`;
  }, [open]);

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
  // `fit`: on a line of its own width, so who may go beneath the title (the lead and the +N list).
  const item = (i: number, fit = false) => (
    <CreditButton
      key={i}
      credit={credits[i]!}
      hint={hint}
      playing={playing === i}
      fit={fit}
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
        <div className="tm-item tm-lead">{item(lead, true)}</div>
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
        <ol ref={list} id={panel} className="tm-panel">
          {order.slice(1).map((i) => (
            <li key={i}>{item(i, true)}</li>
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
  fit,
  onPlay,
}: {
  credit: Credit;
  /** The spoken hint's id: what pressing it does. */
  hint: string;
  playing: boolean;
  /** Set to its own line's width: who goes beneath the title when the credit would not fit. */
  fit: boolean;
  onPlay: () => void;
}) {
  const people = credit.people;
  const names = joinList(people.map((p) => p.name));
  const button = useRef<HTMLButtonElement>(null);
  const measure = useRef<HTMLSpanElement>(null);
  const [form, setForm] = useState<CreditForm>("beside");
  const measured = fit && people.length > 0;

  // The credit on one line and who on a line of their own, measured unseen, against the button's
  // own line: again when either changes size (a resize, the display face arriving).
  useLayoutEffect(() => {
    const el = button.current;
    const m = measure.current;
    if (!measured || !el || !m) return;
    const read = () => {
      const s = getComputedStyle(el);
      const within =
        el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
      const [line, together] = [...m.children].map(
        (c) => (c as HTMLElement).offsetWidth,
      );
      setForm(creditForm(line ?? 0, together ?? 0, within));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    ro.observe(m);
    return () => ro.disconnect();
  }, [measured, credit.name, names]);

  const shown = measured ? form : "beside";
  const dots = people.map((p) => (
    <i key={p.id} className="tm-dot" style={{ background: p.color }} />
  ));
  return (
    <button
      ref={button}
      type="button"
      className="tm-credit"
      data-form={shown === "beside" ? undefined : shown}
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
      {people.length > 0 &&
        (shown === "stacked" ? (
          <span className="tm-who" data-stack="" aria-hidden>
            {people.map((p) => (
              <span key={p.id} className="tm-person">
                <i className="tm-dot" style={{ background: p.color }} />
                <span className="tm-names">{p.name}</span>
              </span>
            ))}
          </span>
        ) : (
          <span className="tm-who" aria-hidden>
            <span className="tm-sep">·</span>
            {dots}
            <span className="tm-names">{names}</span>
          </span>
        ))}
      {measured && (
        // Unseen: the credit on one line, and who on a line of their own.
        <span ref={measure} className="tm-measure" aria-hidden>
          <span className="tm-line">
            <span className="tm-name">{credit.name}</span>
            <span className="tm-who">
              <span className="tm-sep">·</span>
              {dots}
              <span className="tm-names">{names}</span>
            </span>
          </span>
          <span className="tm-who">
            {dots}
            <span className="tm-names">{names}</span>
          </span>
        </span>
      )}
    </button>
  );
}
