// The solve screen (owner ruling 2026-12-19): Roll call every day, open clues in a stall.
//
// Roll call: the roll on the left (roll.ts), each person present in a row with the clue they are on,
// and the board large on the right. Open clues (owner ruling 2026-12-20): a clue view without the
// board, every clue with an empty square across the whole frame (openClues.ts, OpenClueList.tsx),
// each with its own row of squares holding the room's fill (clueView.ts), each lit clue with who is
// on it, and the clock with the count of open clues over the top right. A stall or the room's
// option (PROTOCOL.md §9b) hands the screen to the open clues; sustained typing after a stall hands
// it back (phase.ts). The change is calm and slow both ways: the roll steps out and the board fades
// where it stands, then the clues come up; back, the reverse. Under Reduce Motion it is a cut. The
// room's reactions stand on the board in Roll call; in the clue view, on their squares in the clues
// on screen, else in a rail by the clock (ClueViewStickers.tsx), never over a clue.
//
// The join code, when the room has it on, is the roll's last seat: one more place at the table.
// In open clues it stands in a rail of its own on the right, clear of every clue.
import { useCallback, useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { renderSVG } from "uqr";
import { Copy } from "@crossy/copy/web";
import type { Clue, Puzzle } from "../../domain/types";
import { buildShareUrl } from "../../domain/invite";
import { ClueText } from "../../ui/ClueText";
import { FacePhoto } from "../../ui/FacePhoto";
import { richParts } from "../../ui/richText";
import type { GameStore } from "../../store/gameStore";
import { LiveBoard } from "./LiveBoard";
import {
  OPEN,
  openCluesBox,
  rollBoard,
  spacedCode,
  ROLL_FRAME,
} from "./layout";
import type { Box } from "./layout";
import { StickerRail, useClueStickers } from "./ClueViewStickers";
import { OpenClueList, OpenPages } from "./OpenClueList";
import { clueKey, rollFit } from "./roll";
import type { LitClue, RollRow } from "./roll";
import type { TvReactions } from "./TvStickers";
import type { NewestWord } from "./words";
import type { FlareShown } from "../../flare/model";
import { TvCall, tvBoardFlare } from "./TvCall";

export interface SolveFrameProps {
  readonly mode: "roll" | "open";
  readonly reduced: boolean;
  readonly store: GameStore;
  /** With the standing check marks in `wrong`. */
  readonly puzzle: Puzzle;
  readonly fills: ReadonlyMap<number, string>;
  /** Squares whose letter is pencil (D33): graphite on the board and in the clues' squares. */
  readonly pencil: ReadonlySet<number>;
  readonly words: readonly NewestWord[];
  /** People whose word rests: on the board but no letter or move in the last minute. */
  readonly resting: ReadonlySet<string>;
  readonly colorOf: (userId: string) => string;
  readonly onNight: (wireColor: string) => string;
  readonly rows: readonly RollRow[];
  /** People past the strip's cap, counted. */
  readonly extra: number;
  readonly lit: readonly LitClue[];
  readonly open: readonly Clue[];
  /** The mark and the room's name. */
  readonly head: ReactNode;
  readonly clock: string;
  readonly progress: string;
  /** The TV's connection line, when it has one. */
  readonly note: string | null;
  /** The vote's proposal, while one is open, or that the board is full and wrong. */
  readonly say: string | null;
  /** The room's invite code while the join code is on, else null. */
  readonly joinCode: string | null;
  /** The board's sticker layer, for Roll call. */
  readonly stickers: ReactNode;
  /** A call to the room showing (design/solve/FLARE.md F19), or null. */
  readonly call?: {
    readonly shown: FlareShown;
    readonly phase: "on" | "fading";
  } | null;
  /** The room's reactions, for the clue view's squares and rail. */
  readonly reactions: TvReactions;
}

export function SolveFrame(p: SolveFrameProps) {
  const roll = rollBoard(p.puzzle.cols, p.puzzle.rows);
  const open = p.mode === "open";
  const join = p.joinCode !== null;
  const clues = openCluesBox(join);
  const [pager, setPager] = useState({ pages: 1, shown: 0 });
  const onPages = useCallback(
    (pages: number, shown: number) =>
      setPager((was) =>
        was.pages === pages && was.shown === shown ? was : { pages, shown },
      ),
    [],
  );
  const marks = useMemo(
    () => ({ pencil: p.pencil, wrong: p.puzzle.wrong }),
    [p.pencil, p.puzzle.wrong],
  );
  // The clues on the page showing, by key in screen order; null until the list has measured.
  const [onScreen, setOnScreen] = useState<string | null>(null);
  const onShown = useCallback(
    (keys: readonly string[] | null) =>
      setOnScreen(keys === null ? null : keys.join(",")),
    [],
  );
  const shownClues = useMemo(() => {
    if (!open || onScreen === null) return null;
    const byKey = new Map(p.open.map((c) => [clueKey(c), c]));
    return onScreen
      .split(",")
      .flatMap((k) => (byKey.has(k) ? [byKey.get(k) as Clue] : []));
  }, [open, onScreen, p.open]);
  const clueStickers = useClueStickers(
    p.reactions.entries,
    shownClues,
    p.words,
    p.call != null,
  );
  return (
    <div
      className="tv-solve"
      data-mode={p.mode}
      data-reduced={p.reduced || undefined}
      data-call={p.call?.phase}
    >
      <div className="tv-roll-layer" aria-hidden={open || undefined}>
        <RollColumn {...p} />
      </div>

      <div
        className="tv-solve-board"
        style={place(roll)}
        aria-hidden={open || undefined}
      >
        <div
          className="tv-board"
          style={{
            width: "100%",
            height: "100%",
          }}
        >
          <LiveBoard
            store={p.store}
            puzzle={p.puzzle}
            fills={p.fills}
            pencil={p.pencil}
            words={p.words}
            resting={p.resting}
            colorOf={p.colorOf}
            flare={
              p.call != null && !open
                ? tvBoardFlare(p.call.shown, p.call.phase, p.colorOf)
                : null
            }
          />
          {!open && p.stickers}
        </div>
      </div>

      <section
        className="tv-open-layer"
        aria-label={Copy.party.openClues.name}
        aria-hidden={!open || undefined}
      >
        <div className="tv-open-head">{p.head}</div>
        <div className="tv-open-side">
          <StickerRail rail={clueStickers.rail} reduced={p.reduced} />
          <span className="tv-clock">{p.clock}</span>
          <span className="tv-open-count">
            <OpenPages pages={pager.pages} shown={pager.shown} />
            {Copy.party.openClues.count({ count: p.open.length })}
          </span>
        </div>
        <OpenClueList
          open={p.open}
          lit={p.lit}
          fills={p.fills}
          marks={marks}
          words={p.words}
          resting={p.resting}
          colorOf={p.colorOf}
          onNight={p.onNight}
          active={open}
          box={clues}
          onPages={onPages}
          onShown={onShown}
          stickers={clueStickers.onSquares}
          reduced={p.reduced}
        />
        {p.joinCode !== null && (
          <div
            className="tv-open-join"
            style={{
              left: `calc(var(--u) * ${clues.x + clues.w + OPEN.railGap})`,
              width: `calc(var(--u) * ${OPEN.rail})`,
              top: `calc(var(--u) * ${clues.y})`,
            }}
          >
            <JoinQr code={p.joinCode} />
            <JoinWords code={p.joinCode} />
          </div>
        )}
      </section>

      {/* F19: the caller takes the roll's place; over the open clues, which have no board to
          light, the call brings its word's own squares. */}
      {p.call != null && (
        <div
          className="tv-call-layer"
          style={open ? undefined : place(ROLL_FRAME)}
        >
          <TvCall
            key={p.call.shown.key}
            shown={p.call.shown}
            phase={p.call.phase}
            colorOf={p.colorOf}
            squares={open ? { fills: p.fills, marks } : null}
          />
        </div>
      )}
    </div>
  );
}

function place(b: Box): CSSProperties {
  return {
    left: `calc(var(--u) * ${b.x})`,
    top: `calc(var(--u) * ${b.y})`,
    width: `calc(var(--u) * ${b.w})`,
    height: `calc(var(--u) * ${b.h})`,
  };
}

/** The roll: the head, the clock, one row per person, the join code as its last seat. */
function RollColumn(p: SolveFrameProps) {
  const fit = rollFit(p.rows, p.joinCode !== null);
  const shown = p.rows.slice(0, fit.shown);
  const more = p.rows.length - shown.length + p.extra;
  return (
    <div className="tv-roll" style={place(ROLL_FRAME)}>
      <div className="tv-roll-head">
        {p.head}
        <div className="tv-roll-clock">
          <div className="tv-clock">{p.clock}</div>
          <div className="tv-line">{p.progress}</div>
          {p.note !== null && (
            <div className="tv-note" aria-live="polite">
              {p.note}
            </div>
          )}
        </div>
      </div>
      {p.say !== null && (
        <p className="tv-say" aria-live="polite">
          {p.say}
        </p>
      )}
      <ol
        className="tv-roll-list"
        style={{ "--lines": fit.lines } as CSSProperties}
      >
        {shown.map((row) => (
          <Row key={row.member.userId} row={row} onNight={p.onNight} />
        ))}
        {more > 0 && (
          <li className="tv-roll-more">
            {Copy.room.overflow({ count: more })}
          </li>
        )}
        {p.joinCode !== null && (
          <li className="tv-roll-row tv-roll-seat">
            <JoinQr code={p.joinCode} />
            <JoinWords code={p.joinCode} />
          </li>
        )}
      </ol>
      {p.rows.length === 0 && <p className="tv-empty">{Copy.party.empty}</p>}
    </div>
  );
}

function clueName(clue: Pick<Clue, "number" | "direction">): string {
  return Copy.solve.clueName({
    number: clue.number,
    direction: clue.direction,
  });
}

function Row({
  row,
  onNight,
}: {
  row: RollRow;
  onNight: (wire: string) => string;
}) {
  const { member: m, lit } = row;
  const style = { "--who": onNight(m.color) } as CSSProperties;
  const face = (
    <span className="tv-roll-face" data-glow={m.glow} aria-hidden>
      {m.initial}
      <FacePhoto avatarUrl={m.avatarUrl} />
    </span>
  );
  if (lit === null)
    return (
      <li className="tv-roll-row" data-slim style={style}>
        {face}
        <span className="tv-roll-meta">
          <span className="tv-roll-name">{m.name}</span>
        </span>
      </li>
    );
  if (!row.first) {
    const parts = richParts(
      (a: Record<"name", string>) =>
        Copy.party.roll.with({
          name: a.name,
          other: row.partner ?? "",
          label: clueName(lit.clue),
        }),
      ["name"],
    );
    return (
      <li
        className="tv-roll-row"
        data-slim
        data-rest={lit.resting || undefined}
        style={style}
      >
        {face}
        <span className="tv-roll-meta">
          {parts.map((part, i) =>
            "arg" in part ? (
              <span key={i} className="tv-roll-name">
                {m.name}
              </span>
            ) : (
              <span key={i} className="tv-roll-where">
                {part.text}
              </span>
            ),
          )}
        </span>
      </li>
    );
  }
  return (
    <li
      className="tv-roll-row"
      data-rest={lit.resting || undefined}
      style={style}
    >
      {face}
      <div className="tv-roll-body">
        <div className="tv-roll-meta">
          <span className="tv-roll-name">{m.name}</span>{" "}
          <span className="tv-roll-where">{clueName(lit.clue)}</span>
        </div>
        <p className="tv-roll-clue" key={lit.key}>
          <ClueText clue={lit.clue} />
        </p>
      </div>
    </li>
  );
}

/** The join QR on the bone plate: the room's invite link, byte for byte the lobby's. */
function JoinQr({ code }: { code: string }) {
  const markup = useMemo(() => {
    const url = buildShareUrl({ code });
    return url === null
      ? ""
      : renderSVG(url, {
          ecc: "M",
          border: 2,
          whiteColor: "transparent",
          blackColor: "currentColor",
        });
  }, [code]);
  return (
    <div
      role="img"
      aria-label={Copy.room.share.qr}
      className="tv-seat-qr"
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

function JoinWords({ code }: { code: string }) {
  return (
    <div>
      <div className="tv-seat-title">{Copy.party.qr.title}</div>
      <div className="tv-seat-code">{spacedCode(code)}</div>
    </div>
  );
}
