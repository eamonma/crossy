// A crew's solved puzzles laid out round its table, each as large as it is and in the colours of whoever solved
// it, with a crystal on the table to look at them by (stage.ts). In the crew's page it is a picture, and a press
// gives it the whole screen, where all of it answers to a hand. A small card on the floor says what is being
// looked at: the puzzle, the day, how long and who was there. INV-6: colours and never a letter, since the
// reader may have missed some of these.
//
// The picture is for eyes and fingers. A keyboard and a screen reader have a button for each puzzle, laid out
// the same way, and buttons and sliders for all a finger can do; and the page beside this has the list
// (CrewScreen.tsx). Loaded only where a crew has solved something and the browser can draw it.
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { KeyboardEvent, RefObject } from "react";
import { ChevronLeftIcon, EnterFullScreenIcon } from "@radix-ui/react-icons";
import { standingOn, tableSeats } from "@crossy/protocol";
import type { Crew, CrewPerson, CrewTile } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { onTable } from "../chairs";
import { crewName, puzzleName } from "../words";
import { cannotDraw } from "./canDraw";
import "./floor.css";
import { spotOn } from "./figures";
import {
  sayAll,
  sayDay,
  sayEarned,
  sayMonth,
  sayNight,
  sayPlaced,
  sayPuzzle,
  sayTitle,
  sayWhen,
  sayWho,
} from "./floorWords";
import { HockeyBar } from "./hockey/HockeyBar";
import { hockeyOf } from "./hockey/keeps";
import type { HockeySeen } from "./hockey/rinkside";
import { insetsFor } from "./insets";
import type { FloorChair } from "./look";
import { readLook } from "./look";
import { MonthName } from "./MonthName";
import { Months, monthsIn } from "./months";
import { beside } from "./pages";
import type { LaidPuzzles } from "./pages";
import {
  isNewToMonths,
  monthSeen,
  rimShown,
  rimTurned,
  showsRim,
} from "./remember";
import { readSound, writeSound } from "./sound";
import { sayBack } from "./back/sayBack";
import { Stage } from "./stage";
import type { Looking, Pressing } from "./stage";
import type { Laid } from "./useLaid";

const C = Copy.crews.laid;
const LESS_MOTION = "(prefers-reduced-motion: reduce)";
const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
export interface CrewFloorProps {
  readonly crew: Crew;
  readonly you: string;
  /** What has come of them, which the crew's page reads. */
  readonly read: Laid;
  /** It has the whole screen, and answers to hands. */
  readonly full: boolean;
  readonly onFull: (full: boolean) => void;
  readonly onRoom: (gameId: string) => void;
  /** Goes up each time the crew's page asks for air hockey. */
  readonly asksHockey?: number;
  /** The game of a puzzle to be taken up once this has the whole screen, and that it was. */
  readonly takes?: string | null;
  readonly onTaken?: () => void;
  /** Where the focus goes back to in the crew's page. Its own button when there is none. */
  readonly from?: RefObject<HTMLElement | null>;
  /** This cannot be drawn here: the page shows the list in its place. */
  readonly onFlat: () => void;
}

export default function CrewFloor({ read, ...floor }: CrewFloorProps) {
  return (
    <Floor key={read.gone} laid={read.laid} failed={read.failed} {...floor} />
  );
}

function Floor({
  crew,
  you,
  laid,
  failed,
  full,
  onFull,
  onRoom,
  asksHockey = 0,
  takes = null,
  onTaken,
  from: opener,
  onFlat,
}: Omit<CrewFloorProps, "read"> & {
  readonly laid: LaidPuzzles;
  readonly failed: boolean;
}) {
  const host = useRef<HTMLDialogElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const see = useRef<HTMLButtonElement>(null);
  const stage = useRef<Stage | null>(null);
  const [looking, setLooking] = useState<Looking | null>(null);
  const [near, setNear] = useState(false);
  const [sound, setSound] = useState(readSound);
  /** The bell has just been pressed, and the card says what that did. */
  const [rang, setRang] = useState(false);
  const [pressing, setPressing] = useState<Pressing | null>(null);
  const [playing, setPlaying] = useState(false);
  /** The month that has the light. */
  const [month, setMonth] = useState<number | null>(null);
  /** Air hockey while its wall is up, and whether whoever began it was at the keyboard. */
  const [hockey, setHockey] = useState<{
    readonly seen: HockeySeen;
    readonly isKeyed: boolean;
  } | null>(null);
  const keeps = hockeyOf(you);
  const hasHockey = useSyncExternalStore(keeps.subscribe, () => keeps.isOn);

  // What the stage asks for whenever it likes, as it is now.
  const now = useRef({ crew, you, onFlat, onRoom, onFull, onTaken });
  now.current = { crew, you, onFlat, onRoom, onFull, onTaken };

  useEffect(() => {
    if (failed) now.current.onFlat();
  }, [failed]);

  const measure = useRef<(moved?: DOMRect) => void>(() => undefined);
  useEffect(() => {
    if (host.current === null || plate.current === null) return;
    const el = host.current;
    const flat = (): void => {
      cannotDraw();
      now.current.onFlat();
    };
    const less = window.matchMedia(LESS_MOTION);
    /** The last thing anybody did here was with a key, and not with a pointer. */
    let byKey = false;
    const off = new AbortController();
    for (const what of ["keydown", "pointerdown"] as const)
      document.addEventListener(what, () => (byKey = what === "keydown"), {
        capture: true,
        signal: off.signal,
      });
    let made: Stage;
    try {
      made = new Stage(
        el,
        plate.current,
        {
          look: (at) => {
            setLooking(at);
            setRang(false);
          },
          near: setNear,
          back: (tile) => sayBack(tile, now.current.crew.people),
          sound: (on) => {
            writeSound(on);
            setSound(on);
            // After the look that comes with the press.
            queueMicrotask(() => setRang(true));
          },
          pressing: setPressing,
          playing: setPlaying,
          open: (tile) => now.current.onRoom(tile.gameId),
          rim: (how) => (how === "shown" ? rimShown() : rimTurned()),
          month: setMonth,
          monthSeen: () => monthSeen(),
          lost: flat,
          hockey: (seen) => {
            // A button that has the focus is about to be away. A screen reader presses one with no key.
            const has = document.activeElement;
            const isKeyed = byKey || (has !== el && el.contains(has));
            setHockey((was) =>
              seen === null ? null : { isKeyed, ...was, seen },
            );
          },
          found: () => hockeyOf(now.current.you).find(),
          stopped: () =>
            hockeyOf(now.current.you).stopped(now.current.crew.crewId),
          keep: (match) =>
            hockeyOf(now.current.you).keep(match, now.current.crew.crewId),
          ended: (score, kind) =>
            hockeyOf(now.current.you).ended(
              score,
              kind,
              now.current.crew.crewId,
            ),
        },
        {
          sound: readSound(),
          still: less.matches,
          full: el.matches("[data-full]"),
          teaches: showsRim(),
          isNew: isNewToMonths(),
        },
      );
    } catch {
      off.abort();
      return flat();
    }
    stage.current = made;
    // For the checks that it stops, and how long a frame takes.
    if (import.meta.env.DEV)
      (window as unknown as { __crewFloor?: Stage }).__crewFloor = made;
    const onMotion = (): void => made.setStill(less.matches);
    less.addEventListener("change", onMotion);
    measure.current = (from) => {
      const box = el.getBoundingClientRect();
      if (box.width === 0) return;
      const inset = insetsFor(box.width, el.matches("[data-full]"));
      made.resize(
        { w: box.width, h: box.height, inset },
        from === undefined || less.matches
          ? null
          : { x: from.left - box.left, y: from.top - box.top },
      );
    };
    // Its colours are the page's, read again whenever the page is painted in others.
    const root = document.documentElement;
    const dress = (): void =>
      made.dress(readLook(el, root.dataset["theme"] === "dark"));
    const themes = new MutationObserver(dress);
    themes.observe(root, { attributeFilter: ["data-theme", "data-palette"] });
    dress();
    const watch = new ResizeObserver(() => measure.current());
    watch.observe(el);
    measure.current();
    return () => {
      off.abort();
      watch.disconnect();
      themes.disconnect();
      less.removeEventListener("change", onMotion);
      made.dispose();
      stage.current = null;
    };
  }, []);

  // The whole screen is a dialog over the page, and in the page it is the same one, not over anything: so the
  // canvas is one canvas, and goes from its place in the page to the screen without being made again.
  const was = useRef(false);
  useLayoutEffect(() => {
    const el = host.current;
    if (el === null) return;
    stage.current?.setFull(full);
    if (was.current === full) return;
    was.current = full;
    const from = el.getBoundingClientRect();
    if (full) {
      el.toggleAttribute("open", false);
      el.toggleAttribute("data-full", true);
      el.showModal();
      // On all of it, so that what it is is said, and Tab goes to the first thing in it.
      el.focus({ preventScroll: true });
    } else {
      el.toggleAttribute("data-full", false);
      if (el.open) el.close();
      el.toggleAttribute("open", true);
      const to = opener?.current;
      (to?.isConnected === true ? to : see.current)?.focus({
        preventScroll: true,
      });
    }
    const first = stage.current === null || laidNow.current === 0;
    measure.current(first ? undefined : from);
    if (!full || first || window.matchMedia(LESS_MOTION).matches) return;
    const [w, h] = [window.innerWidth, window.innerHeight];
    el.animate?.(
      [
        {
          clipPath: `inset(${from.top}px ${w - from.right}px ${h - from.bottom}px ${from.left}px)`,
        },
        { clipPath: "inset(0)" },
      ],
      { duration: 460, easing: "cubic-bezier(.2,.75,.2,1)" },
    );
  }, [full, opener]);
  const laidNow = useRef(0);
  laidNow.current = laid.stones.length;

  useEffect(() => {
    stage.current?.setHockey(hasHockey, keeps.hasFound);
  }, [hasHockey, keeps]);
  useEffect(() => {
    if (asksHockey > 0) stage.current?.playHockey();
  }, [asksHockey]);
  // The rink has all of the keyboard, and then the floor has it again.
  const isPlaying = hockey !== null;
  const played = useRef(false);
  useEffect(() => {
    if (played.current && !isPlaying && full)
      host.current?.focus({ preventScroll: true });
    played.current = isPlaying;
  }, [isPlaying, full]);

  const chairs = JSON.stringify(chairsOf(crew, you));
  useEffect(() => {
    stage.current?.setTable(JSON.parse(chairs) as FloorChair[]);
  }, [chairs]);
  useEffect(() => {
    if (laid.stones.length > 0) stage.current?.lay(laid.stones, laid.tiles);
  }, [laid]);
  const [reader] = useState(() => new Months());
  const months = useMemo(() => {
    const all = laid.stones.map((): number | null => null);
    for (const one of laid.tiles)
      all[one.number - 1] = reader.of(one.completedAt);
    return all;
  }, [laid, reader]);
  useEffect(() => stage.current?.setMonths(months), [months]);
  // Asked for in the crew's page, and it may lie on a page that has not come.
  const takesNow =
    full && takes !== null && laid.tiles.some((one) => one.gameId === takes);
  useEffect(() => {
    if (!takesNow || takes === null) return;
    stage.current?.closer(takes);
    now.current.onTaken?.();
  }, [takesNow, takes]);

  const all = laid.stones.length;
  const tile =
    laid.tiles.find((one) => one.gameId === looking?.tile?.gameId) ??
    laid.tiles[0] ??
    null;
  const shown = looking?.shown ?? null;
  const placed = looking?.placed ?? null;
  const closer = looking?.closer === true && tile !== null;
  const title =
    looking === null || looking.kind === null ? null : sayTitle(looking.kind);
  const said = (): readonly string[] => {
    if (rang) return [sound ? C.soundOn : C.soundOff];
    if (tile === null) return [];
    const who = sayWho(tile, crew.people, you);
    if (shown !== null)
      return shown >= all
        ? [C.today, C.shown({ count: all }), C.turnBack]
        : sayNight(shown, all, looking?.tile ?? null);
    if (pressing === "opens")
      return [puzzleName(tile), Copy.crews.page.openPuzzle, who];
    if (pressing === "closed") return [puzzleName(tile), C.closed];
    if (title !== null)
      return [title, sayEarned(tile, crew.people, you), sayPuzzle(tile)];
    if (placed !== null)
      return [puzzleName(tile), sayPlaced(tile, placed), who];
    return [
      puzzleName(tile),
      closer ? sayWhen(tile) : sayDay(tile.completedAt),
      who,
    ];
  };
  const [first, ...lines] = said();
  // While the table turns the card keeps the size its longest words need, and only the words change.
  const longest = useMemo(() => longestNights(laid.tiles), [laid.tiles]);

  const onKey = (e: KeyboardEvent<HTMLElement>): void => {
    if (hockey !== null) {
      // The menu over the far mallet has it first.
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      stage.current?.hockey.leave();
      return;
    }
    if (!full || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "+" || e.key === "=") stage.current?.zoomBy(1.5);
    if (e.key === "-") stage.current?.zoomBy(1 / 1.5);
  };
  return (
    <dialog
      ref={host}
      className="crew-floor-stage"
      open
      tabIndex={-1}
      role={full ? "dialog" : "group"}
      aria-label={crewName(crew, you)}
      onKeyDown={onKey}
      onCancel={(e) => {
        // Escape puts back what is up, and then leaves.
        e.preventDefault();
        if (hockey !== null) stage.current?.hockey.leave();
        else if (closer) stage.current?.closer(null);
        else onFull(false);
      }}
    >
      {full && hockey !== null && (
        <HockeyBar {...hockey} stage={stage} host={host} />
      )}
      {full ? (
        <div hidden={hockey !== null}>
          <button
            type="button"
            className="crew-floor-leave"
            aria-label={C.leave({ name: crewName(crew, you) })}
            data-quiet={playing || undefined}
            data-over={near || undefined}
            data-month={month !== null || undefined}
            onClick={() => onFull(false)}
          >
            <ChevronLeftIcon width={20} height={20} aria-hidden />
            <span>{crewName(crew, you)}</span>
          </button>
          <MonthName
            name={month === null ? null : reader.name(month)}
            isOver={near}
          />
          <Keys
            laid={laid}
            people={crew.people}
            you={you}
            up={closer ? tile.gameId : null}
            stage={stage}
          />
          {tile !== null && (
            <Controls
              tile={tile}
              all={all}
              looking={looking}
              closer={closer}
              near={near}
              sound={sound}
              hasHockey={hasHockey}
              month={month}
              months={months}
              called={(one) => reader.name(one)}
              stage={stage}
            />
          )}
          <Titles
            tiles={laid.tiles}
            people={crew.people}
            you={you}
            stage={stage}
          />
        </div>
      ) : (
        all > 0 && (
          <button
            ref={see}
            type="button"
            className="crew-floor-see"
            onClick={() => onFull(true)}
          >
            <span>
              {C.see({ count: all })}
              <EnterFullScreenIcon aria-hidden />
            </span>
          </button>
        )
      )}
      <div
        className="crew-floor-plate"
        ref={plate}
        data-turning={(shown !== null && !rang) || undefined}
      >
        <div
          className="crew-floor-plate-face"
          data-press={pressing ?? undefined}
          data-playing={placed !== null || undefined}
        >
          {shown !== null && !rang && (
            <div className="crew-floor-plate-room" aria-hidden>
              {longest.map((words) => (
                <p key={words}>{words}</p>
              ))}
            </div>
          )}
          <h2>{first}</h2>
          {lines
            .filter((line) => line !== "")
            .map((line, i) => (
              <p key={i}>{line}</p>
            ))}
        </div>
      </div>
    </dialog>
  );
}

/** The longest things the card says while the table turns, of which one is as wide as any. */
function longestNights(tiles: readonly CrewTile[]): readonly string[] {
  const lines = [
    C.turnBack,
    C.before,
    ...tiles.map((tile) => C.newest({ title: puzzleName(tile) })),
  ];
  return [...new Set(lines)].sort((a, b) => b.length - a.length).slice(0, 4);
}

/** For a keyboard and a screen reader, all a finger does to the picture: on screen while the keyboard is on it. */
function Controls({
  tile,
  all,
  looking,
  closer,
  near,
  sound,
  hasHockey,
  month,
  months,
  called,
  stage,
}: {
  tile: CrewTile;
  /** How many puzzles there are. */
  all: number;
  looking: Looking | null;
  /** The puzzle is up. */
  closer: boolean;
  /** Only some of them are in view. */
  near: boolean;
  sound: boolean;
  /** Its reader has not turned air hockey off. It is found by eye, so here it is from the start. */
  hasHockey: boolean;
  /** The month that has the light, the one each puzzle was solved in, and what one is called. */
  month: number | null;
  months: readonly (number | null)[];
  called: (month: number) => string;
  stage: RefObject<Stage | null>;
}) {
  const each = monthsIn(months);
  const shown = looking?.shown ?? all;
  const placed = looking?.placed ?? tile.order.length;
  const press = (label: string, does: (on: Stage) => void) => (
    <Button
      size="lg"
      variant="secondary"
      onClick={() => stage.current !== null && does(stage.current)}
    >
      {label}
    </Button>
  );
  return (
    <div className="crew-floor-hands" role="group" aria-label={C.controls}>
      {closer ? (
        <>
          {tile.open && press(Copy.crews.page.openPuzzle, (on) => on.openNow())}
          {press(C.turn, (on) => on.turnOver())}
          {press(C.back, (on) => on.closer(null))}
          <label>
            {C.play}
            <input
              type="range"
              min={0}
              max={tile.order.length}
              value={placed}
              aria-valuetext={sayPlaced(tile, placed)}
              onChange={(e) =>
                stage.current?.play(
                  Number(e.currentTarget.value) /
                    Math.max(1, tile.order.length),
                )
              }
            />
          </label>
        </>
      ) : (
        <>
          <label>
            {C.goBack}
            <input
              type="range"
              min={0}
              max={all}
              value={shown}
              aria-valuetext={sayNight(
                shown,
                all,
                looking?.shown == null ? null : looking.tile,
              )
                .filter((line) => line !== "")
                .join(". ")}
              onChange={(e) =>
                stage.current?.turnTo(Number(e.currentTarget.value))
              }
              onBlur={() => stage.current?.turnTo(null)}
            />
          </label>
          {each.length > 1 && (
            <label>
              {C.month}
              {/* The last place on it is every month. */}
              <input
                type="range"
                min={0}
                max={each.length}
                value={month === null ? each.length : each.indexOf(month)}
                aria-valuetext={sayMonth(
                  month === null ? null : called(month),
                  months.filter((one) => one === month).length,
                )}
                onChange={(e) =>
                  stage.current?.showMonth(
                    each[Number(e.currentTarget.value)] ?? null,
                  )
                }
                onBlur={() => stage.current?.showMonth(null)}
              />
            </label>
          )}
          {press(C.playAll, (on) => on.playAll())}
          {press(C.zoomIn, (on) => on.zoomBy(1.6))}
          {near && press(C.zoomOut, (on) => on.zoomBy(1 / 1.6))}
          {near && press(C.showAll, (on) => on.showAll())}
          {hasHockey && (
            <>
              <Button
                size="lg"
                variant="secondary"
                aria-describedby="crew-floor-hockey"
                onClick={() => stage.current?.playHockey()}
              >
                {Copy.crews.hockey.name}
              </Button>
              <p id="crew-floor-hockey" className="crew-floor-note">
                {Copy.crews.hockey.spoken}
              </p>
            </>
          )}
        </>
      )}
      <Button
        size="lg"
        variant="secondary"
        role="switch"
        aria-checked={sound}
        onClick={() => stage.current?.setSound(!sound)}
      >
        {C.sound}
      </Button>
    </div>
  );
}

/**
 * A button for each puzzle, one of them at a time in the tab order and the arrows between them. Apart from
 * the rest, because the words change with every square a finger crosses and these do not.
 */
const Keys = memo(function Keys({
  laid,
  people,
  you,
  up,
  stage,
}: {
  laid: LaidPuzzles;
  people: readonly CrewPerson[];
  you: string;
  /** The one that is up. */
  up: string | null;
  stage: RefObject<Stage | null>;
}) {
  const { tiles } = laid;
  const group = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<string | null>(null);
  const keyed = tiles.some((tile) => tile.gameId === at)
    ? at
    : tiles[0]?.gameId;
  const onArrow = (e: KeyboardEvent, from: CrewTile): void => {
    const way = ARROWS[e.key];
    if (way === undefined) return;
    e.preventDefault();
    const to = beside(laid, from, way);
    if (to === null) return;
    setAt(to.gameId);
    group.current
      ?.querySelector<HTMLElement>(`[data-puzzle="${to.gameId}"]`)
      ?.focus();
  };
  return (
    <div
      ref={group}
      className="crew-floor-keys"
      role="group"
      aria-label={C.label}
    >
      {tiles.map((tile) => (
        <button
          key={tile.gameId}
          type="button"
          data-puzzle={tile.gameId}
          tabIndex={tile.gameId === keyed ? 0 : -1}
          aria-pressed={up === tile.gameId}
          onKeyDown={(e) => onArrow(e, tile)}
          onFocus={(e) => {
            setAt(tile.gameId);
            if (e.currentTarget.matches(":focus-visible"))
              stage.current?.ring(tile.gameId);
          }}
          onBlur={() => stage.current?.ring(null)}
          onClick={() =>
            stage.current?.closer(up === tile.gameId ? null : tile.gameId)
          }
        >
          {sayAll(tile, people, you)}
        </button>
      ))}
    </div>
  );
});

/** A button for each animal, which are one to a kind and stand on some of those puzzles. */
const Titles = memo(function Titles({
  tiles,
  people,
  you,
  stage,
}: {
  tiles: readonly CrewTile[];
  people: readonly CrewPerson[];
  you: string;
  stage: RefObject<Stage | null>;
}) {
  const group = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const standing = useMemo(() => {
    const byNumber = new Map(tiles.map((tile) => [tile.number, tile]));
    const leads = Array.from({ length: tiles[0]?.number ?? 0 }, (_, i) => {
      const tile = byNumber.get(i + 1);
      return tile === undefined || spotOn(tile) === null
        ? null
        : tile.lead!.kind;
    });
    return [...standingOn(leads)].flatMap(([kind, number]) => {
      const name = sayTitle(kind);
      return name === null ? [] : [{ kind, name, tile: byNumber.get(number)! }];
    });
  }, [tiles]);
  if (standing.length === 0) return null;
  const keyed = Math.min(at, standing.length - 1);
  return (
    <div
      ref={group}
      className="crew-floor-keys"
      role="group"
      aria-label={C.titles}
      onKeyDown={(e) => {
        const way = ARROWS[e.key];
        if (way === undefined) return;
        e.preventDefault();
        const to = keyed + way[0] + way[1];
        if (to < 0 || to >= standing.length) return;
        setAt(to);
        group.current?.querySelectorAll("button")[to]?.focus();
      }}
    >
      {standing.map(({ kind, name, tile }, i) => (
        <button
          key={kind}
          type="button"
          tabIndex={i === keyed ? 0 : -1}
          onFocus={(e) => {
            setAt(i);
            if (e.currentTarget.matches(":focus-visible"))
              stage.current?.animal(kind);
          }}
          onBlur={() => stage.current?.animal(null)}
          onClick={() => stage.current?.animal(kind, true)}
        >
          {[name, sayEarned(tile, people, you), sayPuzzle(tile)].join(". ")}
        </button>
      ))}
    </div>
  );
});

/** The crew's own chairs, the reader at the foot. One pulls up when its person comes into the room. */
function chairsOf(crew: Crew, you: string): FloorChair[] {
  const byId = new Map(crew.people.map((person) => [person.userId, person]));
  const here = onTable(crew)?.here ?? null;
  return tableSeats([...byId.keys()], you).flatMap(({ userId, angle }) => {
    const person = byId.get(userId);
    return person === undefined
      ? []
      : [
          {
            slot: person.slot,
            // `angle` is clockwise from the head; the floor's own turn is from the right.
            turn: ((angle - 90) * Math.PI) / 180,
            up: !person.asked && (here === null || here.includes(userId)),
            asked: person.asked,
          },
        ];
  });
}
