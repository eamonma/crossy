// The whole run in one line, drawn once: words go up as they go in and down as they come out, so a
// hard corner is a jagged stretch, and a red mark stands under each word that failed. The darker
// words stayed to the end.
import { GaveUp } from "@crossy/studio-desk";
import type { SlotHistory } from "@crossy/studio-desk";
import type { Run } from "./run";

/** Making the grid and filling it have half the line each: their steps are not alike. */
export const placeOf = ({ lead, steps, fill }: Run, step: number): number =>
  lead === 0 || fill === null
    ? step / Math.max(1, steps)
    : step <= lead
      ? (0.5 * step) / lead
      : 0.5 + (0.5 * (step - lead)) / (steps - lead);
export function stepAt({ lead, steps, fill }: Run, place: number): number {
  const x = Math.min(1, Math.max(0, place));
  if (lead === 0 || fill === null) return Math.round(x * steps);
  return x <= 0.5
    ? Math.round(x * 2 * lead)
    : lead + Math.round((x - 0.5) * 2 * (steps - lead));
}

export interface LinePaints {
  /** Words that stayed, and words that did not. */
  readonly stayed: string;
  readonly past: string;
  /** What has not been played. */
  readonly ahead: string;
  readonly dead: string;
  readonly quiet: string;
  readonly words: string;
}

interface Looks {
  readonly past: HTMLCanvasElement;
  readonly ahead: HTMLCanvasElement;
}

export function drawLine(
  run: Run,
  following: SlotHistory | null,
  {
    width: W,
    height: H,
    ratio,
  }: { width: number; height: number; ratio: number },
  paints: LinePaints,
): Looks {
  const lane = Math.round(4 * ratio);
  const room = H - lane - Math.round(3 * ratio);
  const low = new Float32Array(W).fill(2);
  const high = new Float32Array(W).fill(-1);
  const dead = new Float32Array(W);
  const other = new Float32Array(W);
  const steps = new Float32Array(W);
  const { build, fill, lead } = run;
  const most =
    following === null
      ? 1
      : Math.log(
          Math.max(
            2,
            following.counts.reduce((a, b) => Math.max(a, b), 0),
          ),
        );
  const blacks = build === null ? 1 : Math.max(1, ...build.blacks);
  const heightAt = (step: number): number => {
    if (step < lead)
      return following === null ? (0.85 * build!.blacks[step]!) / blacks : 0;
    if (following === null) return -1;
    return Math.log(Math.max(1, following.counts[step - lead]!)) / most;
  };
  for (let step = 0; step <= run.steps; step++) {
    const from = Math.min(W - 1, Math.floor(placeOf(run, step) * W));
    const next = placeOf(run, Math.min(run.steps, step + 1)) * W;
    const to = Math.max(from, Math.min(W - 1, Math.ceil(next) - 1));
    const h = heightAt(step);
    for (let x = from; x <= to; x++) {
      low[x] = Math.min(low[x]!, h);
      high[x] = Math.max(high[x]!, h);
    }
    if (step === run.steps) break;
    steps[from]!++;
    if (!run.isDead(step)) continue;
    if (step < lead) {
      if (following !== null) continue;
      const { reason } = build!.stepAt(step);
      const shown =
        reason === GaveUp.CannotBeFilled || reason === GaveUp.NoPattern;
      (shown ? dead : other)[from]!++;
      continue;
    }
    const { slot, dead: emptied } = fill!.stepAt(step - lead);
    if (
      following === null ||
      slot === following.slot ||
      emptied === following.slot
    )
      dead[from]!++;
  }
  const crowded = dead.filter((n) => n > 0).length > W * 0.2;
  const look = (paint: string, stayed: string, marks: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext("2d");
    if (g === null) return canvas;
    g.fillStyle = paint;
    for (let x = 0; x < W; x++) {
      if (high[x]! < 0) continue;
      // Many steps share a pixel: solid up to the lowest of them, and lighter up to the highest.
      const [lo, hi] = [low[x]! * room, high[x]! * room];
      g.globalAlpha = 1;
      g.fillRect(x, room - lo, 1, lo);
      g.globalAlpha = 0.5;
      g.fillRect(x, room - hi, 1, hi - lo);
    }
    if (following === null && fill !== null) {
      const row = Math.min(4 * ratio, room / fill.deepest);
      g.globalAlpha = 1;
      for (const stay of fill.stays) {
        const x = placeOf(run, stay.from + lead) * W;
        const wide = placeOf(run, stay.to + lead) * W - x;
        g.fillStyle = stay.stays ? stayed : paint;
        g.fillRect(
          x,
          room - (stay.row + 1) * row,
          Math.max(0.6, wide),
          row + 0.3,
        );
      }
    }
    const wide = Math.max(1, Math.round(1.5 * ratio));
    for (let x = 0; x < W; x++) {
      const n = dead[x]! || other[x]!;
      if (n === 0) continue;
      const share = Math.min(1, (n / Math.max(1, steps[x]!)) * 1.4);
      g.fillStyle = dead[x]! > 0 ? paints.dead : paints.quiet;
      g.globalAlpha = (crowded ? 0.45 : 1) * marks * (0.35 + 0.65 * share);
      g.fillRect(x, H - lane, steps[x]! > 1 ? 1 : wide, lane);
    }
    return canvas;
  };
  return {
    past:
      following === null
        ? look(paints.past, paints.stayed, 1)
        : look(paints.words, paints.words, 1),
    ahead: look(paints.ahead, paints.ahead, 0.35),
  };
}
