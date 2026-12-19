// PROTOTYPE (tv-layouts): throwaway, deleted when the owner picks. What every layout reads from
// the room (the same derivations PartyTv makes for the solve phase) and the pieces they share:
// the mark and title, the clock, the live board, the strip and the join QR.
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import type { CSSProperties, ReactNode } from "react";
import { renderSVG } from "uqr";
import { Copy } from "@crossy/copy/web";
import type { Clue } from "../../domain/types";
import { buildShareUrl } from "../../domain/invite";
import { formatDuration, useRoomClockSeconds } from "../../ui/gameTime";
import { identityColor } from "../../ui/identityRoster";
import { Logo } from "../../ui/primitives";
import { ClueText } from "../../ui/ClueText";
import { boardBox, spacedCode } from "../../party/tv/layout";
import { LiveBoard } from "../../party/tv/LiveBoard";
import { partyProgress } from "../../party/tv/partyProgress";
import { herePeople, strip } from "../../party/tv/strip";
import type { StripMember } from "../../party/tv/strip";
import { EMPTY_MEMORY, newestWords, noteFill } from "../../party/tv/words";
import type { NewestWord } from "../../party/tv/words";
import { ROOM_CODE, ROOM_NAME } from "./room";
import type { ProtoRoom } from "./room";

export interface LitPerson {
  readonly userId: string;
  /** First word, as the strip sets a name. */
  readonly name: string;
  /** Their colour on the night ground. */
  readonly color: string;
}

/** A clue someone is on now: its people, newest first, and when the newest of them last moved. */
export interface LitClue {
  readonly key: string;
  readonly clue: Clue;
  readonly label: string;
  readonly short: string;
  readonly people: readonly LitPerson[];
  readonly at: number;
  /** Everyone on it is resting (the activity rule): it stays, quietly. */
  readonly resting: boolean;
}

/**
 * Who glows. `today` is the shipping rule: anyone words.ts finds a word for (a live cursor, or any
 * letter this TV saw them write, with no expiry) glows and is outlined at full. `activity` lights a
 * person only while they typed or moved in the last `windowMs`; after that their outline fades to a
 * faint resting line and their face goes unlit.
 */
export interface GlowRule {
  readonly rule: "today" | "activity";
  readonly windowMs: number;
}

export const GlowContext = createContext<GlowRule>({
  rule: "today",
  windowMs: 60_000,
});

/** Round 2: what hands the screen to the open clues. `forced` is the harness's stall now;
 * `remote` is the toggle a member would flip from the phone's TV menu. */
export const OpenCluesContext = createContext<{
  forced: boolean;
  remote: boolean;
}>({ forced: false, remote: false });

export interface LayoutProps {
  readonly room: ProtoRoom;
  readonly clues: boolean;
  readonly qr: boolean;
}

export function firstWord(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

export function clueKey(c: Clue): string {
  return `${c.number}${c.direction === "across" ? "A" : "D"}`;
}

export function clueLabel(c: Clue): string {
  return `${c.number} ${c.direction === "across" ? "Across" : "Down"}`;
}

export function useRoom(room: ProtoRoom) {
  const { store, puzzle } = room;
  const glow = useContext(GlowContext);
  const now = useNow(glow.rule === "activity" ? 1000 : null);
  const version = useSyncExternalStore(
    store.subscribe,
    store.getVersion,
    store.getVersion,
  );
  const [memory, setMemory] = useState(EMPTY_MEMORY);
  const [mountedAt] = useState(() => Date.now());
  useEffect(
    () =>
      store.subscribeLiveFill((f) => {
        const by = store.writerOf(f.cell);
        setMemory((m) =>
          noteFill(m, { cell: f.cell, by, filled: f.filled }, Date.now()),
        );
      }),
    [store],
  );

  const fills = useMemo(() => {
    void version;
    const out = new Map<number, string>();
    for (let cell = 0; cell < puzzle.cols * puzzle.rows; cell += 1) {
      const v = store.renderValue(cell);
      if (v !== null) out.set(cell, v);
    }
    return out;
  }, [store, version, puzzle]);

  const people = store.participants;
  const colorOf = useMemo(() => {
    const byId = new Map(people.map((p) => [p.userId, p.color]));
    return (userId: string | null): string => {
      const wire = userId === null ? undefined : byId.get(userId);
      return wire === undefined
        ? "var(--tv-subtle)"
        : identityColor(wire, true);
    };
  }, [people]);
  const onNight = useMemo(
    () => (wire: string) => identityColor(wire, true),
    [],
  );
  const here = useMemo(
    () => herePeople(people, store.selfUserId).map((p) => p.userId),
    [people, store.selfUserId],
  );
  const words: readonly NewestWord[] = useMemo(() => {
    void version;
    return newestWords(puzzle, here, store.cursors, memory);
  }, [puzzle, here, store, version, memory]);

  const recency = room.recency();
  const resting = (userId: string): boolean =>
    glow.rule === "activity" &&
    now - (recency.get(userId) ?? 0) >= glow.windowMs;
  const active = new Set(
    words.map((w) => w.userId).filter((id) => !resting(id)),
  );
  const stripRow = strip({
    phase: "solving",
    participants: people,
    selfUserId: store.selfUserId,
    active,
    writers: new Set(),
    vote: null,
  });
  // Under the activity rule a resting face is unlit, not dimmed: `rest`, as the finished room's.
  const row =
    glow.rule === "activity"
      ? {
          ...stripRow,
          members: stripRow.members.map((m) =>
            m.glow === "idle" ? { ...m, glow: "rest" as const } : m,
          ),
        }
      : stripRow;

  const progress = useMemo(
    () =>
      partyProgress(
        puzzle.acrossClues,
        puzzle.downClues,
        new Set(fills.keys()),
      ),
    [puzzle, fills],
  );
  const elapsed = useRoomClockSeconds({
    firstFillAt: store.firstFillAt,
    completedAt: store.completedAt,
    abandonedAt: store.abandonedAt,
    stats: store.stats,
  });

  // The clues people are on, grouped by word (two people on one word share it), newest first.
  const lit = useMemo(() => {
    void version;
    const byKey = new Map<
      string,
      { clue: Clue; people: LitPerson[]; at: number }
    >();
    const all = [...puzzle.acrossClues, ...puzzle.downClues];
    for (const w of words) {
      const clue = all.find(
        (c) => c.cells.length === w.cells.length && c.cells[0] === w.cells[0],
      );
      if (clue === undefined) continue;
      const p = people.find((x) => x.userId === w.userId);
      if (p === undefined) continue;
      const at = recency.get(w.userId) ?? 0;
      const key = clueKey(clue);
      const entry = byKey.get(key) ?? { clue, people: [], at: 0 };
      entry.people.push({
        userId: p.userId,
        name: firstWord(p.displayName),
        color: onNight(p.color),
      });
      entry.at = Math.max(entry.at, at);
      byKey.set(key, entry);
    }
    return [...byKey.entries()]
      .map(([key, e]): LitClue => ({
        key,
        clue: e.clue,
        label: clueLabel(e.clue),
        short: key,
        people: [...e.people].sort(
          (a, b) => (recency.get(b.userId) ?? 0) - (recency.get(a.userId) ?? 0),
        ),
        at: e.at,
        resting: e.people.every((p) => resting(p.userId)),
      }))
      .sort((a, b) => b.at - a.at);
  }, [words, puzzle, people, recency, onNight, version, glow, now]);

  return {
    store,
    puzzle,
    fills,
    words,
    row,
    progress,
    elapsed,
    colorOf,
    onNight,
    lit,
    active,
    glow,
    /** When the room's last letter landed, or this screen began watching. */
    lastLetterAt: memory.lastAt ?? mountedAt,
    title: ROOM_NAME,
  };
}

/** The wall clock every `ms`, or still when null. */
export function useNow(ms: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (ms === null) return;
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

export type Room = ReturnType<typeof useRoom>;

/** One TV unit in px, for the flat mark. */
export function useTvUnit(): number {
  const read = (): number =>
    Math.min(window.innerWidth / 120, window.innerHeight / 67.5);
  const [unit, setUnit] = useState(read);
  useEffect(() => {
    const onResize = (): void => setUnit(read());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return unit;
}

/** The solve phase's head: the flat mark, asleep, and the room's name. */
export function Head({ title }: { title: string }) {
  const unit = useTvUnit();
  return (
    <div className="tv-head-row">
      <span className="tv-mark">
        <Logo size={unit * 3.4} withName={false} />
      </span>
      <h1 className="tv-title" data-size="small">
        {title}
      </h1>
    </div>
  );
}

export function Clock({ r, size }: { r: Room; size?: "small" }) {
  return (
    <div className="tvp-clock" data-size={size}>
      <div className="tv-clock">{formatDuration(r.elapsed)}</div>
      <div className="tv-line">
        {Copy.party.progress({
          solved: r.progress.solved,
          total: r.progress.total,
        })}
      </div>
    </div>
  );
}

export function Board({ r, box }: { r: Room; box: { w: number; h: number } }) {
  return (
    <div
      className="tv-board"
      style={{
        width: `calc(var(--u) * ${box.w})`,
        height: `calc(var(--u) * ${box.h})`,
      }}
    >
      <LiveBoard
        store={r.store}
        puzzle={r.puzzle}
        fills={r.fills}
        words={NO_WORDS}
        colorOf={r.colorOf}
      />
      <Words r={r} />
    </div>
  );
}

const NO_WORDS: readonly NewestWord[] = [];
/** LiveBoard's square, in the grid's SVG units. */
const CELL = 36;
const INSET_STEP = 3.4;

/** LiveBoard's word outlines, drawn here so a resting word can fade rather than vanish: the same
 * geometry, keyed by person so the outline eases between states. */
function Words({ r }: { r: Room }) {
  const { cols, rows } = r.puzzle;
  return (
    <svg
      className="tv-overlay"
      viewBox={`0 0 ${cols * CELL} ${rows * CELL}`}
      aria-hidden
    >
      {r.words.map((w) => {
        const first = w.cells[0] ?? w.cell;
        const last = w.cells[w.cells.length - 1] ?? w.cell;
        const x0 = (first % cols) * CELL;
        const y0 = Math.floor(first / cols) * CELL;
        const x1 = (last % cols) * CELL + CELL;
        const y1 = Math.floor(last / cols) * CELL + CELL;
        const inset = 1.6 + w.inset * INSET_STEP;
        return (
          <g
            key={w.userId}
            className="tvp-word"
            data-rest={!r.active.has(w.userId) || undefined}
            style={{ "--who": r.colorOf(w.userId) } as CSSProperties}
          >
            <rect
              className="tv-word-cell"
              x={(w.cell % cols) * CELL + 3}
              y={Math.floor(w.cell / cols) * CELL + 3}
              width={CELL - 6}
              height={CELL - 6}
              rx={2.5}
            />
            <rect
              className="tv-word"
              x={x0 + inset}
              y={y0 + inset}
              width={Math.max(0, x1 - x0 - inset * 2)}
              height={Math.max(0, y1 - y0 - inset * 2)}
              rx={4}
            />
          </g>
        );
      })}
    </svg>
  );
}

/** The board's box at a height, for a layout that gives the board less room or more. */
export function boxAt(r: Room, h: number): { w: number; h: number } {
  const b = boardBox(r.puzzle.cols, r.puzzle.rows);
  const k = h / b.h;
  return { w: b.w * k, h: b.h * k };
}

/** The strip of faces, PeopleStrip's markup, with room for one more seat at its end. */
export function Strip({
  r,
  seat,
  className,
  speaking,
}: {
  r: Room;
  seat?: ReactNode;
  className?: string;
  /** People the subtitle is about now: their face carries the speaker's bar. */
  speaking?: ReadonlySet<string>;
}) {
  return (
    <ul className={`tv-strip ${className ?? ""}`}>
      {r.row.members.map((m) => (
        <li
          key={m.userId}
          className="tv-person"
          data-glow={m.glow}
          data-speaking={speaking?.has(m.userId) || undefined}
          style={{ "--who": r.onNight(m.color) } as CSSProperties}
        >
          <Face member={m} />
          <span className="tv-name">{m.name}</span>
        </li>
      ))}
      {seat}
    </ul>
  );
}

export function Face({
  member,
  className,
}: {
  member: Pick<StripMember, "initial">;
  className?: string;
}) {
  return (
    <span className={className ?? "tv-face"} aria-hidden>
      {member.initial}
    </span>
  );
}

/** The join QR on the bone plate: the room's invite link, byte for byte the lobby's. */
export function JoinQr({ className }: { className?: string }) {
  const markup = useMemo(() => {
    const url = buildShareUrl({ code: ROOM_CODE });
    return url === null
      ? ""
      : renderSVG(url, {
          ecc: "M",
          border: 2,
          whiteColor: "transparent",
          blackColor: "currentColor",
        });
  }, []);
  return (
    <div
      role="img"
      aria-label={Copy.room.share.qr}
      className={`tvp-qr ${className ?? ""}`}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

export const JOIN_TITLE = Copy.party.qr.title;
export const JOIN_CODE = spacedCode(ROOM_CODE);

/** A clue's prose, italic runs and all. */
export function Prose({ clue, max }: { clue: Clue; max?: number }) {
  const text = clue.text ?? "";
  if (max === undefined || text.length <= max) return <ClueText clue={clue} />;
  const cut = text.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return (
    <>{`${(at > 0 ? cut.slice(0, at) : cut).replace(/[,;:]$/, "")}\u2026`}</>
  );
}

/** Faces for a clue's people, overlapped when two share it. */
export function Faces({ people }: { people: readonly LitPerson[] }) {
  return (
    <span className="tvp-faces">
      {people.map((p) => (
        <span
          key={p.userId}
          className="tvp-face"
          style={{ "--who": p.color } as CSSProperties}
          aria-hidden
        >
          {p.name.charAt(0)}
        </span>
      ))}
    </span>
  );
}

export function names(people: readonly LitPerson[]): string {
  return people.map((p) => p.name).join(" and ");
}

/** Holds a value for at least `ms` before it may change, so a line read from a sofa is never
 * snatched away mid-read. */
export function useHeld<T>(value: T, key: (v: T) => string, ms: number): T {
  const [held, setHeld] = useState<{ v: T; at: number }>(() => ({
    v: value,
    at: Date.now(),
  }));
  const [, tick] = useState(0);
  const changed = key(value) !== key(held.v);
  useEffect(() => {
    if (!changed) return;
    const wait = Math.max(0, ms - (Date.now() - held.at));
    const id = window.setTimeout(() => {
      setHeld({ v: value, at: Date.now() });
      tick((t) => t + 1);
    }, wait);
    return () => window.clearTimeout(id);
  }, [changed, value, held.at, ms]);
  // Same word, newer data (a second person arrives on it): take it at once.
  if (!changed && held.v !== value) return value;
  return held.v;
}
