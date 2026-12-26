// The share card's data assembly: everything between the analysis bundle and
// @crossy/share-card's pure builder, kept out of the export adapter so it is testable
// under the node vitest environment (the analysisReadout.ts split). This module owns:
//
//   - the solver roster for the card: everyone with a personality in WIRE order, which is
//     by first square and never by a number (PERSONALITIES.md), then any other owner in room
//     order; every solver resolves BOTH ground hexes through the shared identity palette so
//     one player wears one color on either card.
//   - what each was like ("a wanderer"), in the words every screen says
//     (endgame/personalities/reader.ts), with no counted line: a card sets everyone one under
//     another. The server's card is the same (apps/api/src/share/cardData.ts).
//   - the card's own words (CARD_WORDS), from @crossy/copy/web: the card package holds
//     no wording (docs/design/copy-catalog.md §8). The departed solver's name and the
//     untitled fallback are the catalog's too.
//   - the solo rule: fewer than two writers paints the mosaic by fill order from the
//     replay sequence instead of owners.
//   - display fallbacks: puzzle title -> room name -> the untitled line; the date is
//     formatted from an injected Date by shareDate.ts (fixed English month names, a
//     display string, never normalized or compared, so INV-1 casing is untouched).
//
// Everything on the card is owners, counts, and display metadata: no letter can enter
// because none is accepted as input (INV-6 in spirit; the bundle carries none either).
import { Copy } from "@crossy/copy/web";
import type {
  ShareCardData,
  ShareCardSolver,
  ShareCardWords,
} from "@crossy/share-card";
import { sayPersonalities } from "../endgame/personalities/reader";
import type { WirePersonality } from "../endgame/personalities/reader";
import type { AnalysisResponse } from "../ui/completionAttribution";
import { identityColor } from "../ui/identityRoster";
import { formatShareDate } from "./shareDate";

/** The member facts the card needs: id, display name, wire color (the same fields the
 * legend reads off StackMember). */
export interface ShareMember {
  readonly userId: string;
  readonly name: string;
  readonly color: string;
}

/** Everything the Share button carries; assembled lazily into ShareCardData on tap.
 * Plain data, so the button can hold it without importing the heavy export module. */
export interface ShareCardInput {
  readonly bundle: AnalysisResponse;
  /** What everyone was like, from the picks route; empty on an older server. */
  readonly personalities: readonly WirePersonality[];
  readonly members: readonly ShareMember[];
  readonly cols: number;
  readonly rows: number;
  readonly blocks: readonly number[];
  /** From the expanded GET /games/{id} (PROTOCOL.md §12); null on an older server. */
  readonly puzzleTitle: string | null;
  readonly puzzleAuthor: string | null;
  /** The room's display name, the title's first fallback. */
  readonly roomName: string | null;
  readonly gameId: string;
}

export interface ShareAssembly {
  readonly data: ShareCardData;
  readonly variant: "portrait" | "solo";
  readonly filename: string;
}

/** The words the card paints, each the catalog accessor itself; the card calls the ones
 * with arguments with its own counts and its budget-cut author. Web draws portrait and
 * solo only, so the og summary's words (server only in the catalog) are not here. */
export const CARD_WORDS: ShareCardWords = {
  time: Copy.share.card.time,
  solvers: Copy.analysis.stats.solvers,
  squares: Copy.analysis.stats.squares,
  sittings: Copy.share.card.sittings,
  sittingCount: Copy.analysis.stats.sittings,
  firstSquare: Copy.share.card.firstSquare,
  lastSquare: Copy.share.card.lastSquare,
  solvedBy: Copy.share.card.solvedBy,
  byline: Copy.share.card.byline,
  size: Copy.share.card.size,
};

/** A solver the snapshot no longer knows (a departed member who still owns squares):
 * the legend's neutral treatment, one fixed hex per ground. */
const DEPARTED = {
  name: Copy.common.someone,
  light: "#8C8880",
  dark: "#75717B",
} as const;

/** The card ground for the html data-theme attribute (useTheme stamps it). */
export function groundFromTheme(attr: string | null): "light" | "dark" {
  return attr === "dark" ? "dark" : "light";
}

/** The export filename: a stable, short handle on the game. */
export function shareFilename(gameId: string): string {
  return `crossy-${gameId.slice(0, 8)}.png`;
}

/**
 * The fill-order map for the solo mosaic: the replay sequence (ascending by (at, seq)
 * on the wire) mapped to [0, 1] by rank. A single fill reads 0 (the pale end); an
 * empty sequence yields an empty map (cells rest on the bare face).
 */
export function fillOrderOf(
  sequence: readonly { cell: number; atSeconds: number }[],
): Record<number, number> {
  const out: Record<number, number> = {};
  const n = sequence.length;
  sequence.forEach((entry, i) => {
    out[entry.cell] = n > 1 ? i / (n - 1) : 0;
  });
  return out;
}

/**
 * Assemble the card's data from the bundle and the room. Pure: the clock arrives as
 * `now`, so a test pins the date; same inputs, same assembly.
 */
export function assembleShareCard(
  input: ShareCardInput,
  now: Date,
): ShareAssembly {
  const { bundle, members } = input;
  const ownerIds = new Set(Object.values(bundle.owners));
  const byId = new Map(members.map((m) => [m.userId, m]));

  // Card order: everyone with a personality in wire order, then any other owner in room
  // order, then any the snapshot no longer knows (ascending id, deterministic).
  const said = sayPersonalities(input.personalities);
  const ids: string[] = [];
  const seen = new Set<string>();
  const push = (id: string): void => {
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  };
  for (const p of said) push(p.userId);
  for (const m of members) if (ownerIds.has(m.userId)) push(m.userId);
  for (const id of [...ownerIds].filter((x) => !seen.has(x)).sort()) push(id);

  const nameOf = new Map(said.map((p) => [p.userId, p.name]));

  const solvers: ShareCardSolver[] = ids.map((id) => {
    const m = byId.get(id);
    const label = nameOf.get(id);
    return {
      name: m?.name ?? DEPARTED.name,
      colorLight:
        m !== undefined ? identityColor(m.color, false) : DEPARTED.light,
      colorDark: m !== undefined ? identityColor(m.color, true) : DEPARTED.dark,
      ...(label !== undefined && { title: { label } }),
    };
  });

  const indexOf = new Map(ids.map((id, i) => [id, i]));
  const ownersByCell: Record<number, number> = {};
  for (const [cell, userId] of Object.entries(bundle.owners)) {
    const idx = indexOf.get(userId);
    if (idx !== undefined) ownersByCell[Number(cell)] = idx;
  }

  // The solo rule: with fewer than two writers, fill order, not owners.
  const solverCount = ownerIds.size;
  const solo = solverCount < 2;

  const data: ShareCardData = {
    rows: input.rows,
    cols: input.cols,
    blocks: input.blocks,
    ownersByCell,
    ...(solo && { fillOrderByCell: fillOrderOf(bundle.sequence) }),
    solvers,
    stats: {
      // The bundle's duration is active seconds by contract (PROTOCOL §12, D29).
      activeSeconds: bundle.momentum.durationSeconds,
      sittingCount: bundle.sittings?.count ?? 1,
      solverCount,
      squareCount: Object.keys(bundle.owners).length,
    },
    puzzle: {
      // Title falls back room name, then the untitled line; author only ever the
      // real byline.
      title:
        input.puzzleTitle ??
        input.roomName ??
        Copy.share.card.untitled({ cols: input.cols, rows: input.rows }),
      author: input.puzzleAuthor,
    },
    solvedOn: formatShareDate(now),
    words: CARD_WORDS,
  };

  return {
    data,
    variant: solo ? "solo" : "portrait",
    filename: shareFilename(input.gameId),
  };
}
