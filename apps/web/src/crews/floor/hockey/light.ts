// The light over a rink (design/crews/AIR-HOCKEY.md, "The light"): one large soft lamp nearly overhead, a little to one
// side so that round things stay round. The twin of the iPhone's FloorLight.even. Pure.
import { add, mix, times, unit } from "../math";
import type { V3 } from "../math";
import type { Light } from "../painter";

const ABOVE = unit([-0.36, 0.3, 0.95]);
/** The day's is no brighter than the floor was, or the glass would have nothing left to be brighter than. */
const DAY = {
  lamp: [0.46, 0.45, 0.43],
  sky: [0.53, 0.535, 0.55],
  earth: [0.42, 0.42, 0.42],
} as const;
const NIGHT = {
  lamp: [0.2, 0.2, 0.21],
  sky: [0.27, 0.285, 0.33],
  earth: [0.12, 0.125, 0.15],
} as const;
const [MORE, LESS] = [1.35, 0.84];

const toward = (a: V3, b: V3, e: number): V3 => [
  mix(a[0], b[0], e),
  mix(a[1], b[1], e),
  mix(a[2], b[2], e),
];
/** So much of the way from the floor's own light to that one. */
export function evened(light: Light, e: number, dark: boolean): Light {
  if (e <= 0) return light;
  const { lamp, sky, earth } = dark ? NIGHT : DAY;
  return {
    ...light,
    sun: unit(add(light.sun, add(ABOVE, light.sun, -1), e)),
    sunCol: toward(light.sunCol, times(lamp, MORE), e),
    sky: toward(light.sky, times(sky, LESS), e),
    earth: toward(light.earth, times(earth, LESS), e),
    lampCol: times(light.lampCol, 1 - e * (dark ? 0.84 : 1)),
  };
}
