// The column: the clue rail's cell, now the endgame's. Paper (the log of moments) and Story (one
// word) are this one column in this one frame (columnGeometry.ts): the header line, the margin
// rule, the tick, the time column, the row pitch, the slot over the page and the foot are the
// column's own, and only what they hold changes when a word opens.
//
//   header   Story's ‹ 6 Down › pager, hung so the name keeps the rows' x, and its ×; Paper sets
//            none (its name is spoken only), so its rows run to the column's top
//   clues    the clue list, a third page over the other two while it is up (CluePage.tsx)
//   slot     over the top of the page: Paper's caption while one is up (on a phone, a one-line
//            strip under the board); Story's clue and times
//   page     rows under the line, the row on the line in full ink: moments, or one word's goes
//   tail     what follows the log's last row, on the same page: what everyone was like, then the next
//            puzzle (Tail.tsx). At rest on the finish the last row stands near the top, over them
//   tick     a short ink stroke out of the column's edge at the line, and at the last row where it rises
//   foot     the react circle, the capsule and the clue list (EndgameBar.tsx)
//
// The list form sets its rows in the same frame (EndgameList.tsx); the rest form leaves it empty.
import { Copy } from "@crossy/copy/web";
import type { CSSProperties, ReactNode, RefObject } from "react";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  Cross2Icon,
} from "@radix-ui/react-icons";
import { stampSpoken, stampText } from "./clock";
import { captionLines, captionStep, stripFit, stripHeight } from "./captionFit";
import type { Puzzle } from "../domain/types";
import { ClueText } from "../ui/ClueText";
import { columnGeometry } from "./columnGeometry";
import type { ColumnGeometry } from "./columnGeometry";
import { CluePage, StandingClues } from "./CluePage";
import { EndgameBar } from "./EndgameBar";
import { ListPage } from "./EndgameList";
import type { EndgameForm } from "./roomBits";
import { isClearTap, isDrag, spokenRows, wordAt } from "./logTouch";
import type { SpokenRow } from "./logTouch";
import type { LogRow } from "./logRows";
import { wordKey } from "./logRows";
import { pageFrom } from "./pager";
import { usePersonalities } from "./personalities/usePersonalities";
import type { RenderedPick } from "./sentences";
import type { EndgamePlayer, Frame as PlayFrame, StoryParts } from "./player";
import { useEngine, useFrame, useMaybeEngine, useSnap } from "./playerContext";
import { useRoomBits } from "./roomBits";
import { MomentLift } from "./MomentLift";
import { reactionMarks } from "./reactionMarks";
import type { RowMark } from "./reactionMarks";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { usePageQuiet } from "./pageQuiet";
import { inkAt } from "./goRows";
import { useWordAction } from "./wordAction";
import { useWordFold } from "./wordFold";
import { Tail, useKeptHeight, useTailScroll } from "./Tail";
import type { Risen, TailApi } from "./Tail";
import type { WordFold } from "./wordFold";
import { StoryScroll } from "./storyScroll";
import {
  Chips,
  ClueTitle,
  Said,
  Squares,
  digits,
  label,
  tag,
} from "./textParts";
import type { ClueRef, WirePick } from "./wire";
import { storyCounts, storyTimes } from "./storyLines";
import { STORY } from "./wordStory";
import type { StoryRow } from "./wordStory";

/** Ink off the line: a row reads in full only on the line (Paper's rule, Story's too). */
const FADE_PX = 40;
/** A still press held this long during play plays at twice the speed until it lifts. */
const HOLD_MS = 250;
/** A row a caption is saying, and how far it is up: the row steps back by as much, so the same
 * words are never set twice at once. */
interface SaidRow {
  readonly row: number;
  readonly up: number;
}

/** A column's own geometry, measured, and as the variables its rows and header read. `phone` is the
 * tighter set of margins, which a narrow column on a desk takes as well. */
export function useColumn(phone: boolean): {
  box: RefObject<HTMLDivElement | null>;
  g: ColumnGeometry;
  vars: CSSProperties;
} {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 600, height: 700 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () =>
      setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const g = useMemo(() => columnGeometry(size, phone), [size, phone]);
  const vars = {
    "--c-header": `${g.header.height}px`,
    "--c-baseline": `${g.header.baseline}px`,
    "--c-tick": `${g.tick.width}px`,
    "--c-time-l": `${g.time.left}px`,
    "--c-time-w": `${g.time.right - g.time.left}px`,
    "--c-margin": `${g.margin}px`,
    "--c-content": `${g.content}px`,
    "--c-inset": `${g.inset}px`,
    "--c-pitch": `${g.pitch}px`,
    "--c-line": `${g.line}px`,
    "--c-caption-top": `${g.caption.top}px`,
    "--c-caption": `${g.caption.height}px`,
    "--c-foot": `${g.foot}px`,
  } as CSSProperties;
  return { box, g, vars };
}

/** The board's other side in a wide window: every clue, standing, from the finish on. */
export function EndgameSide() {
  const { box, vars } = useColumn(true);
  return (
    <div
      ref={box}
      className="er-side"
      data-part="clue-list"
      data-place="spare"
      style={vars}
    >
      <StandingClues />
    </div>
  );
}

/** The same side where the room has no play to show (the list, the rest): the clues as they are, to
 * read against the finished board. */
export function PlainSide({ puzzle }: { puzzle: Puzzle }) {
  return (
    <div
      className="er-side er-plain"
      data-part="clue-list"
      data-place="spare"
      role="region"
      tabIndex={0}
      aria-label={Copy.solve.clueList.title}
    >
      {(["across", "down"] as const).map((direction) => (
        <section key={direction}>
          <h2 className="eg-caps">
            {Copy.solve.direction.name({ direction })}
          </h2>
          <ul>
            {puzzle[`${direction}Clues`].map((clue) => (
              <li key={clue.number}>
                <span className="eg-digits">{clue.number}</span>
                <span>
                  <ClueText clue={clue} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function EndgameColumn({
  form,
  desktop,
  picks,
  chosen,
  onChoose,
  fading,
  cluesOpen,
  onClues,
  onCloseClues,
  head = null,
  next = null,
}: {
  form: EndgameForm;
  desktop: boolean;
  /** The picks, in the list form. */
  picks: readonly WirePick[] | null;
  /** The list form's chosen moment, or -1 for the finished board. */
  chosen: number;
  onChoose: (index: number) => void;
  fading: boolean;
  /** The clue list is up, a page of the column. */
  cluesOpen: boolean;
  /** Open or close the clue list, from the bar. */
  onClues: () => void;
  onCloseClues: () => void;
  /** On a phone, the titles' credits row at the column's top (titles/Marquee.tsx), while the
   * room rests on its finished board: playing, a moment or a word takes the place back. */
  head?: ReactNode;
  /** What comes after this puzzle: the last thing on the log's page. */
  next?: ReactNode;
}) {
  const engine = useMaybeEngine();
  const { box, g, vars } = useColumn(!desktop);
  // The titles' row stands over the list's top whatever it is on, once the list goes on past its end.
  const people = usePersonalities();
  const [headEl, setHeadEl] = useState<HTMLElement | null>(null);
  const headHeight = useKeptHeight(headEl, head !== null);
  return (
    <div
      className="er-column"
      data-part="clues"
      data-place="story"
      data-fading={fading ? "" : undefined}
      style={vars}
    >
      <div ref={box} className="er-column-page">
        <div className="ec-col">
          {form === "play" && engine ? (
            <Frame
              g={g}
              desktop={desktop}
              cluesOpen={cluesOpen}
              onClues={onClues}
              onCloseClues={onCloseClues}
              head={headHeight}
              next={next}
            />
          ) : form === "list" && picks !== null ? (
            <ListPage
              g={g}
              head={headHeight}
              picks={picks}
              chosen={chosen}
              onChoose={onChoose}
              next={next}
            />
          ) : form === "rest" && next !== null ? (
            <div className="ec-page ec-list">
              <Tail next={next} />
            </div>
          ) : form === "loading" ? (
            // The log on its way: named for a screen reader, nothing set in type.
            <div
              role="group"
              aria-label={Copy.endgame.log.name}
              aria-busy="true"
            />
          ) : null}
        </div>
        {head !== null && (
          <Resting
            className="ec-marquee"
            box={setHeadEl}
            shown={
              !cluesOpen &&
              (form === "list"
                ? chosen === -1 || people !== null
                : form === "play")
            }
          >
            {head}
          </Resting>
        )}
      </div>
    </div>
  );
}

/** A phone's place in the column that is there only while the room rests on its finished board: playing,
 * a moment or a word takes it back. */
function Resting({
  className,
  shown,
  box,
  children,
}: {
  className: string;
  shown: boolean;
  box: (el: HTMLElement | null) => void;
  children: ReactNode;
}) {
  const engine = useMaybeEngine();
  return !shown ? null : engine ? (
    <EngineResting className={className} box={box}>
      {children}
    </EngineResting>
  ) : (
    <div ref={box} className={className}>
      {children}
    </div>
  );
}

function EngineResting({
  className,
  box,
  children,
}: {
  className: string;
  box: (el: HTMLElement | null) => void;
  children: ReactNode;
}) {
  const snap = useSnap();
  const resting = !snap.playing && snap.storyKey === null && snap.pill === null;
  return resting ? (
    <div ref={box} className={className}>
      {children}
    </div>
  ) : null;
}

function Frame({
  g,
  desktop,
  cluesOpen,
  onClues,
  onCloseClues,
  head,
  next,
}: {
  g: ColumnGeometry;
  desktop: boolean;
  cluesOpen: boolean;
  onClues: () => void;
  onCloseClues: () => void;
  /** The titles' row's height at a phone column's top, kept while it is away, or 0. */
  head: RefObject<number>;
  next: ReactNode;
}) {
  const tick = useRef<HTMLSpanElement>(null);
  const risen = useRef(0);
  const snap = useSnap();
  const engine = useEngine();
  const story = snap.storyKey !== null ? engine.story?.parts : null;
  const cluesKey = useRef<HTMLButtonElement>(null);
  // While a TV plays the room, the TV tells each moment big: here it is one line, even on a desktop.
  const quiet = usePageQuiet();
  const strip = !desktop || quiet;
  // The word is up on a TV: the column keeps only its controls (wordFold.ts).
  const fold = useWordFold();
  const folded = story ? fold : null;
  const restKey = folded === null || !story ? null : wordKey(story.word);
  // This screen's own replay of the word folds away with its page: the word rests whole.
  useEffect(() => {
    if (restKey === null) return;
    const parts = engine.story?.parts;
    if (parts) engine.storyScrub(parts.count);
  }, [engine, restKey]);
  // A phone's moments stand shorter: a glance under the board (ENDGAME-SURFACE.md 2.8).
  useEffect(() => engine.setPhone(!desktop), [engine, desktop]);
  return (
    <>
      <span
        className="ec-margin"
        data-paper={story ? undefined : ""}
        aria-hidden
      />
      {story && folded !== null ? (
        <FoldPage parts={story} under={cluesOpen} />
      ) : story ? (
        <StoryPage
          key={wordKey(story.word)}
          parts={story}
          g={g}
          under={cluesOpen}
        />
      ) : (
        <PaperPage
          g={g}
          desktop={!strip}
          quiet={quiet}
          under={cluesOpen}
          head={head}
          next={next}
          tick={tick}
          risen={risen}
        />
      )}
      <span
        key={story ? "story" : "paper"}
        ref={tick}
        className="ec-tick"
        aria-hidden
      />
      {/* A phone's moment: a strip over the column's top, the margin rule under it. */}
      {!story && strip && <PaperSlot g={g} desktop={false} risen={risen} />}
      {/* At rest on a moment, the word it names, for whatever fills the word action (Show on TV). */}
      {!story && <MomentLift desktop={!strip} />}
      {story ? (
        <StoryHead parts={story} under={cluesOpen} fold={folded} />
      ) : (
        <PaperStamp />
      )}
      <CluePage open={cluesOpen} onClose={onCloseClues} opener={cluesKey} />
      <div className="ec-foot">
        <EndgameBar
          cluesOpen={cluesOpen}
          cluesKey={cluesKey}
          onClues={onClues}
          fold={folded}
        />
      </div>
    </>
  );
}

// ---- The header line ------------------------------------------------------------------------

/** Paper sets no header: its name is spoken (the log's aria-label), never set in type, so its rows
 * run to the column's top. Only the stamp, while a quiet stretch is skipped, stands where Story
 * keeps its close. */
function PaperStamp() {
  const stampRef = useRef<HTMLSpanElement>(null);
  useFrame((f) => {
    const el = stampRef.current;
    if (!el) return;
    if (f.stamp) {
      const age = f.stamp.age;
      const life = 1.2;
      const out =
        age > life * 0.75 ? 1 - (age - life * 0.75) / (life * 0.25) : 1;
      const press = Math.min(1, age / 0.12);
      el.style.opacity = String(Math.max(0, out));
      el.style.transform = `scale(${(1.08 - 0.08 * press).toFixed(3)})`;
      const text = stampText(f.stamp.seconds);
      if (el.textContent !== text) {
        el.textContent = text;
        el.setAttribute("aria-label", stampSpoken(f.stamp.seconds));
      }
    } else if (el.style.opacity !== "0") el.style.opacity = "0";
  });
  return (
    <span
      ref={stampRef}
      className="ec-stamp eg-digits"
      style={{ opacity: 0 }}
      role="status"
    />
  );
}

/** The word's page while it is up on a TV: the clue and its times where Story sets them, and no
 * rows. Who is showing it is the band's line, just above; the page does not repeat it. */
function FoldPage({ parts, under }: { parts: StoryParts; under: boolean }) {
  return (
    <div
      className="ec-page"
      data-story=""
      data-fold=""
      data-part="word-fold"
      inert={under}
    >
      <StoryClue parts={parts} />
    </div>
  );
}

/** Story's clue, the title, and the word's times under it, over the top of the page. */
function StoryClue({ parts }: { parts: StoryParts }) {
  return (
    <div className="ec-slot ec-slot-story">
      <ClueTitle word={parts.word} />
      <p className="ec-times">
        {storyTimes(parts).map((t, i) => (
          <span key={i}>
            {i > 0 && " · "}
            <span className="ec-nowrap">{t}</span>
          </span>
        ))}
      </p>
    </div>
  );
}

function StoryHead({
  parts,
  under,
  fold,
}: {
  parts: StoryParts;
  under: boolean;
  /** Up on a TV: the pager sends the next word up, and the close steps aside for the TV's. */
  fold: WordFold | null;
}) {
  const engine = useEngine();
  const page = (delta: number) =>
    fold === null ? engine.moveWord(delta) : fold.page(delta);
  const w = parts.word;
  const prev = pageFrom(engine.pager, w, -1);
  const next = pageFrom(engine.pager, w, 1);
  const action = useWordAction();
  return (
    <header className="ec-header" data-story="" inert={under}>
      <button
        type="button"
        className="ec-key ec-prev"
        aria-label={
          prev ? Copy.endgame.word.previous({ label: label(prev) }) : undefined
        }
        onClick={() => page(-1)}
      >
        <ChevronLeftIcon aria-hidden />
      </button>
      <span className="ec-pager">
        {/* The clue under it is the heading; the pager names the word. */}
        <span className="ec-label eg-caps">{label(w)}</span>
        <button
          type="button"
          className="ec-key ec-next"
          aria-label={
            next ? Copy.endgame.word.next({ label: label(next) }) : undefined
          }
          onClick={() => page(1)}
        >
          <ChevronRightIcon aria-hidden />
        </button>
      </span>
      {action !== null && <span className="ec-action">{action(w)}</span>}
      {fold === null && (
        <button
          type="button"
          className="ec-key ec-close"
          aria-label={Copy.endgame.word.close({ label: label(w) })}
          onClick={() => engine.closeWord()}
        >
          <Cross2Icon aria-hidden />
        </button>
      )}
    </header>
  );
}

// ---- The page: rows under the line ------------------------------------------------------------

function centreAt(centres: readonly number[], y: number): number {
  const n = centres.length;
  if (n === 0) return 0;
  const first = centres[0] as number;
  if (y <= 0) return first + y * ((centres[1] ?? first + 52) - first);
  if (y >= n - 1) return centres[n - 1] as number;
  const i = Math.floor(y);
  const a = centres[i] as number;
  return a + ((centres[i + 1] as number) - a) * (y - i);
}

/** The page takes every wheel over it and gives none on: the log moves itself (Paper drags it,
 * Story's page glides on its own), so a wheel left unconsumed would go to the page above it, and
 * in Chrome on a Mac to the root's elastic overscroll, which drags the whole room even where
 * nothing scrolls. React listens for wheels passively and cannot prevent one, so this is a
 * native listener. A pinch (a wheel with ctrl) stays the browser's zoom. */
function useOwnWheel(
  page: React.RefObject<HTMLDivElement | null>,
  onWheel?: (ev: WheelEvent) => void,
) {
  const handler = useRef(onWheel);
  handler.current = onWheel;
  useEffect(() => {
    const el = page.current;
    if (!el) return;
    const take = (ev: WheelEvent) => {
      if (ev.ctrlKey) return;
      ev.preventDefault();
      handler.current?.(ev);
    };
    el.addEventListener("wheel", take, { passive: false });
    return () => el.removeEventListener("wheel", take);
  }, [page]);
}

/** The rows' track: measured once a layout, then moved per frame so row `y` (in row units) sits
 * on the line, each row inked by its distance from it. `top` is the page's top in the column:
 * Paper's is the column's own, Story's the header's foot. */
function useTrack(
  content: React.RefObject<HTMLDivElement | null>,
  g: ColumnGeometry,
  top: number,
  /** `raise` is how far above the line row `y` stands: the last row, at rest (Tail.tsx). */
  place: (
    f: PlayFrame,
    e: EndgamePlayer,
  ) => { y: number; said: SaidRow | null; raise?: number },
  deps: readonly unknown[],
): React.RefObject<number[]> {
  const centres = useRef<number[]>([]);
  const kids = useRef<HTMLElement[]>([]);
  const inks = useRef<number[]>([]);
  useLayoutEffect(() => {
    const el = content.current;
    if (!el) return;
    const measure = () => {
      const all = [...el.querySelectorAll<HTMLElement>(".ec-row")];
      kids.current = all;
      // A row sits on its centre; a sentence with its first line on the line.
      centres.current = all.map((k) =>
        k.dataset["anchor"] === "first"
          ? k.offsetTop + 23
          : k.offsetTop + k.offsetHeight / 2,
      );
      inks.current = all.map(() => -1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // The caller's rows, re-measured when they change.
  }, deps);
  const lineInPage = g.line - top;
  useFrame((f, e) => {
    const el = content.current;
    if (!el) return;
    const { y, said, raise = 0 } = place(f, e);
    const at = centreAt(centres.current, y);
    el.style.transform = `translate3d(0, ${(lineInPage - at - raise).toFixed(2)}px, 0)`;
    const list = kids.current;
    for (let i = 0; i < list.length; i++) {
      let ink = inkAt((centres.current[i] as number) - at, FADE_PX);
      // A caption's own row steps back while the caption says it, and comes back as it fades.
      if (said !== null && said.row === i) ink *= 1 - said.up;
      if (Math.abs((inks.current[i] as number) - ink) > 0.01) {
        (list[i] as HTMLElement).style.opacity = ink.toFixed(3);
        inks.current[i] = ink;
      }
    }
  });
  return centres;
}

const paperTime = (row: LogRow) =>
  digits(row.kind === "pick" ? row.pick.pick.atSeconds : row.t);

/** One row of the log. Every row is one element a screen reader reaches, in order, and none is
 * a tab stop: the log moves with Down, Up and Enter (ENDGAME-SURFACE.md section 3). A word row's
 * first word speaks for the row; each further word is a button of its own. A sentence row and
 * the end row are buttons that read their time and sentence. What a pointer does on a row is
 * the page's to decide (`PaperPage`); a click here acts only with no pointer behind it. */
const PaperRow = memo(function PaperRow({
  row,
  index,
  said,
  onKey,
  mark,
}: {
  row: LogRow;
  index: number;
  said: SpokenRow | undefined;
  /** A click with no pointer behind it: the keyboard or a screen reader. */
  onKey: (index: number, word: string | null) => void;
  /** Reduced motion's stand-in for the reactions the replay draws here (D34). */
  mark: RowMark | undefined;
}) {
  const keyed = (word: string | null) => (e: React.MouseEvent) => {
    if (e.detail === 0) onKey(index, word);
  };
  const reacted =
    mark === undefined ? null : (
      <span
        className="ec-react"
        role="img"
        aria-label={Copy.endgame.log.reactions({ count: mark.count })}
      >
        {mark.emojis.join("")}
      </span>
    );
  if (row.kind === "word")
    return (
      <div
        className="ec-row"
        data-kind="word"
        data-row={index}
        data-anchor="centre"
      >
        <span className="ec-time eg-digits" aria-hidden>
          {paperTime(row)}
        </span>
        <div className="ec-body">
          <div className="ec-words">
            {row.words.map((w, i) => (
              <button
                key={wordKey(w.clue)}
                type="button"
                tabIndex={-1}
                className="ec-word"
                data-word={wordKey(w.clue)}
                disabled={w.cells.length === 0}
                // The first word speaks for the row: every clue in it, and it opens the first.
                aria-label={
                  said?.kind !== "word"
                    ? undefined
                    : i === 0
                      ? said.label
                      : said.more[i - 1]?.label
                }
                onClick={keyed(wordKey(w.clue))}
              >
                <span className="ec-tag eg-digits">{tag(w.clue)}</span>
                <Chips word={w} side={18} />
              </button>
            ))}
          </div>
        </div>
        {reacted}
      </div>
    );
  return (
    <button
      type="button"
      tabIndex={-1}
      className="ec-row"
      data-kind={row.kind}
      data-row={index}
      data-anchor={row.kind === "pick" ? "first" : "centre"}
      aria-label={said?.label}
      onClick={keyed(null)}
    >
      <span className="ec-time eg-digits">{paperTime(row)}</span>
      <span className="ec-body">
        {row.kind === "pick" ? (
          <Said pick={row.pick} />
        ) : (
          <span className="eg-caps">{Copy.endgame.log.finished}</span>
        )}
      </span>
      {reacted}
    </button>
  );
});

type RowTarget =
  | { kind: "open"; row: number; word: ClueRef; cells: number[] }
  | { kind: "glide"; row: number; cells: number[] };

/** What a click on a log row does, and so what hovering it previews (ENDGAME-SURFACE.md section
 * 2.4). A word row is one target: a click anywhere on it, its time and gaps included, opens the
 * word drawn nearest, the tapped line first (logTouch.ts `wordAt`). Any other row glides to the
 * line and lights its squares. */
function rowTarget(
  engine: EndgamePlayer,
  content: HTMLElement | null,
  x: number,
  y: number,
): RowTarget | null {
  const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>(".ec-row");
  if (!hit || !content?.contains(hit)) return null;
  const row = Number(hit.dataset["row"]);
  const r = engine.rows[row];
  if (!r) return null;
  if (r.kind === "word") {
    const buttons = [
      ...hit.querySelectorAll<HTMLButtonElement>("[data-word]"),
    ].filter((b) => !b.disabled);
    const near = wordAt(
      { x, y },
      buttons.map((b) => b.getBoundingClientRect()),
    );
    const key = near === null ? undefined : buttons[near]?.dataset["word"];
    const word = key === undefined ? undefined : engine.wordIndex.get(key);
    if (!word) return null;
    return { kind: "open", row, word, cells: [...word.cells] };
  }
  return { kind: "glide", row, cells: engine.litCells(row) };
}

function PaperPage({
  g,
  desktop,
  quiet,
  under,
  head,
  next,
  tick,
  risen,
}: {
  g: ColumnGeometry;
  head: RefObject<number>;
  next: ReactNode;
  tick: RefObject<HTMLSpanElement | null>;
  risen: Risen;
  /** Moments are told in the desktop's caption room over the page, not the strip. */
  desktop: boolean;
  /** A TV plays the room: the log steps away, so the page is the board, the strip and the bar. */
  quiet: boolean;
  /** The clue list is up over it: out of reach. */
  under: boolean;
}) {
  const engine = useEngine();
  const content = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const tail = useRef<HTMLDivElement>(null);
  const resting = useSnap().atRestOnFinish;
  const spoken = useMemo(() => spokenRows(engine.rows), [engine]);
  // The keyboard and a screen reader act on the control they used: a word opens, a moment
  // lands under the line at once, as a key does.
  const onKey = useMemo(
    () => (index: number, word: string | null) => {
      const w = word === null ? undefined : engine.wordIndex.get(word);
      if (w) engine.openWord(w);
      else engine.browse(index, false);
    },
    [engine],
  );
  // Under reduced motion the replay draws no stickers, and each row the room reacted on wears a
  // quiet mark instead (D34).
  const systemReduced = useReducedMotion();
  const reduced = engine.reducedOverride ?? systemReduced;
  const marks = useMemo(
    () =>
      reduced && engine.room.reactions !== undefined
        ? reactionMarks(engine.rows, engine.room.reactions, engine.log.count)
        : null,
    [engine, reduced],
  );
  const rows = useMemo(
    () =>
      engine.rows.map((row, i) => (
        <PaperRow
          key={i}
          row={row}
          index={i}
          said={spoken[i]}
          onKey={onKey}
          mark={marks?.get(i)}
        />
      )),
    [engine, spoken, onKey, marks],
  );
  const scroll = useRef<TailApi>(null);
  const centres = useTrack(
    content,
    g,
    0,
    (f) => {
      const raise = scroll.current?.raise(f.y, f) ?? 0;
      return {
        y: f.y,
        // The last caption steps down as the finish rises to where it stands.
        said: f.caption
          ? {
              row: f.caption.row,
              up: smooth(f.caption.opacity) * (1 - risen.current),
            }
          : null,
        raise,
      };
    },
    [rows, g],
  );
  const to = useTailScroll({
    g,
    head,
    page,
    content,
    tail,
    tick,
    centres,
    risen,
  });
  scroll.current = to;

  // The log takes one gesture (section 2.4): a drag moves it wherever it starts, a still press
  // during play plays at twice the speed while it lasts, and only a clear tap acts (logTouch.ts).
  const gesture = useRef<{
    id: number;
    pointer: string;
    x: number;
    y: number;
    /** Where the page was, in pixels, and how fast the finger is moving. */
    at: number;
    v: number;
    lastY: number;
    lastT: number;
    /** Down on what follows the log, whose own controls take a press. */
    after: boolean;
    t: number;
    farthest: number;
    drag: boolean;
    held: boolean;
    timer: number;
  } | null>(null);
  const dragged = useRef(false);
  const wheelTimer = useRef(0);
  useEffect(
    () => () => {
      window.clearTimeout(wheelTimer.current);
      window.clearTimeout(gesture.current?.timer);
    },
    [],
  );
  useOwnWheel(page, (ev) => {
    // A wheel that counts in lines or pages, and not in pixels.
    const unit = ev.deltaMode === 0 ? 1 : ev.deltaMode === 1 ? 16 : g.line;
    to.wheel(ev.deltaY * unit);
    window.clearTimeout(wheelTimer.current);
    wheelTimer.current = window.setTimeout(() => engine.release(), 140);
  });
  const onPointerDown = (ev: React.PointerEvent) => {
    dragged.current = false;
    if (ev.button !== 0) return;
    const after = tail.current?.contains(ev.target as Node) === true;
    const p = {
      id: ev.pointerId,
      pointer: ev.pointerType,
      x: ev.clientX,
      y: ev.clientY,
      at: to.at(),
      v: 0,
      lastY: ev.clientY,
      lastT: performance.now(),
      after,
      t: performance.now(),
      farthest: 0,
      drag: false,
      held: false,
      timer: 0,
    };
    p.timer = window.setTimeout(() => {
      if (!p.drag && engine.snapPlaying()) {
        p.held = true;
        engine.boost(true);
      }
    }, HOLD_MS);
    gesture.current = p;
    // What follows the log has buttons of its own: the page takes a press on one once it is a drag.
    if (!after)
      (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
  };
  const onPointerMove = (ev: React.PointerEvent) => {
    const p = gesture.current;
    if (p && p.id === ev.pointerId && ev.buttons === 0)
      // It came up where the page could not hear.
      gesture.current = null;
    else if (p && p.id === ev.pointerId) {
      const dy = ev.clientY - p.y;
      p.farthest = Math.max(p.farthest, Math.hypot(ev.clientX - p.x, dy));
      if (!p.drag && isDrag(p.farthest)) {
        p.drag = true;
        window.clearTimeout(p.timer);
        if (p.held) engine.boost(false);
        p.held = false;
        engine.hover(null);
        dragged.current = true;
        // From here, so nothing jumps by the pixels that made it a drag.
        p.at = to.at() + dy;
        (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
      }
      if (p.drag) {
        const t = performance.now();
        const ms = t - p.lastT;
        if (ms > 0) p.v = p.v * 0.4 + ((p.lastY - ev.clientY) / ms) * 0.6;
        p.lastY = ev.clientY;
        p.lastT = t;
        to.drag(p.at - dy);
      }
      return;
    }
    if (ev.pointerType === "mouse") {
      const t = engine.snapPlaying()
        ? null
        : rowTarget(engine, content.current, ev.clientX, ev.clientY);
      engine.hover(t?.cells ?? null, t?.kind === "open" ? t.word : null);
    }
  };
  const onPointerUp = (ev: React.PointerEvent, cancel: boolean) => {
    const p = gesture.current;
    if (!p || p.id !== ev.pointerId) return;
    window.clearTimeout(p.timer);
    gesture.current = null;
    if (p.held) return engine.boost(false);
    if (p.drag) return to.let(performance.now() - p.lastT > 60 ? 0 : p.v);
    if (p.after) return;
    const travel = Math.hypot(ev.clientX - p.x, ev.clientY - p.y);
    const press = {
      pointer: p.pointer,
      travel,
      farthest: Math.max(p.farthest, travel),
      ms: performance.now() - p.t,
    };
    if (cancel || !isClearTap(press)) return;
    const t = rowTarget(engine, content.current, ev.clientX, ev.clientY);
    if (t?.kind === "open") {
      const word = engine.wordIndex.get(wordKey(t.word));
      if (word) engine.openWord(word);
      return;
    }
    // What follows the finish is not pressed from anywhere else: the press goes there first.
    const box = tail.current?.getBoundingClientRect();
    const end = engine.rows.length - 1;
    const row = t?.row ?? (box && ev.clientY > box.top ? end : null);
    if (row === null) return;
    if (row === end && engine.atRestOnFinish()) to.home();
    else engine.browse(row, true);
  };

  return (
    <div
      ref={page}
      className="ec-page ec-paper"
      data-quiet={quiet ? "" : undefined}
      inert={under}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => onPointerUp(e, false)}
      onPointerCancel={(e) => onPointerUp(e, true)}
      onPointerLeave={() => engine.hover(null)}
      // A drag that began on a button is no press of it.
      onClickCapture={(e) => {
        if (dragged.current && e.detail > 0) e.stopPropagation();
      }}
      // A pointer leaves no focus on a row: Space still plays, and Down and Up still move.
      onMouseDown={(e) => {
        if ((e.target as Element).closest(".ec-row button, button.ec-row"))
          e.preventDefault();
      }}
    >
      <div ref={content} className="ec-rows">
        <span className="ec-rule" aria-hidden />
        <div className="ec-log" role="group" aria-label={Copy.endgame.log.name}>
          {rows}
        </div>
        <Tail ref={tail} next={next} away={!resting} />
      </div>
      {desktop && <PaperSlot g={g} desktop risen={risen} />}
      <Announcer />
    </div>
  );
}

/** Stepping announces the moment it lands on, politely: a pick's sentence, or the finished
 * board. While play runs nothing is announced (ENDGAME-SURFACE.md section 3). */
function Announcer() {
  const engine = useEngine();
  const snap = useSnap();
  const ref = useRef<HTMLDivElement>(null);
  // The room opens at rest on the finished board, which needs no saying.
  const said = useRef(engine.rows.length - 1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (snap.playing) {
      said.current = -1;
      return;
    }
    const row = engine.rows[snap.lit];
    if (snap.lit < 0 || snap.lit === said.current || !row) return;
    said.current = snap.lit;
    if (row.kind === "pick") el.textContent = row.pick.text;
    else if (row.kind === "end") el.textContent = Copy.endgame.log.finished;
  }, [engine, snap.playing, snap.lit]);
  return <div className="sr-only" aria-live="polite" ref={ref} />;
}

/** A sentence fades by smoothstep, and does not move as it goes. */
const smooth = (o: number) => o * o * (3 - 2 * o);

/** The moment up: its words as play stands (a count ticking while it happens, player.ts
 * `toldText`), set again only when they change, and the same moment as it was sent, which a
 * strip sizes its line for. One at a time. */
function useTold(
  fade: React.RefObject<HTMLElement | null>,
  risen: Risen,
): {
  told: RenderedPick | null;
  sent: RenderedPick | null;
} {
  const engine = useEngine();
  const [told, setTold] = useState<RenderedPick | null>(null);
  const [sent, setSent] = useState<RenderedPick | null>(null);
  const last = useRef<RenderedPick | null>(null);
  const lastSent = useRef<RenderedPick | null>(null);
  useFrame((f) => {
    const c = f.caption;
    if (fade.current)
      fade.current.style.opacity = c
        ? (smooth(c.opacity) * (1 - risen.current)).toFixed(3)
        : "0";
    const next = c ? engine.toldText(c.row, f.pos) : null;
    if (next !== last.current) {
      last.current = next;
      setTold(next);
    }
    const row = c ? engine.rows[c.row] : undefined;
    const whole = row?.kind === "pick" ? row.pick : null;
    if (whole !== lastSent.current) {
      lastSent.current = whole;
      setSent(whole);
    }
  });
  return { told, sent };
}

/** The slot over the top of the page: one moment at a time (ENDGAME-SURFACE.md 2.8). On a desktop
 * the caption room, a fixed height (columnGeometry.ts), the page under it giving way. On a phone a
 * one-line strip under the board; the page under it does not clear. */
function PaperSlot({
  g,
  desktop,
  risen,
}: {
  g: ColumnGeometry;
  desktop: boolean;
  risen: Risen;
}) {
  const snap = useSnap();
  const ground = useRef<HTMLDivElement>(null);
  const { told, sent } = useTold(ground, risen);
  // A new moment arrives; a count ticking in it does not.
  const key = snap.captionIndex;
  return (
    <div
      ref={ground}
      className={desktop ? "ec-slot ec-captions" : "ec-strip"}
      aria-live="off"
      style={{ opacity: 0 }}
    >
      {told !== null &&
        (desktop ? (
          <CaptionRoom
            key={key}
            pick={told}
            room={g.caption.height}
            register={() => {}}
          />
        ) : (
          <Strip
            key={key}
            pick={told}
            sent={sent ?? told}
            register={() => {}}
          />
        ))}
    </div>
  );
}

/** A desktop's caption, with the whole caption room at the room's one type size (captionFit.ts
 * `captionStep`): chosen from the room's height, never from the caption. A caption that does not
 * fit whole sets its headline alone (the log's row keeps the rest); one that still does not fit
 * is clipped with a fade. Fitted as it arrives and as its sentences change, never per tick. */
export function CaptionRoom({
  pick,
  room,
  register,
}: {
  pick: RenderedPick;
  room: number;
  register: (el: HTMLDivElement | null) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const step = captionStep(room, true);
  const lines = captionLines(room, true);
  const sentences = pick.pick.sentences.length;
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    box.removeAttribute("data-clipped");
    box.removeAttribute("data-headline");
    if (box.scrollHeight <= room + 0.5) return;
    box.setAttribute("data-headline", "");
    if (box.scrollHeight <= room + 0.5) return;
    // The last resort: a one-line room keeps the headline on its line and fades its end, a taller
    // one its foot.
    box.setAttribute("data-clipped", lines <= 1 ? "line" : "block");
  }, [room, step, lines, sentences]);
  return (
    <div
      ref={(node) => {
        ref.current = node;
        register(node);
      }}
      className="ec-caption"
      style={
        {
          top: "0px",
          height: `${room}px`,
          "--cap-step": step,
        } as React.CSSProperties
      }
    >
      <Said pick={pick} />
    </div>
  );
}

/** The strip's sizes are steps of the body size (endgame.css `.ec-strip-line`). */
const STRIP_BASE = 16;

/** A phone's moment: one line under the board, its first sentence alone (captionFit.ts
 * `stripFit`). It takes the largest size at which the line fits the width, from 17 px to 15 px;
 * when none does, two lines at 15 px. Never clipped, and never more than STRIP_MOST tall. The fit
 * is measured on the sentence as `sent`, so a count ticking up to it never resizes the line. */
export function Strip({
  pick,
  sent = pick,
  register,
}: {
  pick: RenderedPick;
  sent?: RenderedPick;
  register: (el: HTMLDivElement | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState({ size: 17, lines: 1 });
  useLayoutEffect(() => {
    const el = box.current;
    const probe = measure.current;
    if (!el || !probe) return;
    const at17 = probe.getBoundingClientRect().width;
    const width = el.clientWidth;
    const next = stripFit((size) => (at17 * size) / 17, width);
    setFit((f) => (f.size === next.size && f.lines === next.lines ? f : next));
  }, [sent]);
  return (
    <div
      ref={(node) => {
        box.current = node;
        register(node);
      }}
      className="ec-strip-line"
      data-part="strip"
      data-lines={fit.lines}
      style={
        {
          "--strip-step": fit.size / STRIP_BASE,
          minHeight: `${stripHeight(fit.size, fit.lines)}px`,
        } as React.CSSProperties
      }
    >
      <Said pick={pick} deck={false} />
      <span ref={measure} className="ec-strip-measure" aria-hidden>
        <Said pick={sent} deck={false} />
      </span>
    </div>
  );
}

// ---- Story: one word's goes, on the same page --------------------------------------------------

const GoRow = memo(function GoRow({
  row,
  name,
  side,
  stacked,
  state,
  onTap,
}: {
  row: StoryRow;
  name: string | null;
  side: number;
  stacked: boolean;
  state: "now" | "other";
  onTap: () => void;
}) {
  const { people } = useRoomBits();
  const merged = row.goTo - row.goFrom > 1;
  return (
    <button
      type="button"
      className="ec-row ec-go"
      data-row={row.id}
      data-anchor="centre"
      data-stacked={stacked ? "" : undefined}
      aria-current={state === "now" ? "true" : undefined}
      onClick={onTap}
    >
      <span className="ec-time eg-digits">
        {digits(row.at)}
        {merged && (
          <>
            <br />
            {digits(row.last)}
          </>
        )}
      </span>
      <span className="ec-body ec-gobody">
        <Squares
          marks={row.marks}
          side={side}
          by={row.userId}
          quietInk={STORY.restInk}
        />
        <span className="ec-who">
          <i
            className="eg-dot"
            style={{ background: people.colorOf(row.userId) }}
          />
          {name !== null && <span className="eg-name">{name}</span>}
        </span>
      </span>
    </button>
  );
});

function StoryPage({
  parts,
  g,
  under,
}: {
  parts: StoryParts;
  g: ColumnGeometry;
  /** The clue list is up over it: out of reach. */
  under: boolean;
}) {
  const engine = useEngine();
  const { people } = useRoomBits();
  const snap = useSnap();
  const content = useRef<HTMLDivElement>(null);
  // The row on the line: the go playing or held; the first before anything lands.
  // A tapped go marks its own row from its first frame (goTap.ts `markedRow`).
  const target = useRef<number | null>(null);
  const scroll = useRef(new StoryScroll());
  const last = useRef(performance.now());
  target.current = snap.storyRow;
  useEffect(() => {
    scroll.current.reset();
  }, [parts]);
  const page = useRef<HTMLDivElement>(null);
  useOwnWheel(page);
  useTrack(
    content,
    g,
    g.header.height,
    () => {
      const t = performance.now();
      const dt = Math.min(0.1, (t - last.current) / 1000);
      last.current = t;
      // The page glides to the go on the line; Reduce Motion lands it.
      const y = scroll.current.frame(target.current, dt, engine.reduced);
      return { y, said: null };
    },
    [parts, g],
  );

  // The word's squares at the log's size when they fit beside the name, smaller when long; past
  // that the name goes under them.
  const n = Math.max(1, parts.word.cells.length);
  const free = g.width - g.content - g.inset;
  const side = Math.max(
    14,
    Math.min(STORY.wordSquare, Math.floor((free - 120) / n)),
  );
  const stacked = free - side * n < 150;
  return (
    <div ref={page} className="ec-page" data-story="" inert={under}>
      <div
        ref={content}
        className="ec-rows"
        role="group"
        aria-label={Copy.endgame.word.history}
      >
        {parts.rows.map((r) => (
          <GoRow
            key={r.id}
            row={r}
            name={people.nameOf(r.userId)}
            side={side}
            stacked={stacked}
            state={snap.storyRow === r.id ? "now" : "other"}
            onTap={() => engine.storyTapRow(r.id)}
          />
        ))}
        <div className="ec-row" data-kind="end" data-anchor="centre">
          <span className="ec-body ec-counts">{storyCounts(parts)}</span>
        </div>
      </div>
      <StoryClue parts={parts} />
    </div>
  );
}
