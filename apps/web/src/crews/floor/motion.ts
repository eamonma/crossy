// The two ways anything on the floor moves toward where it is going. Pure.

/** A spring, stepped: `hz` how quick, `damp` how much of the swing is taken out. The value, and its speed. */
export function spring(
  x: number,
  v: number,
  to: number,
  hz: number,
  damp: number,
  dt: number,
): [number, number] {
  const w = hz * Math.PI * 2;
  const speed =
    (v + w * w * (to - x) * dt) / (1 + 2 * damp * w * dt + w * w * dt * dt);
  return [x + speed * dt, speed];
}

/** From nought to one, at rest at both ends. */
export const swept = (t: number): number =>
  t * t * t * (10 - 15 * t + 6 * t * t);

/** Goes to `to` without passing it. */
export const ease = (v: number, to: number, rate: number, dt: number): number =>
  v + (to - v) * (1 - Math.exp(-dt * rate));
