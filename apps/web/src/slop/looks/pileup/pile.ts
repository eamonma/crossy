// What has landed by now, worked out from the scenes so far: the page starts nearly calm, every scene adds
// more than the last, and what has landed stays. More scenes only ever add to the end of the list.
import type { Scene, Step } from "../look";
import { BURST_KINDS } from "../kit/Burst";
import type { BurstKind } from "../kit/Burst";
import { card, dice } from "../kit/deal";
import type { PictureName } from "../kit/pictures";
import { SEALS } from "../kit/seals";

export interface Landed {
  readonly key: string;
  /** Over what the puzzle is, or round the board. */
  readonly where: "window" | "stage";
  /** Its middle, in hundredths of where it is. */
  readonly x: number;
  readonly y: number;
  readonly turn: number;
  /** In hundredths of the shorter side. */
  readonly size: number;
  /** Which of its scene it is, so that a scene's things land one after another. */
  readonly nth: number;
  /** It was here before this screen was. */
  readonly before: boolean;
  readonly what:
    | { readonly is: "burst"; readonly text: string; readonly kind: BurstKind }
    | {
        readonly is: "picture";
        readonly of: PictureName;
        readonly round: boolean;
      }
    | { readonly is: "arrow" };
}

export const HEAT: Readonly<Record<Step, number>> = {
  ahead: 0,
  finding: 0.12,
  placing: 0.36,
  writing: 0.66,
  checking: 0.88,
  ready: 1,
  over: 0.15,
};
/** How much a scene brings, and for how many scenes: a step that goes on for minutes fills up and stops. */
const BRINGS: Readonly<Record<Step, readonly [each: number, scenes: number]>> =
  {
    ahead: [1, 3],
    finding: [1, 5],
    placing: [2, 5],
    writing: [3, 6],
    checking: [4, 5],
    ready: [0, 0],
    over: [0, 0],
  };
const OF: Readonly<Record<Step, readonly PictureName[]>> = {
  ahead: ["jury", "cart", "king", "shuttle"],
  finding: ["muse", "sun", "marlin", "cherub"],
  placing: ["strongman", "fountain", "shuttle", "lid", "car"],
  writing: ["octopus", "cherub", "books", "singer", "astronaut", "fork"],
  checking: ["judge", "jury", "lobster", "lawyer", "marlin", "books"],
  ready: ["fountain"],
  over: ["fork"],
};
/** Places round the board, in hundredths of it. */
const RIM = [
  [-11, 10],
  [-12, 62],
  [111, 30],
  [24, 111],
  [-11, 36],
  [111, 78],
  [70, 112],
  [-12, 88],
  [47, 111],
  [111, 54],
  [3, 111],
  [111, 6],
] as const;
/** Spread out, and never twice the same: Halton's numbers. */
function spread(i: number, base: number): number {
  let f = 1;
  let r = 0;
  for (let n = i; n > 0; n = Math.floor(n / base)) {
    f /= base;
    r += f * (n % base);
  }
  return r;
}

export function pileOf(scenes: readonly Scene[], deal: number): Landed[] {
  const roll = dice(deal ^ 0x5ea1);
  const out: Landed[] = [];
  const used = new Map<string, number>();
  const next = <Card>(name: string, deck: readonly Card[]): Card => {
    const n = used.get(name) ?? 0;
    used.set(name, n + 1);
    return card(deck, deal, n);
  };
  let spot = Math.floor(roll() * 20) + 1;
  let rim = Math.floor(roll() * RIM.length);
  scenes.forEach((scene, k) => {
    const { step, suit, inStep, before } = scene;
    const [each, most] = BRINGS[step];
    if (inStep >= most) return;
    const heat = HEAT[step];
    for (let nth = 0; nth < each; nth += 1) {
      const [turn, chance, more] = [roll() - 0.5, roll(), roll()];
      const base = { key: `${k}.${nth}`, nth, before };
      if ((out.length + 1) % 3 === 0) {
        const [x, y] = RIM[(rim += 1) % RIM.length]!;
        // Beside the board there is little room, and a word cut off reads as a fault.
        const arrow = chance > 0.6;
        out.push({
          ...base,
          where: "stage",
          x,
          y,
          turn: arrow ? 0 : turn * 40,
          size: arrow ? 15 : 19 + heat * 5,
          what: arrow
            ? { is: "arrow" }
            : {
                is: "picture",
                of: next(`${step} picture`, OF[step]),
                round: more > 0.5,
              },
        });
        continue;
      }
      spot += 1;
      const picture = nth === 0 && inStep % 3 !== 1;
      out.push({
        ...base,
        where: "window",
        // A picture is large, and half of one off the page is no picture.
        x: picture ? 20 + spread(spot, 2) * 60 : 8 + spread(spot, 2) * 84,
        y: 8 + spread(spot, 3) * 84,
        turn: turn * 36,
        size: (picture ? 46 : 32) + heat * 16 + more * 8,
        what: picture
          ? {
              is: "picture",
              of: next(`${step} picture`, OF[step]),
              round: chance > 0.45,
            }
          : {
              is: "burst",
              text: next(suit, SEALS[suit]),
              kind: BURST_KINDS[Math.floor(chance * BURST_KINDS.length)]!,
            },
      });
    }
  });
  return out;
}
