// A crew's solved puzzles laid out round its table, each a slab in the colours of whoever solved it, to
// be touched (stage.ts). The words under it say what is being looked at: the puzzle, the day, how long and
// who was there, and the way into the room for whoever has a seat in it. INV-6: colours and never a
// letter, since the reader may have missed some of these.
//
// The picture is for eyes and fingers. A keyboard and a screen reader have a button for each puzzle, laid
// out the same way, and the page beside this has the list (CrewScreen.tsx). Loaded only where a crew has
// solved something and the browser can draw it.
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, RefObject } from "react";
import {
  MinusIcon,
  PlusIcon,
  SpeakerLoudIcon,
  SpeakerOffIcon,
} from "@radix-ui/react-icons";
import { standingOn, tableSeats } from "@crossy/protocol";
import type { Crew, CrewPerson, CrewTile } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import type { CrewsApi } from "../api";
import { onTable } from "../chairs";
import { puzzleName } from "../words";
import { cannotDraw } from "./canDraw";
import "./floor.css";
import { spotOn } from "./figures";
import {
  sayAll,
  sayEarned,
  sayNight,
  sayPlaced,
  sayPuzzle,
  sayTitle,
  sayUnderside,
  sayWhen,
  sayWho,
} from "./floorWords";
import type { FloorChair } from "./look";
import { readLook } from "./look";
import { beside } from "./pages";
import { readSound, writeSound } from "./sound";
import { Stage } from "./stage";
import type { Looking } from "./stage";
import { useLaid } from "./useLaid";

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
  readonly api: CrewsApi;
  /** Changes when the crew's solved puzzles may have. */
  readonly epoch: string;
  readonly onRoom: (gameId: string) => void;
  /** This cannot be drawn here: the page shows the list in its place. */
  readonly onFlat: () => void;
}

export default function CrewFloor({
  crew,
  you,
  api,
  epoch,
  onRoom,
  onFlat,
}: CrewFloorProps) {
  const host = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const { laid, failed } = useLaid(api, crew.crewId, epoch);
  const [looking, setLooking] = useState<Looking | null>(null);
  const [near, setNear] = useState(false);
  const [sound, setSound] = useState(readSound);

  // What the stage asks for whenever it likes, as it is now.
  const now = useRef({ crew, you, onFlat });
  now.current = { crew, you, onFlat };

  useEffect(() => {
    if (failed) now.current.onFlat();
  }, [failed]);

  useEffect(() => {
    if (host.current === null || words.current === null) return;
    const flat = (): void => {
      cannotDraw();
      now.current.onFlat();
    };
    const less = window.matchMedia(LESS_MOTION);
    let made: Stage;
    try {
      made = new Stage(
        host.current,
        {
          look: setLooking,
          zoom: setNear,
          underside: (tile) =>
            sayUnderside(tile, now.current.crew.people, now.current.you),
          lost: flat,
        },
        { sound: readSound(), still: less.matches },
      );
    } catch {
      return flat();
    }
    stage.current = made;
    // For the checks that it stops, and how long a frame takes.
    if (import.meta.env.DEV)
      (window as unknown as { __crewFloor?: Stage }).__crewFloor = made;
    const onMotion = (): void => made.setStill(less.matches);
    less.addEventListener("change", onMotion);
    const measure = (): void => {
      const box = host.current!.getBoundingClientRect();
      const under = words.current!.getBoundingClientRect();
      if (box.width === 0) return;
      const wide = box.width > 520;
      made.resize({
        w: box.width,
        h: box.height,
        inset: {
          l: wide ? 40 : 10,
          r: wide ? 40 : 10,
          t: wide ? 64 : 60,
          b: box.bottom - under.top + (wide ? 16 : 8),
        },
      });
    };
    // Its colours are the page's, read again whenever the page is painted in others.
    const root = document.documentElement;
    const dress = (): void =>
      made.dress(readLook(host.current!, root.dataset["theme"] === "dark"));
    const themes = new MutationObserver(dress);
    themes.observe(root, { attributeFilter: ["data-theme", "data-palette"] });
    dress();
    const watch = new ResizeObserver(measure);
    watch.observe(host.current);
    watch.observe(words.current);
    measure();
    return () => {
      watch.disconnect();
      themes.disconnect();
      less.removeEventListener("change", onMotion);
      made.dispose();
      stage.current = null;
    };
  }, []);

  const on = onTable(crew);
  const table = useMemo(
    () => ({ chairs: chairsOf(crew, you), mask: on?.mask ?? null }),
    [crew, you, on],
  );
  const tableKey = JSON.stringify(table);
  useEffect(() => {
    stage.current?.setTable(JSON.parse(tableKey) as typeof table);
  }, [tableKey]);

  useEffect(() => {
    if (laid.places.length > 0) stage.current?.lay(laid.places, laid.tiles);
  }, [laid]);

  const newest = laid.tiles[0] ?? null;
  const tile =
    laid.tiles.find((one) => one.gameId === looking?.tile?.gameId) ?? newest;
  const shown = looking?.shown ?? null;
  const kind = looking?.kind ?? null;
  const closer = looking?.closer === true && tile !== null;
  const newestNumber = newest?.number ?? 0;
  const placed = looking?.placed ?? null;

  const title = kind === null ? null : sayTitle(kind);
  const lines =
    tile === null
      ? (["", "", ""] as const)
      : shown !== null
        ? sayNight(shown, newestNumber, looking?.tile ?? null)
        : title !== null
          ? ([
              title,
              sayEarned(tile, crew.people, you),
              sayPuzzle(tile),
            ] as const)
          : ([
              puzzleName(tile),
              placed === null ? sayWhen(tile) : sayPlaced(tile, placed),
              sayWho(tile, crew.people, you),
            ] as const);

  const flip = (): void => {
    const next = !sound;
    setSound(next);
    writeSound(next);
    stage.current?.sound.set(next);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === "Escape" && closer) {
      e.stopPropagation();
      stage.current?.closer(null);
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "+" || e.key === "=") stage.current?.zoomBy(1.25);
    if (e.key === "-") stage.current?.zoomBy(0.8);
  };
  return (
    // The keys of everything in it: closer, further, and back.
    <div className="crew-floor-stage" ref={host} onKeyDown={onKey}>
      <Keys
        tiles={laid.tiles}
        people={crew.people}
        you={you}
        up={closer ? tile.gameId : null}
        stage={stage}
      />
      <Titles tiles={laid.tiles} people={crew.people} you={you} stage={stage} />
      {newest !== null && (
        <label className="crew-floor-back">
          <span>{C.goBack}</span>
          <input
            type="range"
            min={0}
            max={newestNumber}
            value={shown ?? newestNumber}
            aria-valuetext={sayNight(
              shown ?? newestNumber,
              newestNumber,
              shown === null ? null : (looking?.tile ?? null),
            )
              .filter((line) => line !== "")
              .join(". ")}
            onChange={(e) =>
              stage.current?.turnTo(Number(e.currentTarget.value))
            }
            onBlur={() => stage.current?.turnTo(null)}
            onPointerUp={() => stage.current?.turnTo(null)}
          />
        </label>
      )}

      <div className="crew-floor-controls">
        <Button
          variant="secondary"
          size="icon-lg"
          aria-label={C.sound}
          aria-pressed={sound}
          onClick={flip}
        >
          {sound ? <SpeakerLoudIcon /> : <SpeakerOffIcon />}
        </Button>
        <Button
          variant="secondary"
          size="icon-lg"
          aria-label={C.zoomOut}
          disabled={!near}
          onClick={() => stage.current?.zoomBy(1 / 1.6)}
        >
          <MinusIcon />
        </Button>
        <Button
          variant="secondary"
          size="icon-lg"
          aria-label={C.zoomIn}
          disabled={closer}
          onClick={() => stage.current?.zoomBy(1.6)}
        >
          <PlusIcon />
        </Button>
      </div>

      <div className="crew-floor-words" ref={words} data-closer={closer}>
        {tile !== null && (
          <>
            <div className="crew-floor-said">
              <h2 className="crew-floor-title">{lines[0]}</h2>
              <p data-playing={placed !== null || undefined}>{lines[1]}</p>
              <p>{lines[2]}</p>
            </div>
            {closer && (
              <input
                type="range"
                className="crew-floor-slider"
                aria-label={C.play}
                aria-valuetext={sayPlaced(tile, placed ?? tile.order.length)}
                min={0}
                max={tile.order.length}
                value={placed ?? tile.order.length}
                onChange={(e) =>
                  stage.current?.play(
                    Number(e.currentTarget.value) /
                      Math.max(1, tile.order.length),
                  )
                }
              />
            )}
            <div className="crew-floor-buttons">
              {tile.open && shown === null && (
                <Button
                  size="lg"
                  variant="secondary"
                  onClick={() => onRoom(tile.gameId)}
                >
                  {Copy.crews.page.openPuzzle}
                </Button>
              )}
              {shown === null && (
                <Button
                  size="lg"
                  variant="secondary"
                  onClick={() =>
                    stage.current?.closer(closer ? null : tile.gameId)
                  }
                >
                  {closer ? C.back : C.closer}
                </Button>
              )}
              {closer && (
                <Button
                  size="lg"
                  variant="secondary"
                  onClick={() => stage.current?.turnOver()}
                >
                  {C.turn}
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * A button for each puzzle, one of them at a time in the tab order and the arrows between them. Apart from
 * the rest, because the words change with every square a finger crosses and these do not.
 */
const Keys = memo(function Keys({
  tiles,
  people,
  you,
  up,
  stage,
}: {
  tiles: readonly CrewTile[];
  people: readonly CrewPerson[];
  you: string;
  /** The one held up large. */
  up: string | null;
  stage: RefObject<Stage | null>;
}) {
  const group = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<string | null>(null);
  const keyed = tiles.some((tile) => tile.gameId === at)
    ? at
    : tiles[0]?.gameId;
  const onArrow = (e: KeyboardEvent, from: CrewTile): void => {
    const way = ARROWS[e.key];
    if (way === undefined) return;
    e.preventDefault();
    const to = beside(tiles, from, way);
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
