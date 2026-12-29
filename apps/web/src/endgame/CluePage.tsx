// The clue list: a page of the column, the third after Paper and Story, in their frame and type
// (clueList.ts). It takes the column's page in place, a fade as Story's own, under the header line
// Story uses: Across and Down where Story keeps its pager, the close where Story keeps its own.
// The margin rule and the time column stay. The page under it steps out of reach (inert) while it
// is up, and nothing rises over the board; the foot stays.
//
// The keyboard: the bar's circle opens it and focus lands on the word open in Story, else the
// first clue; Down and Up move a row, Home and End to the ends; Enter opens that word's Story;
// Escape closes it and focus goes back to the circle. The page owns its keys (`data-own-keys`),
// so the endgame's keys stand aside while focus is in it. A word opened anywhere else, as by a
// tap on the board, closes it.
//
// Where the frame has a side of the board to spare (a wide window, solveLayout/layout.ts), the list
// stands there instead, from the finish on (StandingClues): the same rows, with nothing to open or
// close. The word open in Story is marked and in view, and the bar needs no circle.
//
// The room's titles head the list once the reveal is over on this device (titles/TitlesSection.tsx),
// with the one control that plays them again: it closes the list, and the reveal plays from the top.
import { Copy } from "@crossy/copy/web";
import { Cross2Icon } from "@radix-ui/react-icons";
import type { KeyboardEvent, RefObject } from "react";
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ClueText } from "../ui/ClueText";
import { keepInView } from "../ui/keepInView";
import { clueSections, firstFocus, stepRow } from "./clueList";
import type { ClueRow, ClueSection } from "./clueList";
import { chooseClue } from "./controls";
import { useEngine, useSnap } from "./playerContext";
import { Chips } from "./textParts";
import { TitlesSection, useRestingTitles } from "./titles/TitlesSection";

/** The fade out, in ms; the fade in is CSS's. Reduce Motion has neither. */
const EXIT_MS = 140;
/** The word's squares, a step over the log's chips' 18. */
const CHIP = 18;

type Direction = ClueSection["direction"];

/** Mounted while open and through its exit; `shown` turns on a frame after mount, so the fade
 * runs both ways and a reversal mid-way retargets instead of restarting. */
function usePresence(
  open: boolean,
  exitMs: number,
): { mounted: boolean; shown: boolean } {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (open) {
      setMounted(true);
      let id = requestAnimationFrame(() => {
        id = requestAnimationFrame(() => setShown(true));
      });
      return () => cancelAnimationFrame(id);
    }
    setShown(false);
    if (exitMs <= 0) {
      setMounted(false);
      return;
    }
    const t = window.setTimeout(() => setMounted(false), exitMs);
    return () => window.clearTimeout(t);
  }, [open, exitMs]);
  return { mounted, shown };
}

export function CluePage({
  open,
  onClose,
  opener,
}: {
  open: boolean;
  onClose: () => void;
  /** The bar's circle: focus goes back to it on close. */
  opener: RefObject<HTMLButtonElement | null>;
}) {
  return <ClueRows open={open} onClose={onClose} opener={opener} />;
}

/** The list beside the board, standing. */
export function StandingClues() {
  return <ClueRows open onClose={null} opener={null} />;
}

function ClueRows({
  open,
  onClose,
  opener,
}: {
  open: boolean;
  /** Null for a list that stands: it opens and closes nothing, and never takes focus. */
  onClose: (() => void) | null;
  opener: RefObject<HTMLButtonElement | null> | null;
}) {
  const standing = onClose === null;
  const engine = useEngine();
  const snap = useSnap();
  const { acrossClues, downClues } = engine.room.puzzle;
  const sections = useMemo(
    () => clueSections(acrossClues, downClues, engine.rows, engine.log.events),
    [engine, acrossClues, downClues],
  );
  const current = snap.storyKey !== null && engine.story ? snap.storyKey : null;
  const presence = usePresence(open, engine.reduced ? 0 : EXIT_MS);
  const { mounted } = presence;
  const shown = standing || presence.shown;
  const box = useRef<HTMLElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const [inView, setInView] = useState<Direction>("across");
  const titles = useRestingTitles();

  // Open on the word open in Story, else the top; focus moves in.
  useLayoutEffect(() => {
    if (!open || !mounted) return;
    const s = scroll.current;
    const key = firstFocus(sections, current);
    setActive(key);
    if (!s || key === null || standing) return;
    const row = s.querySelector<HTMLElement>(`[data-key="${key}"]`);
    s.scrollTop =
      row && key === current ? row.offsetTop - s.clientHeight / 3 : 0;
    row?.focus({ preventScroll: true });
    // Only as it opens: a word opened later never moves focus.
  }, [open, mounted]);

  // On close, focus goes back to the circle if it was in the page or fell to the document.
  const was = useRef(open);
  useEffect(() => {
    if (was.current && !open) {
      engine.hover(null);
      const a = document.activeElement;
      if (
        a === null ||
        a === document.body ||
        (box.current !== null && box.current.contains(a))
      )
        opener?.current?.focus();
    }
    was.current = open;
  }, [open, engine, opener]);

  // A word opened from anywhere else (the board, the band, the command menu) closes the list, the
  // word already open in Story as well: each opening has parts of its own.
  const opened = engine.story?.parts ?? null;
  const story = useRef(opened);
  useEffect(() => {
    if (open && story.current !== opened) onClose?.();
    story.current = opened;
  }, [open, opened, onClose]);

  // Standing, the list keeps the word open in Story in view.
  useLayoutEffect(() => {
    const s = scroll.current;
    if (!standing || s === null || current === null) return;
    const row = s.querySelector<HTMLElement>(`[data-key="${current}"]`);
    if (row === null) return;
    s.scrollTo({
      top: keepInView({
        top: row.offsetTop,
        height: row.offsetHeight,
        view: s.clientHeight,
        scroll: s.scrollTop,
      }),
      behavior: engine.reduced ? "instant" : "smooth",
    });
    setActive(current);
  }, [standing, current, engine]);

  if (!mounted) return null;

  const rowEls = () => [
    ...(scroll.current?.querySelectorAll<HTMLElement>("[data-key]") ?? []),
  ];
  const onScroll = () => {
    const s = scroll.current;
    const down = s?.querySelector<HTMLElement>('[data-section="down"]');
    if (!s) return;
    setInView(
      down && down.offsetTop - s.scrollTop < s.clientHeight * 0.4
        ? "down"
        : "across",
    );
  };
  const jump = (d: Direction) => {
    const s = scroll.current;
    const head = s?.querySelector<HTMLElement>(`[data-section="${d}"]`);
    if (!s || !head) return;
    s.scrollTop = d === "across" && titles === null ? 0 : head.offsetTop;
    const first = head.nextElementSibling;
    if (first instanceof HTMLElement) first.focus({ preventScroll: true });
  };
  const choose = (row: ClueRow) => {
    chooseClue(engine, row.clue);
    onClose?.();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      if (onClose !== null) onClose();
      else if (engine.story) engine.closeWord();
      return;
    }
    const rows = rowEls();
    const to = stepRow(
      e.key,
      rows.indexOf(document.activeElement as HTMLElement),
      rows.length,
    );
    if (to === null) return;
    e.preventDefault();
    rows[to]?.focus();
    rows[to]?.scrollIntoView({ block: "nearest" });
  };

  return (
    <section
      ref={box}
      id={standing ? undefined : "ec-cluepage"}
      className="ec-cluepage"
      aria-label={Copy.solve.clueList.title}
      data-own-keys=""
      data-shown={shown ? "" : undefined}
      data-standing={standing ? "" : undefined}
      onKeyDown={onKeyDown}
    >
      <header className="ec-header ec-cluehead">
        <span className="ec-dirs">
          {sections.map(({ direction }) => (
            <button
              key={direction}
              type="button"
              className="ec-dir eg-caps"
              aria-pressed={inView === direction}
              onClick={() => jump(direction)}
            >
              {Copy.solve.direction.name({ direction })}
            </button>
          ))}
        </span>
        {onClose !== null && (
          <button
            type="button"
            className="ec-key ec-pageclose"
            aria-label={Copy.endgame.clues.close}
            onClick={onClose}
          >
            <Cross2Icon aria-hidden />
          </button>
        )}
      </header>
      <span className="ec-margin ec-cluemargin" aria-hidden />
      <div ref={scroll} className="ec-cluescroll" onScroll={onScroll}>
        {titles !== null && (
          <TitlesSection
            credits={titles.credits}
            onPlay={() => {
              onClose?.();
              titles.play();
            }}
          />
        )}
        {sections.map(({ direction, rows }) => (
          <Fragment key={direction}>
            <div className="ec-cluesec" data-section={direction} aria-hidden />
            {rows.map((row) => (
              <button
                key={row.key}
                type="button"
                className="ec-row ec-clue"
                data-key={row.key}
                tabIndex={row.key === active ? 0 : -1}
                aria-current={row.key === current ? "true" : undefined}
                aria-label={row.spoken}
                onClick={() => choose(row)}
                // The board outlines the word, and any word its clue names. The band is left
                // alone: the row already sets the clue.
                onPointerEnter={() => engine.hover(row.lit, null)}
                onPointerLeave={() => engine.hover(null)}
                onFocus={() => {
                  setActive(row.key);
                  engine.hover(row.lit, null);
                }}
              >
                <span className="ec-time eg-digits">{row.time}</span>
                <span className="ec-body ec-cluebody">
                  <span className="ec-clueline">
                    <span className="ec-tag eg-digits">{row.tag}</span>
                    <span className="ec-cluetext">
                      <ClueText clue={row.clue} />
                    </span>
                  </span>
                  {row.word && (
                    <span className="ec-clueword">
                      <Chips word={row.word} side={CHIP} />
                      {row.wrong && (
                        <span className="ec-cluewrong">{row.wrong}</span>
                      )}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </Fragment>
        ))}
      </div>
    </section>
  );
}
