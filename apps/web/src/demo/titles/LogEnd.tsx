// Prototype only (`?demo=titles`). The end of the log on a desktop and on a phone, with the titles
// closing it. The real endgame (endgame/Endgame.tsx, in its list form: the room's moments over the
// finished board, as a later joiner reads it) in the room's own frame, and the titles set after its
// last row, "Finished board", in the column's own rhythm: a portal into the list's page, and one
// over the board for the squares a chosen title lights. The member's Paper ends on the same row,
// so its credits would close it the same way.
//
//   curtain   the credits as a still block: who, the title, the fact; the room title closes it
//   cards     the room title captions "Finished board"; each title is a row hung at its moment, and
//             choosing it lifts its squares on the board
//   bow       each person's row with their face; choosing it lights all their squares; the last
//             row is everyone together under the room title
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import { Copy } from "@crossy/copy/web";
import { Endgame } from "../../endgame/Endgame";
import type { EndgameData } from "../../endgame/wire";
import { DEFAULT_RESOLVED_REACTION_SET } from "../../reactions/reactionSet";
import type { UseReactions } from "../../reactions/useReactions";
import { formatDuration } from "../../ui/gameTime";
import { GameToolbar } from "../../ui/GameToolbar";
import { identityColor } from "../../ui/identityRoster";
import { useTheme } from "../../ui/useTheme";
import { finaleCards } from "./credits";
import type { Direction, FinaleCard } from "./credits";
import { CELL, contour } from "./FinaleBoard";
import type { TitlesRoom } from "./rooms";
import { PROTO, sayCard } from "./said";
import type { Said } from "./said";
import "./titles.css";

const INERT: UseReactions = {
  entries: [],
  hudOpen: false,
  hudCell: null,
  send: () => {},
  sendFromHud: () => {},
  closeHud: () => {},
  handleKeyDown: () => false,
  handleKeyUp: () => {},
};

/** The cards the log closes with, per direction: the TV's own, less the TV's closing beat (the
 * log names everyone in its toolbar already). */
export function logCards(
  room: TitlesRoom,
  direction: Direction,
): { cards: FinaleCard[]; said: Said[] } {
  const members = room.members.map((m) => m.userId);
  const nameOf = (id: string): string =>
    room.members.find((m) => m.userId === id)?.name ?? id;
  const cards = finaleCards(
    direction,
    room.titles,
    members,
    room.arrivals,
  ).filter((c) => c.kind !== "company");
  return { cards, said: cards.map((c) => sayCard(c, nameOf)) };
}

/** A member's phone while the TV plays the finale: the page quiet (ENDGAME-SURFACE 2.8 rule 17),
 * the TV's card glanced at in the strip under the board. */
export interface PartyGlance {
  readonly selfId: string;
  /** The finale's card the TV is on, in the TV's own order. */
  readonly card: number;
  readonly glance: ReactNode;
  readonly head: ReactNode;
  /** The squares the phone lights for the TV's card, and how. */
  readonly lit: {
    cells: readonly number[];
    userId: string | null;
    outline: boolean;
  } | null;
}

export function LogEnd({
  room,
  direction,
  chosen: initial,
  party = null,
}: {
  room: TitlesRoom;
  direction: Direction;
  chosen: number;
  party?: PartyGlance | null;
}) {
  const data = useMemo<EndgameData>(
    () => ({ kind: "list", picks: room.picks }),
    [room],
  );
  const frame = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState<HTMLElement | null>(null);
  const [wrap, setWrap] = useState<HTMLElement | null>(null);
  const [chosen, setChosen] = useState(initial);
  const { cards, said } = useMemo(
    () => logCards(room, direction),
    [room, direction],
  );

  // The list's page and the board are the real endgame's; find them once they are drawn.
  useEffect(() => {
    let frameId = 0;
    const find = (): void => {
      const root = frame.current;
      const p = root?.querySelector<HTMLElement>(".ec-list") ?? null;
      const w = root?.querySelector<HTMLElement>(".board-wrap") ?? null;
      if (p !== null && w !== null) {
        setPage(p);
        setWrap(w);
      } else frameId = requestAnimationFrame(find);
    };
    find();
    return () => cancelAnimationFrame(frameId);
  }, []);

  // Open at the end of the log: "Finished board" at the top of the page, the titles under it.
  useEffect(() => {
    if (page === null || party !== null) return;
    const end = page.querySelector<HTMLElement>('[data-kind="end"]');
    if (end !== null) page.scrollTop = end.offsetTop - 8;
  }, [page, party]);

  const card = cards[chosen];
  const lit =
    card === undefined
      ? null
      : direction === "bow" && card.kind !== "shared"
        ? [...room.writers]
            .filter(([, u]) => card.userIds.includes(u))
            .map(([c]) => c)
        : card.cells;

  return (
    <div
      className="h-dvh md:p-4 flex flex-col overflow-hidden bg-background"
      data-tvp-quiet={party !== null || undefined}
    >
      <div
        ref={frame}
        className="relative flex-1 min-h-0 flex flex-col bg-panel overflow-hidden md:border md:border-border md:rounded-3 md:shadow-sm"
      >
        <GameToolbar
          title={room.name}
          timer={formatDuration(room.finishSeconds)}
          done
          members={room.members}
          selfId={room.members[0]?.userId ?? null}
          shareUrl={null}
          onBack={() => {}}
        />
        {party?.head}
        <Endgame
          data={data}
          puzzle={room.puzzle}
          members={room.members}
          letters={room.letters}
          reactions={INERT}
          reactionSet={DEFAULT_RESOLVED_REACTION_SET}
          clue={room.puzzle.acrossClues[0]}
          cursor={null}
          onClock={() => {}}
        />
      </div>
      {page !== null && party !== null && createPortal(party.glance, page)}
      {wrap !== null &&
        party?.lit != null &&
        createPortal(
          <LogLight
            room={room}
            cells={party.lit.cells}
            userId={party.lit.userId}
            outline={party.lit.outline}
          />,
          wrap,
        )}
      {page !== null &&
        party === null &&
        createPortal(
          <LogCredits
            room={room}
            direction={direction}
            cards={cards}
            said={said}
            chosen={chosen}
            onChoose={(i) => setChosen((c) => (c === i ? -1 : i))}
          />,
          page,
        )}
      {wrap !== null &&
        party === null &&
        lit !== null &&
        card !== undefined &&
        createPortal(
          <LogLight
            room={room}
            cells={lit}
            userId={card.userIds[0] ?? null}
            outline={direction === "cards"}
          />,
          wrap,
        )}
    </div>
  );
}

function useColor(): (wire: string | undefined) => string {
  const dark = useTheme().theme === "dark";
  return (wire) =>
    wire === undefined ? "currentColor" : identityColor(wire, dark);
}

/** The squares a chosen title lights on the finished board: the rest stepped back, and for Place
 * cards one contour round them in the person's colour. */
function LogLight({
  room,
  cells,
  userId,
  outline,
}: {
  room: TitlesRoom;
  cells: readonly number[];
  userId: string | null;
  outline: boolean;
}) {
  const color = useColor();
  const { cols, rows, blocks } = room.puzzle;
  const lit = new Set(cells);
  const who = color(room.members.find((m) => m.userId === userId)?.color);
  const veil = [];
  for (let cell = 0; cell < cols * rows; cell++) {
    if (blocks.has(cell) || lit.has(cell)) continue;
    veil.push(
      <rect
        key={cell}
        x={(cell % cols) * CELL}
        y={Math.floor(cell / cols) * CELL}
        width={CELL}
        height={CELL}
      />,
    );
  }
  return (
    <svg
      className="tvp-loglight"
      viewBox={`0 0 ${cols * CELL} ${rows * CELL}`}
      style={{ "--who": who } as CSSProperties}
      aria-hidden
    >
      <g className="tvp-loglight-veil">{veil}</g>
      {!outline &&
        cells.map((cell) => (
          <rect
            key={cell}
            className="tvp-loglight-wash"
            x={(cell % cols) * CELL}
            y={Math.floor(cell / cols) * CELL}
            width={CELL}
            height={CELL}
          />
        ))}
      {outline && (
        <path className="tvp-loglight-line" d={contour(cells, cols)} />
      )}
    </svg>
  );
}

function LogCredits({
  room,
  direction,
  cards,
  said,
  chosen,
  onChoose,
}: {
  room: TitlesRoom;
  direction: Direction;
  cards: readonly FinaleCard[];
  said: readonly Said[];
  chosen: number;
  onChoose: (i: number) => void;
}) {
  const color = useColor();
  const wireOf = (u: string): string | undefined =>
    room.members.find((m) => m.userId === u)?.color;
  const names = (userIds: readonly string[]) => (
    <span className="tvp-log-names">
      {userIds.map((u, k) => (
        <span key={u}>
          {k > 0 && <span className="tvp-log-sep">, </span>}
          <span className="eg-name-lead">
            <span className="eg-dot" style={{ background: color(wireOf(u)) }} />
            <span className="eg-name">
              {room.members.find((m) => m.userId === u)?.name ?? u}
            </span>
          </span>
        </span>
      ))}
    </span>
  );
  const roomIndex = cards.findIndex((c) => c.kind === "room");

  return (
    <div className="tvp-log" data-dir={direction}>
      {direction === "cards" && roomIndex !== -1 && (
        <div className="ec-row tvp-log-caption">
          <span className="ec-body">
            <span className="tvp-log-room">{said[roomIndex]!.name}</span>
            <span className="tvp-log-detail">{said[roomIndex]!.detail}</span>
          </span>
        </div>
      )}
      {direction === "curtain" && (
        <div className="ec-row tvp-log-head">
          <span className="ec-body eg-caps">{PROTO.credits}</span>
        </div>
      )}
      {cards.map((c, i) => {
        if (direction === "cards" && c.kind === "room") return null;
        const s = said[i]!;
        const pickable =
          direction !== "curtain" && c.kind !== "room" && c.kind !== "bows";
        const body = (
          <>
            {direction === "bow" && (
              <span className="tvp-log-faces" aria-hidden>
                {c.userIds.map((u) => (
                  <span
                    key={u}
                    className="tvp-log-face"
                    style={{ background: color(wireOf(u)) }}
                  >
                    {room.members.find((m) => m.userId === u)?.initial}
                  </span>
                ))}
              </span>
            )}
            <span className="ec-body tvp-log-body">
              {s.lead !== null && (
                <span className="eg-caps tvp-log-lead">{s.lead}</span>
              )}
              {c.kind !== "room" &&
                !(direction === "bow" && c.kind === "together") &&
                names(c.userIds)}
              {s.name !== null && (
                <span
                  className={
                    c.kind === "room" ? "tvp-log-room" : "tvp-log-name"
                  }
                >
                  {s.name}
                </span>
              )}
              {c.kind === "together" && s.name === null && (
                <span className="tvp-log-name">
                  {Copy.completion.solved({
                    company: room.members.length > 1 ? "together" : "solo",
                  })}
                </span>
              )}
              {s.detail !== null && (
                <span className="tvp-log-detail">{s.detail}</span>
              )}
            </span>
          </>
        );
        return pickable ? (
          <button
            key={i}
            type="button"
            className="ec-row tvp-log-row"
            data-kind={c.kind}
            aria-current={chosen === i ? "true" : undefined}
            onClick={() => onChoose(i)}
          >
            {body}
          </button>
        ) : (
          <div key={i} className="ec-row tvp-log-row" data-kind={c.kind}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
