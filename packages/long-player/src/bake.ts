// A back baked: the record let into the clay with who was there round it, and the edge every slab has (bed.ts), as
// the plan has it. One small shader lights it as the puzzle is turned. Pure, and meant for a worker.
import { Bed } from "./bed";
import type { Baked, OwnFace } from "./bed";
import { NUMBERS } from "./numbers";
import type { Plan } from "./plan";

export function bake(
  plan: Plan,
  dark: boolean,
  faces: readonly OwnFace[] = [],
  points: number = NUMBERS.points,
): Baked {
  const rise = points / 1000;
  const k = plan.scale * rise;
  const [wide, tall] = [plan.wide, plan.tall].map((v) => Math.round(v * rise));
  const bed = new Bed({
    ...{ wide: wide!, tall: tall!, k, rise, dark },
    from: [wide! / 2, tall! / 2],
  });
  const { winding, pieces } = plan;
  const pin = bed.record({ x: 0, y: 0, winding, pieces });
  for (const { x, y, slot } of plan.drops) bed.drop(x, y, slot);
  for (const placed of plan.words)
    bed.write(
      placed,
      faces.find((f) => f.words === placed.words && f.high === placed.high),
    );
  bed.roll();
  const share = (v: number): number => (v * k) / points;
  return {
    ...bed.baked(),
    pin: pin && [share(pin[0]), share(pin[1]), share(NUMBERS.pin.r)],
  };
}
