// The titles reveal on a stage: the party TV, or a member's own page when no TV is in the room
// (scene.ts). One composition: the finished board large, a caption band under it, and Anvil's title
// landing big over the board before it settles into the band. The board is kiln tiles, fired late
// (fired.ts, ENDGAME.md rulings 56 and 57): clay from the finish, each title's squares glazed at
// its name and its porcelain animal thrown from its deed's last tile, the rest glazed in one wave
// under the closing line. The name lands on the squares in the person's colour, and the screen of
// the person named takes their colour too.
//
// The pure modules decide what shows at the clock's `t`; this draws it. The board, its porcelain and
// the animals are one canvas (KilnCanvas.tsx); the words are the page's own type, and only their
// transform and opacity change over time: the title's big pose is the band's own title moved and
// scaled by a transform, measured once per title, and the board's flinch moves the canvas's board.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { Puzzle } from "../../domain/types";
import { BAND, poseAt, settleAt } from "./anvil";
import type { Pose } from "./anvil";
import { ANIMAL_KINDS } from "./animals";
import { nameTagAt } from "./ease";
import { stageFrame } from "./fired";
import { tagFits, tagLeft, tagStacks, tagTop } from "./tagFit";
import type { KilnRoom, KilnTitle } from "./fired";
import { KilnCanvas } from "./KilnCanvas";
import { curtainOf, linesOf, mineOf } from "./light";
import { restSpots } from "./restSpots";
import { positionAt } from "./sequence";
import type { Card, Sequence } from "./sequence";

/** The band title's size and the big title's, in the stage's units; the big title is no wider
 * than this share of the stage. */
const BAND_FONT = 4.4;
const BIG_FONT = 9.6;
const BIG_MAX_W = 0.88;
/** How far the board steps back for a reveal, and further under the big title. */
const DIM = 0.84;
const SCRIM = 0.55;

export interface StageProps {
  readonly seq: Sequence;
  /** Seconds on the reveal's clock. */
  readonly t: number;
  readonly reduced: boolean;
  /** The party TV, or a member's page. */
  readonly form: "tv" | "page";
  /** Whose screen this is; null for the TV. */
  readonly self: string | null;
  readonly puzzle: Puzzle;
  readonly letters: ReadonlyMap<number, string>;
  /** Who placed each square, where known: the closing line and the rest wear everyone's colours. */
  readonly writers: ReadonlyMap<number, string> | null;
  readonly nameOf: (userId: string) => string;
  readonly colorOf: (userId: string | null) => string;
  /** The room's titles as sent: each one's kind (its animal) and squares. */
  readonly titles: readonly KilnTitle[];
  /** One title's moment alone (the Marquee): its index into `titles`. */
  readonly only?: number | null | undefined;
  /** Play again lets its person step out of the reveal early; the finish's ceremony and the TV
   * never do. */
  readonly onSkip?: (() => void) | undefined;
}

/** A squareless title's spare tile, in the caption band: its centre and side, in squares from the
 * board's top left. */
interface BandSpot {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

interface Measure {
  /** From the band title's centre to the board's, in px. */
  readonly dx: number;
  readonly dy: number;
  /** The big pose's scale over the band's. */
  readonly big: number;
  /** The stage's height, in px: the fall and the flinch are shares of it. */
  readonly height: number;
  /** Where a squareless title's spare tile stands. */
  readonly band: BandSpot | null;
}

/** Where the name tag stands once measured: whether its names stack, and its place on the board,
 * in px. Keyed by what it names and where, so a new tag starts unmeasured. */
interface TagFit {
  readonly key: string;
  readonly stack: boolean;
  /** Too tall for the room over its squares: its names go in the band. */
  readonly spill: boolean;
  readonly left: number | null;
  readonly top: number | null;
}

/** Whether the band's names stack one to a line, keyed by who they are, and whether the band has
 * risen past its own height to hold them. */
interface BandFit {
  readonly key: string;
  readonly stack: boolean;
  readonly risen: boolean;
}

/** Names in their colours, a quiet dot between; each name with its dot is one `.tr-who`, so a tag
 * or the band can stack them one to a line. */
function Names({
  ids,
  nameOf,
  colorOf,
}: {
  ids: readonly string[];
  nameOf: (userId: string) => string;
  colorOf: (userId: string | null) => string;
}) {
  return (
    <>
      {ids.map((id, i) => (
        <span key={id} className="tr-who">
          {i > 0 && <span className="tr-sep"> · </span>}
          <span style={{ color: colorOf(id) }}>{nameOf(id)}</span>
        </span>
      ))}
    </>
  );
}

/** Who a card's landing names: its people, or for the room's moment, everyone. */
const namedBy = (card: Card, cast: readonly string[]): readonly string[] =>
  card.userIds.length === 0 ? cast : card.userIds;

/** What a screen reader hears: each line as it arrives. */
export function spoken(
  card: Card | null,
  step: string | null,
  cast: readonly string[],
  nameOf: (userId: string) => string,
): string {
  if (card === null) return "";
  if (card.kind === "closing")
    return [card.title, ...cast.map(nameOf)].join(", ");
  if (step === "title") return card.title;
  if (step === "deed" || step === "beat") return card.deed ?? "";
  if (step === "name") return namedBy(card, cast).map(nameOf).join(", ");
  return "";
}

export function RevealStage(props: StageProps) {
  const { seq, t, reduced, puzzle, nameOf, colorOf } = props;
  const pos = positionAt(seq, t);
  const clock = { seq, pos, t, reduced };
  const lines = linesOf(clock);
  const card = pos.card;
  const reveal = card !== null && card.kind === "reveal" ? card : null;
  const titleStep = reveal?.steps.find((s) => s.step === "title");
  const pose: Pose =
    reveal === null || titleStep === undefined
      ? BAND
      : poseAt(
          t - reveal.start,
          titleStep.start - reveal.start,
          settleAt(reveal, seq.solo),
          reduced,
        );
  const bigNow = reveal === null ? 0 : reduced ? 1 - pose.cross : pose.big;

  const stage = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const titleBox = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const bandBox = useRef<HTMLDivElement>(null);
  const deedBox = useRef<HTMLSpanElement>(null);
  const layerBox = useRef<HTMLDivElement>(null);
  const tagBox = useRef<HTMLDivElement>(null);
  const rowBox = useRef<HTMLDivElement>(null);
  const bandRow = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState(0);
  const [m, setM] = useState<Measure | null>(null);
  const [fit, setFit] = useState<TagFit | null>(null);
  const [bandFit, setBandFit] = useState<BandFit | null>(null);

  useLayoutEffect(() => {
    const el = stage.current;
    if (el === null || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setSize((n) => n + 1));
    ro.observe(el);
    // Names set in a face still loading measure again once it is in.
    let live = true;
    void document.fonts?.ready.then(() => {
      if (live) setSize((n) => n + 1);
    });
    return () => {
      live = false;
      ro.disconnect();
    };
  }, []);

  // Offsets and rects of untransformed boxes, so the measure is the band's own layout whatever
  // the pose. Once per title, and again on a resize or when the band's names stack and it rises.
  const titleText = reveal?.title ?? null;
  const squareless = reveal !== null && reveal.cells.length === 0;
  useLayoutEffect(() => {
    const s = stage.current?.getBoundingClientRect();
    const b = box.current?.getBoundingClientRect();
    const tb = titleBox.current?.getBoundingClientRect();
    const w = text.current?.offsetWidth ?? 0;
    if (!s || !b || !tb || w <= 0 || s.width <= 0) {
      setM(null);
      return;
    }
    const big = Math.min(BIG_FONT / BAND_FONT, (s.width * BIG_MAX_W) / w);
    const bandEl = bandBox.current;
    setM({
      dx: b.left + b.width / 2 - (tb.left + tb.width / 2),
      dy: b.top + b.height / 2 - (tb.top + tb.height / 2),
      big: Math.max(1, big),
      height: s.height,
      band: squareless
        ? bandSpot(
            s,
            b,
            bandEl?.getBoundingClientRect() ?? null,
            bandEl ? parseFloat(getComputedStyle(bandEl).minHeight) : NaN,
            Math.max(w, deedBox.current?.offsetWidth ?? 0),
            puzzle.cols,
          )
        : null,
    });
  }, [titleText, size, squareless, puzzle.cols, bandFit]);

  const transformAt = (b: number, p: Pose): string | undefined => {
    if (m === null) return undefined;
    if (b <= 0 && p.drop === 0 && p.sx === 1 && p.sy === 1) return undefined;
    const k = 1 + (m.big - 1) * b;
    return `translate(${m.dx * b}px, ${m.dy * b + p.drop * m.height}px) scale(${k * p.sx}, ${k * p.sy})`;
  };

  const flinch = m === null ? 0 : pose.flinch * m.height;
  const kinds = useMemo(() => props.titles.map((x) => x.kind), [props.titles]);
  const room = useMemo<KilnRoom>(
    () => ({
      cols: puzzle.cols,
      rows: puzzle.rows,
      blocks: puzzle.blocks,
      writers: props.writers,
      colorOf,
      cast: seq.cast,
      titles: props.titles,
      reduced,
    }),
    [puzzle, props.writers, colorOf, seq.cast, props.titles, reduced],
  );
  const spots = useMemo(
    () => restSpots(puzzle, props.titles, (k) => ANIMAL_KINDS.has(k)),
    [puzzle, props.titles],
  );
  const board = useMemo(
    () => ({
      cols: puzzle.cols,
      rows: puzzle.rows,
      blocks: puzzle.blocks,
      numbers: puzzle.numbers,
      letters: props.letters,
      writers: props.writers,
      colorOf,
    }),
    [puzzle, props.letters, props.writers, colorOf],
  );
  const frame = stageFrame(room, seq, t, {
    spots,
    band: m?.band ?? null,
    only: props.only ?? null,
    dim: DIM,
  });
  const mine = mineOf(clock, props.self);
  const { cols, rows } = puzzle;
  const cast = seq.cast;

  // The name lands on the squares: above them, or under them near the top edge. A moment with no
  // squares names its people in the band instead, and so does one whose squares leave the board no
  // room (from the top rows to the bottom one).
  // Never wider than the board: the names stay a row while it fits, else stack one to a line at
  // full size, and the tag slides inside the board's edges (tagFit.ts). Until measured it stands as
  // a row centred on its squares.
  const spot = useMemo(
    () => (reveal === null ? null : nameTagAt(reveal.cells, cols, rows)),
    [reveal, cols, rows],
  );
  let tag: ReactNode = null;
  let tagKey: string | null = null;
  let bandNames: readonly string[] | null = null;
  if (card !== null && card.kind === "closing" && !seq.solo) bandNames = cast;
  // A moment with no squares names its people in the band from its start, unseen until its name
  // lands, so the band has its height before the title flies from it.
  if (reveal !== null && !seq.solo && spot === null)
    bandNames = namedBy(reveal, cast);
  if (reveal !== null && !seq.solo && lines.name > 0) {
    const ids = namedBy(reveal, cast);
    const at = spot;
    const key =
      at === null ? null : `${ids.join(",")}|${at.x}|${at.row}|${at.below}`;
    const placed = fit !== null && fit.key === key ? fit : null;
    if (at === null || placed?.spill === true) bandNames = ids;
    else {
      tagKey = key;
      const names = <Names ids={ids} nameOf={nameOf} colorOf={colorOf} />;
      tag = (
        <>
          <div
            ref={tagBox}
            className="tr-tag"
            data-below={at.below || undefined}
            data-stack={placed?.stack || undefined}
            data-placed={placed?.left != null || undefined}
            style={
              {
                ...(placed?.left != null && placed.top != null
                  ? { left: `${placed.left}px`, top: `${placed.top}px` }
                  : {
                      left: `${Math.min(85, Math.max(15, (at.x / cols) * 100))}%`,
                      top: `${(at.row / rows) * 100}%`,
                    }),
                opacity: lines.name,
                "--k": lines.name,
                "--who":
                  reveal.userIds.length === 1
                    ? colorOf(reveal.userIds[0]!)
                    : "var(--tr-ink)",
              } as CSSProperties
            }
          >
            {names}
          </div>
          {/* The names as one row, unseen: how wide the row would be. */}
          <div ref={rowBox} className="tr-tag tr-tag-row" aria-hidden>
            {names}
          </div>
        </>
      );
    }
  }

  // Measure the tag: first whether its names stack, then, laid out so, where it stands.
  useLayoutEffect(() => {
    const layer = layerBox.current;
    const el = tagBox.current;
    const row = rowBox.current;
    const st = stage.current;
    if (tagKey === null || spot === null || !layer || !el || !row || !st)
      return;
    const board = layer.clientWidth;
    if (board <= 0) return;
    const stack = tagStacks(row.offsetWidth, board);
    if (fit === null || fit.key !== tagKey || fit.stack !== stack) {
      setFit({ key: tagKey, stack, spill: false, left: null, top: null });
      return;
    }
    const u = parseFloat(getComputedStyle(el).paddingTop) / 0.5;
    const gap = Number.isFinite(u) ? u * 0.8 : 0;
    const from = layer.getBoundingClientRect().top;
    const ceiling = st.getBoundingClientRect().top - from;
    const band = bandBox.current?.getBoundingClientRect().top;
    const line = (spot.row / rows) * layer.clientHeight;
    const height = el.offsetHeight;
    if (
      band !== undefined &&
      !tagFits(line, spot.below, height, gap, ceiling, band - from)
    ) {
      setFit({ ...fit, spill: true });
      return;
    }
    const left = tagLeft((spot.x / cols) * board, el.offsetWidth, board);
    const top = tagTop(line, spot.below, height, gap, ceiling);
    const near = (a: number | null, b: number) =>
      a !== null && Math.abs(a - b) < 0.5;
    if (!near(fit.left, left) || !near(fit.top, top))
      setFit({ ...fit, left, top });
  }, [tagKey, spot, size, fit, cols, rows]);

  // The band's names: a row while it fits the band at full size, else one to a line, never cut
  // short or shrunk (tagFit.ts, as the tag's). Where they stack past its foot the band rises over
  // the board (reveal.css).
  const bandKey = bandNames === null ? null : bandNames.join(",");
  useLayoutEffect(() => {
    const band = bandBox.current;
    const row = bandRow.current;
    if (bandKey === null || !band || !row) return;
    const stack = tagStacks(row.offsetWidth, band.clientWidth);
    if (
      bandFit === null ||
      bandFit.key !== bandKey ||
      bandFit.stack !== stack
    ) {
      setBandFit({ key: bandKey, stack, risen: false });
      return;
    }
    // Laid out so: has the band grown past its own height, over the board?
    const risen =
      band.offsetHeight > parseFloat(getComputedStyle(band).minHeight) + 1;
    if (risen !== bandFit.risen) setBandFit({ ...bandFit, risen });
  }, [bandKey, size, bandFit]);
  const bandNow = bandFit !== null && bandFit.key === bandKey ? bandFit : null;
  const bandStack = bandNow?.stack === true;

  const title = card?.title ?? null;
  const said = spoken(card, pos.step, cast, nameOf);

  return (
    <div
      ref={stage}
      className="tr-stage"
      data-form={props.form}
      data-testid="titles-reveal"
      style={{ opacity: curtainOf(seq, t) }}
      onClick={props.onSkip}
    >
      <div className="tr-frame">
        {mine > 0 && props.self !== null && (
          <div
            className="tr-mine"
            style={
              { "--who": colorOf(props.self), opacity: mine } as CSSProperties
            }
          />
        )}
        <KilnCanvas
          className="tr-kiln"
          mode="stage"
          boxRef={box}
          board={board}
          frame={frame}
          kinds={kinds}
          base
          oy={flinch}
        />
        <div className="tr-area">
          <div
            ref={box}
            className="tr-box"
            style={{ "--aspect": `${cols} / ${rows}` } as CSSProperties}
          >
            <div
              ref={layerBox}
              className="tr-layer"
              style={
                flinch === 0
                  ? undefined
                  : { transform: `translateY(${flinch}px)` }
              }
            >
              {tag}
            </div>
          </div>
        </div>
        {bigNow > 0 && (
          <div
            className="tr-scrim"
            style={{ opacity: SCRIM * bigNow * lines.title }}
          />
        )}
        <div
          ref={bandBox}
          className="tr-band"
          data-risen={bandNow?.risen || undefined}
          style={
            {
              "--veil": Math.max(lines.title, lines.name),
            } as CSSProperties
          }
        >
          {title !== null && (
            <span
              ref={titleBox}
              className="tr-title"
              data-big={bigNow > 0 || undefined}
            >
              {reduced && reveal !== null && pose.cross < 1 ? (
                <>
                  <span
                    ref={text}
                    className="tr-title-text"
                    style={{ opacity: lines.title * pose.cross }}
                  >
                    {title}
                  </span>
                  <span
                    className="tr-title-text tr-title-clone"
                    aria-hidden
                    style={{
                      opacity: lines.title * pose.opacity * (1 - pose.cross),
                      transform: transformAt(1, pose),
                    }}
                  >
                    {title}
                  </span>
                </>
              ) : (
                <span
                  ref={text}
                  className="tr-title-text"
                  style={{
                    opacity: lines.title * (reveal === null ? 1 : pose.opacity),
                    transform:
                      reveal === null ? undefined : transformAt(pose.big, pose),
                  }}
                >
                  {title}
                </span>
              )}
            </span>
          )}
          {card?.deed != null && (
            <span
              ref={deedBox}
              className="tr-deed"
              style={{ opacity: lines.deed }}
            >
              {card.deed}
            </span>
          )}
          {bandNames !== null && (
            <>
              <span
                className="tr-names"
                data-stack={bandStack || undefined}
                aria-hidden={lines.name === 0 || undefined}
                style={{ opacity: lines.name }}
              >
                <Names ids={bandNames} nameOf={nameOf} colorOf={colorOf} />
              </span>
              {/* The names as one row, unseen: how wide the row would be. */}
              <span ref={bandRow} className="tr-names tr-names-row" aria-hidden>
                <Names ids={bandNames} nameOf={nameOf} colorOf={colorOf} />
              </span>
            </>
          )}
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </div>
  );
}

/** Where a squareless title's spare tile stands (ENDGAME.md ruling 57): in the caption band, left of
 * its words, or where they fill the band's width (a phone), above the band, centred. In squares from
 * the board's top left. Its size is the band's own height's share (`base`), however far stacked
 * names raise the band. */
function bandSpot(
  stage: DOMRect,
  box: DOMRect,
  bandRect: DOMRect | null,
  base: number,
  words: number,
  cols: number,
): BandSpot | null {
  if (bandRect === null || box.width <= 0) return null;
  const band = {
    left: bandRect.left,
    top: bandRect.top,
    width: bandRect.width,
    height:
      Number.isFinite(base) && base > 0
        ? Math.min(bandRect.height, base)
        : bandRect.height,
  };
  const u = box.width / (cols + 0.06);
  const x0 = box.left + 0.03 * u;
  const y0 = box.top + 0.03 * u;
  const wide = stage.width / stage.height >= 0.85;
  const spare = wide
    ? band.height * 0.62
    : Math.min(band.height * 0.42, stage.width * 0.24);
  const left = band.left + band.width / 2 - words / 2 - 0.85 * spare;
  const beside = left - spare / 2 >= stage.left + 0.1 * spare;
  const cx = beside ? left : stage.left + stage.width / 2;
  const cy = beside ? band.top + 0.42 * spare : band.top - 0.55 * spare;
  return { x: (cx - x0) / u, y: (cy - y0) / u, size: spare / u };
}
