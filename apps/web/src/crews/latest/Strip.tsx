// The puzzles a crew solved last, in a row on its page: the last one first, each a cover in the colours of whoever
// solved it, with its name and the night. A press takes one up where they all lie (CrewScreen.tsx says how), and the
// whole list opens in the row's place. INV-6: the reader may have missed some of these.
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@radix-ui/react-icons";
import type { CrewPerson } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { Button } from "@/components/ui/button";
import { sayWho } from "../floor/floorWords";
import { puzzleName } from "../words";
import { Cover } from "./Cover";
import type { LatestPuzzle } from "./latest";
import { sayWhichNight } from "./nights";
import "./latest.css";

const C = Copy.crews.page.together;
/** So few are all in the row already, and the list says more of them and not more puzzles. */
const FEW = 2;

export function Strip({
  latest,
  more,
  people,
  you,
  now,
  newSince,
  takesUp,
  onPress,
  children,
}: {
  latest: readonly LatestPuzzle[];
  /** The crew has solved more than these. */
  more: boolean;
  people: readonly CrewPerson[];
  you: string;
  now: Date;
  /** Milliseconds since 1970: one solved after this is new to the reader. Null for none. */
  newSince: number | null;
  /** A press takes a puzzle up. Else it goes into its room, which is a way in only for whoever was there. */
  takesUp: boolean;
  onPress: (puzzle: LatestPuzzle, from: HTMLElement) => void;
  /** The list of all of them. */
  children: ReactNode;
}) {
  const id = useId();
  const [listed, setListed] = useState(false);
  return (
    <section className="crew-strip" aria-labelledby={id}>
      <header>
        <h2 id={id} className="text-body font-semibold">
          {C.title}
        </h2>
        <Button
          variant="quietLink"
          className="self-stretch"
          aria-expanded={listed}
          onClick={() => setListed(!listed)}
        >
          {listed ? C.hide : !more && latest.length <= FEW ? C.details : C.all}
        </Button>
      </header>
      {listed ? (
        <div className="crew-strip-list">{children}</div>
      ) : (
        <Row {...{ latest, people, you, now, newSince, takesUp, onPress }} />
      )}
    </section>
  );
}

function Row({
  latest,
  people,
  you,
  now,
  newSince,
  takesUp,
  onPress,
}: Omit<Parameters<typeof Strip>[0], "more" | "children">) {
  const row = useRef<HTMLUListElement>(null);
  /** The one in the tab order. */
  const [at, setAt] = useState<string | null>(null);
  const ways = latest.filter((one) => takesUp || one.open);
  const keyed = ways.some((one) => one.gameId === at) ? at : ways[0]?.gameId;
  const { ends, look } = useEnds(row);
  useKeepsPlace(row, latest);
  useEffect(look, [look, latest.length]);

  const onKey = (e: KeyboardEvent): void => {
    const i = ways.findIndex((one) => one.gameId === keyed);
    const to =
      e.key === "ArrowRight"
        ? i + 1
        : e.key === "ArrowLeft"
          ? i - 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? ways.length - 1
              : null;
    if (to === null || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const next = ways[to];
    if (next !== undefined) coverOf(row.current, next.gameId)?.focus();
  };
  const go = (way: 1 | -1): void => {
    const el = row.current!;
    el.scrollBy({ left: way * el.clientWidth * 0.8 });
  };
  return (
    <div className="crew-strip-ends">
      <ul
        ref={row}
        className="crew-strip-row"
        data-strip
        aria-label={C.latest}
        onScroll={look}
        onKeyDown={onKey}
      >
        {latest.map((one) => {
          const name = puzzleName(one);
          const isNew =
            newSince !== null && Date.parse(one.completedAt) > newSince;
          const said = (
            <>
              <span className="crew-cover-stand">
                <Cover {...one} />
              </span>
              <span className="crew-cover-name" title={name}>
                {name}
                <span className="sr-only">. </span>
              </span>
              {/* Here and not at the name, which needs the room. */}
              <span className="crew-cover-night">
                {isNew && <i aria-hidden />}
                {sayWhichNight(one.completedAt, now)}
              </span>
              <span className="sr-only">
                {`. ${C.by({ names: sayWho(one, people, you) })}`}
                {isNew && `. ${C.isNew}`}
              </span>
            </>
          );
          return (
            <li key={one.gameId}>
              {takesUp || one.open ? (
                <button
                  type="button"
                  className="crew-cover"
                  data-puzzle={one.gameId}
                  tabIndex={one.gameId === keyed ? 0 : -1}
                  onFocus={() => setAt(one.gameId)}
                  onClick={(e) => onPress(one, e.currentTarget)}
                >
                  {said}
                </button>
              ) : (
                <div className="crew-cover" data-puzzle={one.gameId}>
                  {said}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {/* For a mouse. The keyboard has the arrow keys, and a finger the row. */}
      {ends.start && (
        <End label={C.later} side="start" onPress={() => go(-1)}>
          <ChevronLeftIcon width={20} height={20} aria-hidden />
        </End>
      )}
      {ends.end && (
        <End label={C.earlier} side="end" onPress={() => go(1)}>
          <ChevronRightIcon width={20} height={20} aria-hidden />
        </End>
      )}
    </div>
  );
}

const End = ({
  label,
  side,
  onPress,
  children,
}: {
  label: string;
  side: "start" | "end";
  onPress: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    className="crew-strip-end"
    data-side={side}
    aria-label={label}
    tabIndex={-1}
    onClick={onPress}
  >
    {children}
  </button>
);

const coverOf = (row: HTMLElement | null, gameId: string) =>
  row?.querySelector<HTMLElement>(`[data-puzzle="${gameId}"]`) ?? null;

type RowRef = React.RefObject<HTMLUListElement | null>;

/** Whether there is more of the row to either side. */
function useEnds(row: RowRef) {
  const [ends, setEnds] = useState({ start: false, end: false });
  const look = useCallback(() => {
    const el = row.current;
    if (el === null) return;
    const start = el.scrollLeft > 4;
    const end = el.scrollLeft < el.scrollWidth - el.clientWidth - 4;
    setEnds((was) =>
      was.start === start && was.end === end ? was : { start, end },
    );
  }, [row]);
  useEffect(() => {
    const watch = new ResizeObserver(look);
    watch.observe(row.current!);
    return () => watch.disconnect();
  }, [row, look]);
  return { ends, look };
}

/**
 * Puzzles come and go while somebody looks. The row at its start shows whatever is newest, and further along what
 * they were looking at stays where it was.
 */
function useKeepsPlace(row: RowRef, latest: readonly LatestPuzzle[]): void {
  const held = useRef<{ readonly id: string; readonly x: number } | null>(null);
  const ids = latest.map((one) => one.gameId).join();
  useLayoutEffect(() => {
    const el = row.current!;
    const cover = held.current && coverOf(el, held.current.id);
    if (held.current === null) el.scrollTo({ left: 0, behavior: "instant" });
    else if (cover)
      el.scrollTo({
        left: cover.offsetLeft - held.current.x,
        behavior: "instant",
      });
    const hold = (): void => {
      const { scrollLeft } = el;
      const first =
        scrollLeft <= 4
          ? undefined
          : [...el.querySelectorAll<HTMLElement>("[data-puzzle]")].find(
              (one) => one.offsetLeft >= scrollLeft,
            );
      held.current =
        first === undefined
          ? null
          : { id: first.dataset["puzzle"]!, x: first.offsetLeft - scrollLeft };
    };
    el.addEventListener("scroll", hold, { passive: true });
    return () => el.removeEventListener("scroll", hold);
  }, [row, ids]);
}
