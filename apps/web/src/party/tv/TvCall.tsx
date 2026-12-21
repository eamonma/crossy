// A call to the room on the room's TV (design/solve/FLARE.md F19): for about 8 seconds the caller
// takes the roll's place, their name in their colour, the clue's number and direction, and the
// clue's full text set for reading across a room. The TV's board lights the called word in their
// colour with the called square solid (tvBoardFlare, drawn by CrosswordGrid). With the open clues
// up there is no board on screen, so the call carries the word's own row of squares, the open
// clues' own (clueView.ts). No duck: the roll stepping back is the TV's way of making room. One
// call at a time and joins, as on a phone (F14). Nothing here is interactive.
import type { CSSProperties } from "react";
import { Copy } from "@crossy/copy/web";
import { boardFlare } from "../../flare/boardFlare";
import { callerNames, wordName } from "../../flare/lines";
import type { FlareShown } from "../../flare/model";
import { ClueText } from "../../ui/ClueText";
import type { BoardFlare } from "../../ui/CrosswordGrid";
import { joinList } from "../../ui/listJoin";
import { RebusText, rebusStyle } from "../../ui/RebusText";
import { clueSquares } from "./clueView";
import type { SquareMarks } from "./clueView";

/** How long a call holds on the TV (F19): longer than a phone's 5 s, read from across a room. */
export const TV_FLARE_MS = 8000;

/** A name's place in the "is here" line, held by private-use marks so each name can wear its colour. */
const NAME = /\uE000(\d+)\uE001/;

/** The TV board's marks: the called word in the newest caller's TV colour, each square solid. */
export function tvBoardFlare(
  shown: FlareShown,
  phase: "on" | "fading",
  colorOf: (userId: string) => string,
): BoardFlare {
  return boardFlare(shown, phase, true, (c) => colorOf(c.userId));
}

export function TvCall({
  shown,
  phase,
  colorOf,
  squares,
}: {
  shown: FlareShown;
  phase: "on" | "fading";
  /** A person's colour on the TV. */
  colorOf: (userId: string) => string;
  /** The word's letters and marks, when no board is on screen to light; null when one is. */
  squares: {
    readonly fills: ReadonlyMap<number, string>;
    readonly marks: SquareMarks;
  } | null;
}) {
  const names = callerNames(shown);
  // room.flare.here with each name held as a token, then split, so the catalog's own order and
  // joining stand and only the names take colour.
  const line = Copy.room.flare.here({
    names: joinList(names.map((_, i) => `\uE000${i}\uE001`)),
    count: shown.callers.length,
  });
  const parts = line.split(NAME);
  const newest = shown.callers[shown.callers.length - 1]!;
  const called = new Map(shown.callers.map((c) => [c.cell, c.userId]));

  return (
    <div
      className="tv-call"
      data-phase={phase}
      style={{ "--who": colorOf(newest.userId) } as CSSProperties}
      aria-live="polite"
    >
      <p className="tv-call-who">
        {parts.map((part, i) => {
          if (i % 2 === 0)
            return part === "" ? null : <span key={i}>{part}</span>;
          const caller = shown.callers[Number(part)];
          if (caller === undefined) return null;
          return (
            <span
              key={i}
              className="tv-call-name"
              style={{ color: colorOf(caller.userId) }}
            >
              {names[Number(part)]}
            </span>
          );
        })}
      </p>
      <p className="tv-call-where">{wordName(shown.clue)}</p>
      <p className="tv-call-clue">
        <ClueText clue={shown.clue} />
      </p>
      {squares !== null && (
        <span className="tv-open-squares tv-call-squares" aria-hidden>
          {clueSquares(shown.clue, squares.fills, squares.marks, new Map()).map(
            (s) => {
              const by = called.get(s.cell);
              return (
                <span
                  key={s.cell}
                  className="tv-sq"
                  data-called={by !== undefined || undefined}
                  data-pencil={s.pencil || undefined}
                  data-wrong={s.wrong || undefined}
                  style={
                    {
                      ...(by === undefined ? {} : { "--at": colorOf(by) }),
                      // A rebus takes the solve board's ladder (design/solve/REBUS.md R24).
                      ...(s.letter === null ? {} : rebusStyle(s.letter)),
                    } as CSSProperties
                  }
                >
                  {s.letter !== null && (
                    <span>
                      <RebusText value={s.letter} />
                    </span>
                  )}
                </span>
              );
            },
          )}
        </span>
      )}
    </div>
  );
}
