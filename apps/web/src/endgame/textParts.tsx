// Small pieces of type the column shares: a pick's sentences as headline and deck, a person
// as a dot and a name, a clue's tag and name, the board's squares as a strip.
import { Copy } from "@crossy/copy/web";
import { memo, useMemo } from "react";
import type { GridWord, RowWord } from "./logRows";
import type { RenderedPick, SentencePart } from "./sentences";
import { clockDigits, isSaid } from "./sentences";
import type { ClueRef } from "./wire";
import { WASH_ALPHA } from "../ui/mosaicReveal";
import { sentencesOf } from "./told";
import type { Mark } from "./wordStory";
import { useRoomBits } from "./roomBits";

export const tag = (c: ClueRef) =>
  Copy.solve.clueTag({ number: c.number, direction: c.direction });
export const label = (c: ClueRef) =>
  Copy.solve.clueName({ number: c.number, direction: c.direction });
export const digits = (s: number) => clockDigits(s);

/** Bind the last two words of a string so no paragraph ends on one word. */
export function bind(text: string): string {
  const i = text.lastIndexOf(" ");
  return i < 0 ? text : `${text.slice(0, i)}\u00a0${text.slice(i + 1)}`;
}

export function Person({ id, name }: { id: string; name: string }) {
  const { people } = useRoomBits();
  return (
    <span className="eg-name-lead">
      <i className="eg-dot" style={{ background: people.colorOf(id) }} />
      <span className="eg-name">{name}</span>
    </span>
  );
}

function Parts({ parts }: { parts: readonly SentencePart[] }) {
  const last = parts.length - 1;
  return (
    <>
      {parts.map((p, i) =>
        "text" in p ? (
          <span key={i}>{i === last ? bind(p.text) : p.text}</span>
        ) : (
          <Person key={i} id={p.user} name={p.name} />
        ),
      )}
    </>
  );
}

/** A pick said as a headline over its deck: its first sentence, then the rest two steps under.
 * A pick this build cannot say sets nothing, though some of its sentences are known: a pick is
 * said whole or not at all. */
export const Said = memo(function Said({
  pick,
  className,
  deck = true,
}: {
  pick: RenderedPick;
  className?: string;
  deck?: boolean;
}) {
  const { people } = useRoomBits();
  const sentences = useMemo(
    () => sentencesOf(pick.pick, people.nameOf),
    [pick, people],
  );
  const [head, ...rest] = sentences;
  if (!head || !isSaid(pick)) return null;
  return (
    <span className={`pw-said ${className ?? ""}`}>
      <span className="pw-headline">
        <Parts parts={head.parts} />
      </span>
      {deck && rest.length > 0 && (
        <span className="pw-deck">
          {rest.map((s, i) => (
            <span key={i}>
              {i > 0 ? " " : ""}
              <Parts parts={s.parts} />
            </span>
          ))}
        </span>
      )}
    </span>
  );
});

/** The board's own squares in a row: paper, lattice, wash under a correct letter, a ring round a
 * wrong one, a struck letter for one erased, quiet letters left alone. */
export const Squares = memo(function Squares({
  marks,
  side,
  by,
  quietInk = 0.2,
}: {
  marks: readonly Mark[];
  side: number;
  /** Whose go this is: the wash and ring wear their colour. */
  by: string;
  quietInk?: number;
}) {
  const { people } = useRoomBits();
  return (
    <span
      className="pw-squares ph-no-capture"
      aria-hidden
      style={{ height: side }}
    >
      {marks.map((m, i) => {
        const letter = m.k === "empty" ? "" : m.letter;
        const own = m.k === "typed";
        const colour =
          m.k === "stands" ? people.colorOf(m.by) : people.colorOf(by);
        return (
          <span
            key={i}
            className="pw-sq"
            data-k={m.k}
            data-right={
              m.k !== "empty" && m.k !== "erased"
                ? String(m.correct)
                : undefined
            }
            style={{
              width: side,
              height: side,
              fontSize: side * (letter.length > 1 ? 0.42 : 0.6),
              ["--c" as string]: colour,
              ["--wash" as string]: WASH_ALPHA,
              ["--quiet" as string]: quietInk,
            }}
          >
            {own && m.correct && <i className="pw-sq-wash" />}
            {own && !m.correct && <i className="pw-sq-ring" />}
            <b>{letter}</b>
          </span>
        );
      })}
    </span>
  );
});

/** A finished word as its row shows it: the letters that stood, each on its owner's wash. */
export const Chips = memo(function Chips({
  word,
  side,
}: {
  word: RowWord;
  side: number;
}) {
  const { people } = useRoomBits();
  return (
    <span
      className="pw-squares ph-no-capture"
      aria-hidden
      style={{ height: side }}
    >
      {word.chips.map((c, i) => (
        <span
          key={i}
          className="pw-sq"
          data-k="chip"
          style={{
            width: side,
            height: side,
            fontSize: side * (c.letter.length > 1 ? 0.4 : 0.6),
            ["--c" as string]: people.colorOf(c.owner),
            ["--wash" as string]: WASH_ALPHA,
          }}
        >
          {c.owner !== null && <i className="pw-sq-wash" />}
          <b>{c.letter}</b>
        </span>
      ))}
    </span>
  );
});

/** The clue as a title: a step down the scale only when it would run long. */
export function ClueTitle({ word }: { word: GridWord }) {
  const text = word.text;
  if (!text) return null;
  const n = text.length;
  return (
    <h2
      className="er-cluetitle"
      data-length={n > 110 ? "longest" : n > 70 ? "long" : undefined}
    >
      {bind(text)}
    </h2>
  );
}
