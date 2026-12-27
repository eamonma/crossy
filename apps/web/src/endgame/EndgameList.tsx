// The picks as a plain list, for a person without the keystrokes (ENDGAME-SURFACE.md section 3):
// each pick a time and its sentence, in order, ending with the finished board, in the column's
// one frame (the margin rule, the times hung before it, the row rhythm). Choosing a pick lights
// its squares; the board does not change, since who placed what travels only with the keystrokes
// (INV-6). Nothing here advances by itself and nothing travels. It goes on past Finished board as the log
// does, with what everyone was like and the next puzzle (Tail.tsx), and opens there.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { ReactNode, RefObject } from "react";
import { Copy } from "@crossy/copy/web";
import type { Puzzle } from "../domain/types";
import type { ColumnGeometry } from "./columnGeometry";
import { useLight, usePersonalities } from "./personalities/usePersonalities";
import { useRoomBits } from "./roomBits";
import { clockDigits, renderPicks } from "./sentences";
import type { RenderedPick } from "./sentences";
import { Tail, useTailList } from "./Tail";
import { StageBoard } from "./StageBoard";
import type { StageBoardApi } from "./StageBoard";
import { Said } from "./textParts";
import type { WirePick } from "./wire";

const noColor = (): string => "transparent";

/** The picks as this build can say them, in the order sent. */
export function useListed(picks: readonly WirePick[]): RenderedPick[] {
  const { people } = useRoomBits();
  return useMemo(() => renderPicks(picks, people.nameOf), [picks, people]);
}

/** What a step says aloud, politely: the pick's sentence, or the finished board. */
const spoken = (pick: RenderedPick | undefined): string =>
  pick === undefined ? Copy.endgame.log.finished : pick.text;

/** The finished board, the chosen pick's squares lit; the dots at rest on the finished board. */
export function ListBoard({
  puzzle,
  letters,
  picks,
  chosen,
}: {
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  picks: readonly WirePick[];
  /** The chosen pick's index, or -1 for the finished board. */
  chosen: number;
}) {
  const listed = useListed(picks);
  const board = useRef<StageBoardApi>(null);
  const dots = useMemo(
    () => new Set(listed.flatMap((p) => p.pick.cells)),
    [listed],
  );
  useEffect(() => {
    const b = board.current;
    if (!b) return;
    const pick = listed[chosen];
    b.spotlight(pick && pick.pick.cells.length > 0 ? pick.pick.cells : null);
    b.setRest(pick === undefined);
  }, [listed, chosen]);
  const person = useLight().light;
  const light = chosen === -1 ? person : null;
  useLayoutEffect(() => {
    board.current?.light(light?.cells ?? null, light?.color);
  }, [light, puzzle, letters]);
  return (
    <div className="board-wrap relative">
      <StageBoard
        ref={board}
        puzzle={puzzle}
        log={null}
        letters={letters}
        colorOf={noColor}
        dots={dots}
        interactive={false}
        label={Copy.solve.grid.name({ cols: puzzle.cols, rows: puzzle.rows })}
      />
    </div>
  );
}

export function ListPage({
  g,
  head,
  picks,
  chosen,
  onChoose,
  next,
}: {
  g: ColumnGeometry;
  /** The titles' row's height at a phone column's top, or 0. */
  head: RefObject<number>;
  /** What comes after this puzzle. */
  next: ReactNode;
  picks: readonly WirePick[];
  chosen: number;
  onChoose: (index: number) => void;
}) {
  const listed = useListed(picks);
  const live = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const end = listed[listed.length - 1]?.pick.atSeconds ?? 0;
  const items = [...listed.map((_, i) => i), -1];
  // A moment on the board takes a person's light off it, and somebody's chair takes the moment off.
  const people = usePersonalities();
  const page = useRef<HTMLDivElement>(null);
  const tail = useRef<HTMLDivElement>(null);
  useTailList({ g, head, page, tail });
  const { chair, release } = useLight();
  useEffect(() => {
    if (chosen !== -1) release();
  }, [chosen, release]);
  const choose = useRef(onChoose);
  choose.current = onChoose;
  useEffect(() => {
    if (chair !== null) choose.current(-1);
  }, [chair]);

  // The arrows step through the list, a ring through the finished board, and say where they
  // landed; a pointer or a screen reader chooses a row directly.
  const at = useRef(chosen);
  at.current = chosen;
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const dir =
        e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "j"
          ? 1
          : e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "k"
            ? -1
            : 0;
      if (dir === 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      const i = items.indexOf(at.current);
      const next = items[(i + dir + items.length) % items.length] ?? -1;
      onChoose(next);
      if (live.current) live.current.textContent = spoken(listed[next]);
      list.current
        ?.querySelector<HTMLElement>(`[data-item="${next}"]`)
        ?.scrollIntoView({ block: "nearest" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <>
      <span className="ec-margin" data-full="" aria-hidden />
      {people === null && (
        <header className="ec-header">
          <span className="ec-label eg-caps">{Copy.endgame.moments.name}</span>
        </header>
      )}
      <div
        ref={page}
        className="ec-page ec-list"
        data-whole={people === null ? undefined : ""}
        data-rests={chosen === -1 ? "" : undefined}
      >
        <div className="sr-only" aria-live="polite" ref={live} />
        <ol
          ref={list}
          className="ec-rows"
          aria-label={Copy.endgame.moments.name}
        >
          {items.map((i) => {
            const pick = listed[i];
            const seconds = pick?.pick.atSeconds ?? end;
            return (
              <li key={i}>
                <button
                  type="button"
                  className="ec-row ec-moment"
                  data-item={i}
                  data-kind={pick === undefined ? "end" : "pick"}
                  aria-current={i === chosen ? "true" : undefined}
                  onClick={() => onChoose(i)}
                >
                  <span className="ec-time eg-digits">
                    {clockDigits(seconds)}
                  </span>
                  <span className="ec-body">
                    {pick === undefined ? (
                      <span className="eg-caps">
                        {Copy.endgame.log.finished}
                      </span>
                    ) : (
                      <Said pick={pick} />
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <Tail ref={tail} next={next} onPress={() => onChoose(-1)} />
      </div>
    </>
  );
}
