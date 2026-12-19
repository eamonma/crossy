// Prototype, throwaway. Direction: Cast list. Axis: on the people. The room's roster comes out of
// the bar as a row of chips under it, and each person wears what they earned: their face, their
// name, and their title under it in the display face. The room's own moment is worn by the room,
// a chip of everyone's colours. A chip opens what it was for: the line, a ring round its squares on
// the board, and the moment to play. Nobody who earned nothing is left out of the row, and nobody
// is given a title to fill it.
import { PlayIcon } from "@radix-ui/react-icons";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRestingTitles } from "../../endgame/titles/TitlesSection";
import { Face } from "../../ui/roomFaces";
import { lastTile, useNode, useProto } from "./shared";

const ROOM = "__room";

export function Cast() {
  const resting = useRestingTitles();
  const { titles, members, dark, colorOf, play, puzzle } = useProto();
  const [open, setOpen] = useState<string | null>(null);
  const board = useNode(".er-board");
  const worn = useMemo(() => {
    const out = new Map<string, number[]>();
    titles.forEach((t, i) => {
      const ids = t.userIds.length > 0 ? t.userIds : [ROOM];
      for (const id of ids) out.set(id, [...(out.get(id) ?? []), i]);
    });
    return out;
  }, [titles]);
  if (!resting) return null;
  const roomTitles = worn.get(ROOM) ?? [];
  const chosen = open === null ? [] : (worn.get(open) ?? []);
  const toggle = (id: string) => setOpen((o) => (o === id ? null : id));

  return (
    <div className="ta-cast">
      <ul className="ta-cast-row" aria-label="The room's cast">
        {roomTitles.length > 0 && (
          <li>
            <button
              type="button"
              className="ta-chip"
              aria-expanded={open === ROOM}
              onClick={() => toggle(ROOM)}
            >
              <span className="ta-chip-room" aria-hidden>
                {members.slice(0, 4).map((m) => (
                  <i key={m.userId} style={{ background: colorOf(m.userId) }} />
                ))}
              </span>
              <span className="ta-chip-text">
                <span className="ta-chip-name">The room</span>
                <span className="ta-chip-title">
                  {roomTitles.map((i) => titles[i]!.name).join(", ")}
                </span>
              </span>
            </button>
          </li>
        )}
        {members.map((m) => {
          const mine = worn.get(m.userId) ?? [];
          const first = mine[0];
          return (
            <li key={m.userId}>
              <button
                type="button"
                className="ta-chip"
                data-bare={mine.length === 0 ? "" : undefined}
                aria-expanded={mine.length > 0 ? open === m.userId : undefined}
                disabled={mine.length === 0}
                onClick={() => toggle(m.userId)}
              >
                <Face member={{ ...m, connected: true }} isDark={dark} />
                <span className="ta-chip-text">
                  <span className="ta-chip-name">{m.name}</span>
                  {first !== undefined && (
                    <span className="ta-chip-title">
                      {titles[first]!.name}
                      {mine.length > 1 && (
                        <span className="ta-chip-more">
                          {" "}
                          +{mine.length - 1}
                        </span>
                      )}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {chosen.length > 0 && (
        <div className="ta-cast-open" aria-live="polite">
          {chosen.map((i) => {
            const t = titles[i]!;
            return (
              <div key={i} className="ta-cast-line">
                <span className="ta-cast-linename">{t.name}</span>
                <span className="ta-cast-linetext">{t.line}</span>
                <button
                  type="button"
                  className="ta-cast-play"
                  onClick={() => play(i)}
                  aria-label={`Play ${t.name}`}
                >
                  <PlayIcon width={14} height={14} aria-hidden />
                </button>
              </div>
            );
          })}
        </div>
      )}
      {board &&
        chosen.length > 0 &&
        createPortal(
          <Rings
            cells={chosen.flatMap((i) => titles[i]!.cells)}
            spots={chosen
              .map((i) => lastTile(titles[i]!))
              .filter((c): c is number => c !== null)}
            cols={puzzle.cols}
            rows={puzzle.rows}
            color={
              open === ROOM || open === null
                ? "var(--color-text)"
                : colorOf(open)
            }
          />,
          board,
        )}
    </div>
  );
}

/** The chosen person's squares ringed on the board; everything else steps back. */
function Rings({
  cells,
  spots,
  cols,
  rows,
  color,
}: {
  cells: readonly number[];
  spots: readonly number[];
  cols: number;
  rows: number;
  color: string;
}) {
  const set = new Set(cells);
  return (
    <svg
      className="ta-rings"
      viewBox={`0 0 ${cols} ${rows}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      <defs>
        <mask id="ta-rings-mask">
          <rect width={cols} height={rows} className="ta-mask-keep" />
          {[...set].map((c) => (
            <rect
              key={c}
              x={c % cols}
              y={Math.floor(c / cols)}
              width={1}
              height={1}
              className="ta-mask-cut"
            />
          ))}
        </mask>
      </defs>
      <rect
        width={cols}
        height={rows}
        className="ta-rings-veil"
        mask="url(#ta-rings-mask)"
      />
      {[...set].map((c) => (
        <rect
          key={c}
          x={(c % cols) + 0.06}
          y={Math.floor(c / cols) + 0.06}
          width={0.88}
          height={0.88}
          rx={0.14}
          fill="none"
          stroke={color}
          strokeWidth={0.08}
          strokeDasharray={spots.includes(c) ? "0.16 0.1" : undefined}
        />
      ))}
    </svg>
  );
}
