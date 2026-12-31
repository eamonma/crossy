// Every layer the web's solve board paints, its tier (design/solve/SALIENCE.md Y1) and where it is
// in the markup. The tests hold this table equal to vectors/salience/layers.json and find every
// element of a full board in it, so a new mark on the board fails until it has a tier. The rule
// itself is salience.ts; nothing at run time reads this.
import type { CellRole } from "./CrosswordGrid";

export type LayerTier = "never" | "asks" | "back";

export interface BoardLayer {
  readonly tier: LayerTier;
  /** The elements that are this layer, or null for one that is not an element of its own on this
   * board: a line that is a square's stroke, or a mark another board paints. */
  readonly at: string | null;
}

const ground = (role: CellRole) => `.cell-ground[fill="var(--cell-${role})"]`;

export const BOARD_LAYERS = {
  blackSquare: { tier: "never", at: ground("block") },
  plainSquare: { tier: "never", at: ground("default") },
  // The maker's pictures, with the bare squares under them and the veil over them (art/BoardArt.tsx).
  picture: { tier: "never", at: "[data-art-under] > *" },
  lines: { tier: "never", at: null },
  frame: { tier: "never", at: ".board-frame" },
  letter: { tier: "never", at: ".cell-letter:not([fill*=pencil])" },
  pencilLetter: { tier: "never", at: ".cell-letter[fill*=pencil]" },
  number: { tier: "never", at: "text.cell-mark" },
  circle: { tier: "never", at: "circle.cell-mark:not([data-shaded])" },
  shading: { tier: "never", at: ".cell-mark[data-shaded]" },
  ownSquare: { tier: "never", at: ground("current") },
  ownWord: { tier: "never", at: ground("word") },
  pencilUnderline: { tier: "never", at: "[data-pencil-underline]" },
  rebusRing: { tier: "never", at: "[data-rebus-square]" },
  rebusLens: { tier: "never", at: ".rebus-lens" },
  reactionPicker: { tier: "never", at: ".hud-pop" },
  wrongMark: { tier: "never", at: ground("wrong") },
  checkReveal: { tier: "never", at: ".check-wash-cell" },
  conflictFlash: { tier: "never", at: ".conflict-flash" },
  // On its own layer over the page, on a finished board, and at a milestone (crosstopher/).
  crosstopher: { tier: "never", at: null },
  // On a finished board only (MosaicSelectLayer.tsx).
  wordLoupe: { tier: "never", at: null },
  linked: { tier: "asks", at: ground("xref") },
  calledWord: { tier: "asks", at: '[data-flare="on"] .cell-ground' },
  calledSquare: { tier: "asks", at: "[data-flare-initial]" },
  friendCoat: { tier: "back", at: ground("teammate") },
  friendArrow: { tier: "back", at: ".presence > g > path" },
  friendPuck: { tier: "back", at: ".presence > circle, .presence > text" },
  friendPhoto: { tier: "back", at: ".presence image" },
  friendCount: {
    tier: "back",
    at: '.presence > [fill="var(--presence-badge)"]',
  },
  sticker: { tier: "back", at: ".sticker-pop" },
  stickerCount: { tier: "back", at: ".sticker-count" },
  stickerBurst: { tier: "back", at: ".burst-particle" },
  // The finished board's (ContributionMosaic.tsx), which this rule never meets.
  ownerColour: { tier: "back", at: null },
} as const satisfies Record<string, BoardLayer>;
