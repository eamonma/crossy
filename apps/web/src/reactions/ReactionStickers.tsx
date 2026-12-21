// The reaction sticker layer as an HTML overlay above the board SVG (settle-pop fix, owner report
// 2026-07-14). The stickers used to be SVG <text> nodes animated inside the grid, and on hardware
// GPUs the sticker visibly popped ~1px rightward when the entry animation ended: an SVG text
// transform animation is rasterized by the compositor against a fill-box-resolved origin, the
// static repaint after demotion resolves glyph geometry slightly differently, and the raster swap
// at the animation boundary lands as a deterministic directional shift. Layout values never move
// (rect sampling is blind to it), and software rasterization does not reproduce it, so the fix is
// structural: render stickers as HTML, where transform-origin is plain border-box, and hold ONE
// compositor layer per sticker for its whole life (will-change on the animated node), so there is
// no promote/demote handoff to swap rasters at settle.
//
// Everything else is unchanged from the SVG layer it replaces: placement, tilt, and scatter derive
// only from the entry's own stable key (fixed at creation, so pile arrivals, coalesces, and
// expiries never move an incumbent), the loud entrance and delayed shrink-fade exit live in
// styles.css, a coalesced re-tap remounts the inner node to replay the shout in place, piles cap
// at the newest four, and reduced motion falls back to fade-only with the tilt zeroed. Resize
// tracking is pure CSS: positions are cell percentages of the overlay (which fills the board
// wrapper), and the glyph size is container-query units against the overlay (styles.css), so no
// script measures anything.
import type { CSSProperties } from "react";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import type { ReactionBurst, ReactionEntry } from "./reactionModel";

// The grid's 36-unit cell module (CrosswordGrid CELL) and the sticker geometry retuned by the
// owner rulings 2026-07-14: ~64% of the module, near-centered with a slight lower-left bias,
// ±8-unit seeded scatter (bleed possible, not a goal), ±8-12° seeded tilt.
const MODULE = 36;
const STICKER_CENTER_X = 17;
const STICKER_CENTER_Y = 20;
const STICKER_SCATTER = 8;
export const STICKER_PILE_CAP = 4;

// A stable unsigned hash of the sprite key (FNV-1a), so a sprite's tilt and scatter are
// deterministic across re-renders and unique per sprite.
export function seedOf(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A sticker's seeded tilt, 8 to 12 degrees either way. */
export function stickerTilt(key: string): number {
  const seed = seedOf(key);
  const magnitude = 8 + (seed % 5); // 8..12 degrees
  return (seed & 1) === 0 ? magnitude : -magnitude;
}

function Sticker({
  entry,
  cols,
  rows,
  counted,
}: {
  entry: ReactionEntry;
  cols: number;
  rows: number;
  /** Badge the sticker with every sticker it stands for, above one. */
  counted: boolean;
}) {
  const seed = seedOf(entry.key);
  const spread = STICKER_SCATTER * 2 + 1;
  const jitterX = ((seed >> 1) % spread) - STICKER_SCATTER;
  const jitterY = ((seed >> 4) % spread) - STICKER_SCATTER;
  const col = entry.cell % cols;
  const row = Math.floor(entry.cell / cols);
  const leftPct =
    ((col * MODULE + STICKER_CENTER_X + jitterX) / (MODULE * cols)) * 100;
  const topPct =
    ((row * MODULE + STICKER_CENTER_Y + jitterY) / (MODULE * rows)) * 100;
  return (
    <StickerAt
      entry={entry}
      left={leftPct}
      top={topPct}
      tilt={stickerTilt(entry.key)}
      counted={counted}
    />
  );
}

/** One sticker at its anchor in a layer (percentages of the layer), tilted: the one sticker
 * markup, for a board's layer here and for a screen that anchors a sticker elsewhere (the party
 * TV's clue view). */
export function StickerAt({
  entry,
  left,
  top,
  tilt,
  counted,
}: {
  entry: ReactionEntry;
  left: number;
  top: number;
  /** Degrees. */
  tilt: number;
  /** Badge the sticker with every sticker it stands for, above one. */
  counted: boolean;
}) {
  return (
    <div
      className="sticker"
      style={{
        left: `${left}%`,
        top: `${top}%`,
        // The tilt feeds the static CSS `rotate` through --tilt (styles.css), never the animated
        // `transform`; the reduced-motion rule zeroes it (an inline `rotate` would win over that
        // rule, a custom property does not).
        ["--tilt" as string]: `${tilt}deg`,
      }}
    >
      {/* The animated node, remounted by the pulse key so a coalesced re-tap replays the whole
          loud entrance in place: a repeat shout is the grammar, not a softer echo (owner ruling
          2026-07-14). will-change (styles.css) pins its compositor layer from mount to unmount,
          so the entry animation's end swaps no rasters: the settle-pop fix proper. A sticker a
          screen's cap steps out early takes the exit at once (styles.css). */}
      <span
        key={`${entry.key}:${entry.pulse}`}
        className={`sticker-pop ${entry.leaving ? "sticker-pop--leaving" : "sticker-pop--in"}`}
        aria-hidden
      >
        {entry.emoji}
      </span>
      {/* The count a burst or a spam folded into this one sticker (PROTOCOL.md §9): reduced
          motion's stand-in for the fountain, and the replay's collapsed burst. Keyed on the total,
          so it ticks over with a small press as the count grows. */}
      {counted && entry.total > 1 && (
        <span key={entry.total} className="sticker-count" aria-hidden>
          {`\u00d7${entry.total}`}
        </span>
      )}
    </div>
  );
}

/** A fountain's particles: how far each drifts and rises, in cells, and when it sets off. Seeded
 * by the burst's key and the particle's place, so a re-render never reshuffles one in flight. */
function particleStyle(key: string, i: number, n: number): CSSProperties {
  const seed = seedOf(`${key}:${i}`);
  // The fan widens with the burst: a pair stays close, a full twelve opens to about a cell and a
  // half either side. Particles alternate sides so the fountain reads balanced.
  const side = i % 2 === 0 ? 1 : -1;
  const reach = 0.35 + (Math.min(n, 12) / 12) * 1.15;
  const dx = side * (((seed % 1000) / 1000) * reach + 0.1);
  const rise = 1.6 + (((seed >> 10) % 1000) / 1000) * 1.4;
  const delay = Math.round((((seed >> 20) % 1000) / 1000) * 220);
  const spin = ((seed >> 5) % 41) - 20;
  const size = 0.42 + (((seed >> 15) % 1000) / 1000) * 0.24;
  return {
    ["--dx" as string]: dx.toFixed(3),
    ["--rise" as string]: rise.toFixed(3),
    ["--spin" as string]: `${spin}deg`,
    ["--size" as string]: size.toFixed(3),
    animationDelay: `${delay}ms`,
  };
}

/** One frame of the finish spam: a short fountain of small copies rising from its square. */
function Burst({
  burst,
  cols,
  rows,
}: {
  burst: ReactionBurst;
  cols: number;
  rows: number;
}) {
  const col = burst.cell % cols;
  const row = Math.floor(burst.cell / cols);
  const leftPct = ((col * MODULE + MODULE / 2) / (MODULE * cols)) * 100;
  const topPct = ((row * MODULE + MODULE / 2) / (MODULE * rows)) * 100;
  return (
    <div className="burst" style={{ left: `${leftPct}%`, top: `${topPct}%` }}>
      {Array.from({ length: burst.particles }, (_, i) => (
        <span
          key={i}
          className="burst-particle"
          style={particleStyle(burst.key, i, burst.particles)}
        >
          {burst.emoji}
        </span>
      ))}
    </div>
  );
}

export function ReactionStickers({
  cols,
  rows,
  blocks,
  reactions,
  bursts = [],
  counts = false,
  reduced: reducedProp,
  className,
  style,
}: {
  cols: number;
  rows: number;
  /** Black squares: a reaction anchored on one never renders (same rule the SVG layer had). */
  blocks: ReadonlySet<number>;
  reactions: readonly ReactionEntry[];
  /** The fountains rising now (the finish spam). Reduced motion draws none, and badges instead. */
  bursts?: readonly ReactionBurst[] | undefined;
  /** Badge every sticker that stands for more than one, whatever the motion setting (the
   * replay's collapsed bursts). */
  counts?: boolean;
  /** The screen's own reduce-motion setting, when it has one (the TV's); else the system's. */
  reduced?: boolean | undefined;
  className?: string;
  style?: CSSProperties;
}) {
  const systemReduced = useReducedMotion();
  const reduced = reducedProp ?? systemReduced;
  const counted = counts || reduced;
  // Group by cell; oldest first so the newest paints on top; cap at the newest four. Ordering
  // only picks paint order and the shown set, never placement, so a re-sort (a coalesce
  // refreshing `at`) or an eviction cannot move an incumbent.
  const byCell = new Map<number, ReactionEntry[]>();
  for (const entry of reactions) {
    if (blocks.has(entry.cell)) continue;
    const list = byCell.get(entry.cell);
    if (list === undefined) byCell.set(entry.cell, [entry]);
    else list.push(entry);
  }
  const shown: ReactionEntry[] = [];
  for (const list of byCell.values()) {
    const ordered = [...list].sort((a, b) => a.at - b.at);
    shown.push(...ordered.slice(-STICKER_PILE_CAP));
  }
  const rising = reduced ? [] : bursts.filter((b) => !blocks.has(b.cell));
  if (shown.length === 0 && rising.length === 0) return null;

  return (
    // --board-cols feeds the pure-CSS glyph sizing (styles.css): the overlay is an inline-size
    // container, so 100cqi / cols is one cell in CSS pixels at any board scale.
    <div
      className={
        className === undefined
          ? "board-stickers"
          : `board-stickers ${className}`
      }
      style={{ ["--board-cols" as string]: cols, ...style }}
      aria-hidden
    >
      {rising.map((burst) => (
        <Burst key={burst.key} burst={burst} cols={cols} rows={rows} />
      ))}
      {shown.map((entry) => (
        <Sticker
          key={entry.key}
          entry={entry}
          cols={cols}
          rows={rows}
          counted={counted}
        />
      ))}
    </div>
  );
}
