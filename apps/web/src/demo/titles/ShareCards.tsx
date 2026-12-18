// Prototype only (`?demo=titles`). The share card with the room title and no personal title
// (ENDGAME.md section 5.9: the public card carries the room title only). The card is
// @crossy/share-card's portrait layout, its fonts, palette, board, lockup and stats strip, laid out
// again here so the room title can take its place without touching the shipping package; the
// credits block names people with their colour and no title. A shipping card adds the room title
// to the package's data. A room that earned none keeps the names alone.
//
//   curtain   the room title closes the card, under the names: the film's end title
//   cards     the room title captions the board, right under it
//   bow       the room title heads the names: everyone together under it
import { useMemo } from "react";
import {
  BRAND,
  completionBoardSvg,
  escapeXml,
  formatClock,
  lockupSvg,
  mixHex,
} from "@crossy/share-card";
import newsreader500 from "@fontsource/newsreader/files/newsreader-latin-500-normal.woff2?inline";
import newsreader500Italic from "@fontsource/newsreader/files/newsreader-latin-500-italic.woff2?inline";
import schibsted400 from "@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-400-normal.woff2?inline";
import schibsted600 from "@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-600-normal.woff2?inline";
import geistMono500 from "@fontsource/geist-mono/files/geist-mono-latin-500-normal.woff2?inline";
import { CARD_WORDS } from "../../share/shareCardData";
import { identityColor } from "../../ui/identityRoster";
import { roomMoment } from "./credits";
import type { Direction } from "./credits";
import type { TitlesRoom } from "./rooms";
import { sayTitle } from "./say";

const face = (family: string, weight: number, italic: boolean, src: string) =>
  `@font-face{font-family:'${family}';font-style:${italic ? "italic" : "normal"};font-weight:${weight};src:url(${src}) format('woff2')}`;
const FONT_CSS =
  face("Newsreader", 500, false, newsreader500) +
  face("Newsreader", 500, true, newsreader500Italic) +
  face("Schibsted Grotesk", 400, false, schibsted400) +
  face("Schibsted Grotesk", 600, false, schibsted600) +
  face("Geist Mono", 500, false, geistMono500);
const F_DISPLAY = "Newsreader, Georgia, serif";
const F_GROTESK = "'Schibsted Grotesk', Arial, sans-serif";
const F_MONO = "'Geist Mono', Menlo, monospace";
/** Prototype: the card's date. */
const SOLVED_ON = "Dec 17, 2026";

const W = 1080;
const H = 1620;
const M = 72;

function text(
  x: number,
  y: number,
  size: number,
  family: string,
  fill: string,
  raw: string,
  o: {
    anchor?: string;
    weight?: number;
    italic?: boolean;
    spacing?: number;
  } = {},
): string {
  return (
    `<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" fill="${fill}"` +
    (o.weight === undefined ? "" : ` font-weight="${o.weight}"`) +
    (o.italic === true ? ` font-style="italic"` : "") +
    (o.anchor === undefined ? "" : ` text-anchor="${o.anchor}"`) +
    (o.spacing === undefined ? "" : ` letter-spacing="${o.spacing}"`) +
    `>${escapeXml(raw)}</text>`
  );
}

export function shareCardSvg(
  room: TitlesRoom,
  direction: Direction,
  ground: "light" | "dark",
): string {
  const dark = ground === "dark";
  const bg = dark ? BRAND.observatory : BRAND.studio;
  const ink = dark ? BRAND.bone : BRAND.ink;
  const muted = mixHex(ink, bg, 0.35);
  const hairline = mixHex(ink, bg, 0.82);
  const { cols, rows, blocks } = room.puzzle;
  const placers = room.members.filter((m) =>
    [...room.writers.values()].includes(m.userId),
  );
  const solvers = placers.map((m) => ({
    name: m.name,
    colorLight: identityColor(m.color, false),
    colorDark: identityColor(m.color, true),
  }));
  const ownersByCell: Record<number, number> = {};
  for (const [cell, u] of room.writers)
    ownersByCell[cell] = placers.findIndex((m) => m.userId === u);
  const moment = roomMoment(room.titles);
  const roomName = moment === null ? null : sayTitle(moment.name);
  const roomDetail = moment === null ? null : sayTitle(moment.line);

  const parts: string[] = [];
  let cy = M;
  parts.push(lockupSvg(M, cy, 44, ground).svg);
  parts.push(
    text(W - M, cy + 30, 22, F_GROTESK, muted, SOLVED_ON, { anchor: "end" }),
  );
  cy += 88;
  parts.push(text(M, cy + 44, 54, F_DISPLAY, ink, room.name, { weight: 500 }));
  cy += 66;
  parts.push(
    text(M, cy + 24, 26, F_GROTESK, muted, CARD_WORDS.size({ cols, rows })),
  );
  cy += 64;

  // What sits under the board, by direction; the board takes what is left.
  const nameRows = Math.ceil(room.members.length / 2);
  const namesH = 44 + nameRows * 52;
  const statsH = 148;
  const caption = direction === "cards" && roomName !== null ? 110 : 0;
  const heading = direction === "bow" && roomName !== null ? 112 : 0;
  const closing = direction === "curtain" && roomName !== null ? 170 : 0;
  const below = 40 + caption + statsH + 44 + heading + namesH + closing + M;
  const cell = Math.floor(
    Math.min((W - 2 * M) / cols, (H - cy - below) / rows),
  );
  const bx = Math.round((W - cols * cell) / 2);
  const board = completionBoardSvg(
    {
      rows,
      cols,
      blocks: [...blocks],
      ownersByCell,
      solvers,
      stats: {
        activeSeconds: 0,
        sittingCount: 1,
        solverCount: 0,
        squareCount: 0,
      },
      puzzle: { title: null, author: null },
      solvedOn: null,
    },
    { ground },
  ).svg.replace(
    "<svg ",
    `<svg x="${bx}" y="${cy}" width="${cols * cell}" height="${rows * cell}" `,
  );
  parts.push(board);
  cy += rows * cell + 40;

  if (caption > 0 && roomName !== null) {
    parts.push(
      text(bx, cy + 30, 40, F_DISPLAY, ink, roomName, {
        weight: 500,
        italic: true,
      }),
    );
    if (roomDetail !== null)
      parts.push(text(bx, cy + 66, 22, F_GROTESK, muted, roomDetail));
    cy += caption;
  }

  // The stats strip, as the card sets it.
  const colW = (W - 2 * M) / 3;
  const cells = [
    { label: CARD_WORDS.time, value: formatClock(room.finishSeconds) },
    { label: CARD_WORDS.solvers, value: String(placers.length) },
    { label: CARD_WORDS.squares, value: String(room.writers.size) },
  ];
  parts.push(
    `<line x1="${M}" y1="${cy}" x2="${W - M}" y2="${cy}" stroke="${hairline}" stroke-width="1.5"/>`,
    `<line x1="${M}" y1="${cy + statsH}" x2="${W - M}" y2="${cy + statsH}" stroke="${hairline}" stroke-width="1.5"/>`,
  );
  cells.forEach((c, i) => {
    const x = M + colW * (i + 0.5);
    if (i > 0)
      parts.push(
        `<line x1="${M + colW * i}" y1="${cy + 16}" x2="${M + colW * i}" y2="${cy + statsH - 16}" stroke="${hairline}" stroke-width="1.5"/>`,
      );
    parts.push(
      text(x, cy + 42, 20, F_GROTESK, muted, c.label.toUpperCase(), {
        anchor: "middle",
        weight: 600,
        spacing: 2.5,
      }),
      text(x, cy + 100, 52, F_MONO, ink, c.value, {
        anchor: "middle",
        weight: 500,
      }),
    );
  });
  cy += statsH + 44;

  if (heading > 0 && roomName !== null) {
    parts.push(text(M, cy + 44, 48, F_DISPLAY, ink, roomName, { weight: 500 }));
    if (roomDetail !== null)
      parts.push(text(M, cy + 82, 22, F_GROTESK, muted, roomDetail));
    cy += heading;
  } else {
    parts.push(
      text(
        M,
        cy + 20,
        20,
        F_GROTESK,
        muted,
        CARD_WORDS.solvedBy.toUpperCase(),
        { weight: 600, spacing: 2.5 },
      ),
    );
    cy += 44;
  }
  // Everyone in the room, each in their colour, no title.
  const colGap = 48;
  const nameW = (W - 2 * M - colGap) / 2;
  room.members.forEach((m, k) => {
    const x = M + (k % 2) * (nameW + colGap);
    const y = cy + (heading > 0 ? 0 : 0) + Math.floor(k / 2) * 52;
    parts.push(
      `<rect x="${x}" y="${y + 8}" width="18" height="18" rx="5" fill="${identityColor(m.color, dark)}"/>`,
      text(x + 32, y + 26, 29, F_GROTESK, ink, m.name, { weight: 600 }),
    );
  });
  cy += nameRows * 52;

  if (closing > 0 && roomName !== null) {
    cy += 40;
    parts.push(
      `<line x1="${W / 2 - 60}" y1="${cy}" x2="${W / 2 + 60}" y2="${cy}" stroke="${hairline}" stroke-width="1.5"/>`,
      text(W / 2, cy + 70, 50, F_DISPLAY, ink, roomName, {
        anchor: "middle",
        weight: 500,
      }),
    );
    if (roomDetail !== null)
      parts.push(
        text(W / 2, cy + 110, 22, F_GROTESK, muted, roomDetail, {
          anchor: "middle",
        }),
      );
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<defs><style>${FONT_CSS}</style></defs>` +
    `<rect width="${W}" height="${H}" fill="${bg}"/>` +
    parts.join("") +
    `</svg>`
  );
}

export function ShareCards({
  room,
  direction,
}: {
  room: TitlesRoom;
  direction: Direction;
}) {
  const cards = useMemo(
    () =>
      (["light", "dark"] as const).map((g) => ({
        ground: g,
        src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(shareCardSvg(room, direction, g))}`,
      })),
    [room, direction],
  );
  return (
    <div className="flex h-dvh items-center justify-center gap-6 overflow-auto bg-background p-6">
      {cards.map((c) => (
        <img
          key={c.ground}
          src={c.src}
          alt=""
          className="h-full max-h-full w-auto rounded-3 shadow-sm"
        />
      ))}
    </div>
  );
}
