// Prototype, throwaway: titles after the fact, made more salient than the clue list. Loaded only by
// the endgame lab behind `?demo=endgame&proto=titles-after`; nothing in production imports it.
//
// Every direction stands on the production endgame, the room opened later with its reveal already
// seen on this device, so nothing replays by itself. Query parameters:
//
//   v=1..5                       the direction (the picker keeps it)
//   room=five|one|shared|longest the room: five titles, one, a title for two, the longest name
//   animals=1                    ring each title's last tile, where its porcelain animal will stand
//   chrome=0                     hide the picker and the panel, for stills
//
// Keys: 1 to 5 pick a direction. The arrows stay with the replay, which takes them first.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { Endgame } from "../../endgame/Endgame";
import { peopleOf } from "../../endgame/people";
import { sayTitles } from "../../endgame/titles/reader";
import type { EndgameData } from "../../endgame/wire";
import { DEFAULT_RESOLVED_REACTION_SET } from "../../reactions/reactionSet";
import type { UseReactions } from "../../reactions/useReactions";
import { formatDuration } from "../../ui/gameTime";
import { GameToolbar } from "../../ui/GameToolbar";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import { useTheme } from "../../ui/useTheme";
import { Cast } from "./Cast";
import { Marquee } from "./Marquee";
import { Outside } from "./Outside";
import { PlaceCards } from "./PlaceCards";
import { protoRoom, protoRooms } from "./rooms";
import { Moment, ProtoContext } from "./shared";
import type { ProtoBits } from "./shared";
import "./picker.css";
import "./titles-after.css";

const VARIANTS = [
  "Today",
  "Place cards",
  "Marquee",
  "Cast list",
  "Outside",
] as const;

const INERT_REACTIONS: UseReactions = {
  entries: [],
  hudOpen: false,
  hudCell: null,
  send: () => {},
  sendFromHud: () => {},
  closeHud: () => {},
  handleKeyDown: () => false,
  handleKeyUp: () => {},
};

function setParam(key: string, value: string | null) {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(key);
  else url.searchParams.set(key, value);
  window.history.replaceState(null, "", url);
}

export default function TitlesAfterLab({
  params,
}: {
  params: URLSearchParams;
}) {
  const chrome = params.get("chrome") !== "0";
  const [v, setV] = useState(() => {
    const n = Number.parseInt(params.get("v") ?? "1", 10);
    return n >= 1 && n <= VARIANTS.length ? n - 1 : 0;
  });
  const [roomKey, setRoomKey] = useState(
    () => protoRoom(params.get("room")).key,
  );
  const [animals, setAnimals] = useState(params.get("animals") === "1");
  const [opened, setOpened] = useState(false);
  const { theme, setPreference } = useTheme();
  const dark = theme === "dark";
  const reduced = useReducedMotion();

  const pick = useCallback((i: number) => {
    if (i < 0 || i >= VARIANTS.length) return;
    setV(i);
    setOpened(false);
    setParam("v", String(i + 1));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (
        el &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)
      )
        return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const n = Number.parseInt(e.key, 10);
      if (n >= 1 && n <= VARIANTS.length) pick(n - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pick]);

  const room = protoRoom(roomKey);
  const variant = VARIANTS[v]!;
  const showRoom = variant !== "Outside" || opened;

  return (
    <div className="h-dvh md:p-4 flex flex-col overflow-hidden bg-background">
      {showRoom ? (
        <Room
          key={`${room.key}-${v}-${opened ? "o" : ""}`}
          roomKey={room.key}
          variant={variant}
          animals={animals}
          dark={dark}
          reduced={reduced}
          onBack={opened ? () => setOpened(false) : undefined}
        />
      ) : (
        <div className="flex-1 min-h-0 overflow-auto bg-panel md:border md:border-border md:rounded-3 md:shadow-sm">
          <Outside
            current={room.key}
            dark={dark}
            onOpen={(key) => {
              setRoomKey(key);
              setParam("room", key);
              setOpened(true);
            }}
          />
        </div>
      )}
      {chrome && (
        <>
          <div className="ta-panel" aria-label="Prototype controls">
            <label>
              <span>Room</span>
              <select
                value={room.key}
                onChange={(e) => {
                  setRoomKey(e.target.value);
                  setParam("room", e.target.value);
                }}
              >
                {protoRooms().map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={animals}
                onChange={(e) => {
                  setAnimals(e.target.checked);
                  setParam("animals", e.target.checked ? "1" : null);
                }}
              />
              <span>Animal spots</span>
            </label>
            <button
              type="button"
              onClick={() => setPreference(dark ? "light" : "dark")}
            >
              {dark ? "Light" : "Dark"}
            </button>
          </div>
          <Picker active={v} onPick={pick} />
        </>
      )}
    </div>
  );
}

function Room({
  roomKey,
  variant,
  animals,
  dark,
  reduced,
  onBack,
}: {
  roomKey: string;
  variant: (typeof VARIANTS)[number];
  animals: boolean;
  dark: boolean;
  reduced: boolean;
  onBack: (() => void) | undefined;
}) {
  const { fixture, titles: wire } = protoRoom(roomKey);
  const gameId = `ta-${roomKey}`;
  // Opened later, its reveal already seen here: nothing replays by itself (the brief's frame).
  useState(() => {
    try {
      window.localStorage.setItem(`crossy.titles.seen.${gameId}`, "1");
    } catch {
      // Nothing to remember.
    }
    return null;
  });
  const data = useMemo<EndgameData>(
    () => ({
      kind: "play",
      keystrokes: fixture.keystrokes,
      picks: fixture.picks,
      titles: wire,
    }),
    [fixture, wire],
  );
  const writers = useMemo(() => {
    const out = new Map<number, string>();
    for (const ev of fixture.keystrokes.events)
      if (ev.first) out.set(ev.cell, ev.userId);
    return out;
  }, [fixture]);
  const people = useMemo(
    () => peopleOf(fixture.members, dark),
    [fixture.members, dark],
  );
  const titles = useMemo(() => sayTitles(wire), [wire]);
  const [playing, setPlaying] = useState(-1);
  const stop = useCallback(() => setPlaying(-1), []);
  const bits = useMemo<ProtoBits>(
    () => ({
      puzzle: fixture.puzzle,
      letters: fixture.letters,
      members: fixture.members,
      writers,
      titles,
      nameOf: (id) => people.nameOf(id) ?? "Someone",
      colorOf: (id) => people.colorOf(id),
      dark,
      reduced,
      solo: new Set(writers.values()).size <= 1,
      animals,
      play: setPlaying,
      playing,
    }),
    [fixture, writers, titles, people, dark, reduced, animals, playing],
  );
  const [clock, setClock] = useState<number | null>(null);

  let head: ReactNode = null;
  if (variant === "Place cards") head = <PlaceCards />;
  else if (variant === "Marquee") head = <Marquee />;
  else if (variant === "Cast list") head = <Cast />;

  return (
    <ProtoContext.Provider value={bits}>
      <div className="relative flex-1 min-h-0 flex flex-col bg-panel overflow-hidden md:border md:border-border md:rounded-3 md:shadow-sm">
        <GameToolbar
          title={fixture.name}
          timer={formatDuration(clock ?? fixture.keystrokes.durationSeconds)}
          done
          members={fixture.members}
          selfId={fixture.members[0]?.userId ?? null}
          shareUrl={null}
          onBack={onBack ?? (() => window.location.assign("/"))}
        />
        <Endgame
          data={data}
          puzzle={fixture.puzzle}
          members={fixture.members}
          letters={fixture.letters}
          reactions={INERT_REACTIONS}
          reactionSet={DEFAULT_RESOLVED_REACTION_SET}
          clue={fixture.puzzle.acrossClues[0]}
          cursor={null}
          onClock={setClock}
          gameId={gameId}
          selfId={fixture.members[0]?.userId ?? null}
          tvInRoom={false}
          head={
            <>
              {head}
              {playing >= 0 && (
                <Moment key={playing} index={playing} onDone={stop} />
              )}
            </>
          }
        />
      </div>
    </ProtoContext.Provider>
  );
}

/** The picker, per the prototype spec: markup, classes and behaviour verbatim. */
function Picker({
  active,
  onPick,
}: {
  active: number;
  onPick: (i: number) => void;
}) {
  const nav = useRef<HTMLElement | null>(null);
  const highlight = useRef<HTMLSpanElement | null>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const [ready, setReady] = useState(false);
  const move = useCallback(() => {
    const el = items.current[active];
    const h = highlight.current;
    if (!el || !h) return;
    h.style.width = `${el.offsetWidth}px`;
    h.style.transform = `translateX(${el.offsetLeft}px)`;
  }, [active]);
  useLayoutEffect(move, [move]);
  useEffect(() => {
    window.addEventListener("resize", move);
    return () => window.removeEventListener("resize", move);
  }, [move]);
  useEffect(() => {
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => setReady(true));
    });
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <nav
      ref={nav}
      className="proto-picker"
      aria-label="Prototype variants"
      data-ready={ready ? "" : undefined}
    >
      <span
        ref={highlight}
        className="proto-picker-highlight"
        aria-hidden="true"
      />
      {VARIANTS.map((name, i) => (
        <button
          key={name}
          ref={(el) => {
            items.current[i] = el;
          }}
          type="button"
          className="proto-picker-item"
          data-active={i === active ? "" : undefined}
          aria-current={i === active ? "true" : undefined}
          onClick={() => onPick(i)}
        >
          {name}
        </button>
      ))}
    </nav>
  );
}
