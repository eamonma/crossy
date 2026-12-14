// The gaze toward a point, on its own so the finish wake's chooser (in the main bundle) can use it
// without pulling in the rig (which loads with him, lazily).

/**
 * The gaze toward a point `dx`, `dy` from his face (y down, any unit). `reach`: how far away, in
 * the same unit, his eyes hit their stops. Never quite at the stop, so the pupil keeps a sliver of
 * white. A gaze vector is x to our right and z up, each -1..1.
 */
export function gazeToward(
  dx: number,
  dy: number,
  reach: number,
): [number, number] {
  const d = Math.hypot(dx, dy);
  if (d === 0) return [0, 0];
  const amt = Math.min(1, d / reach) * 0.92;
  return [(dx / d) * amt, (-dy / d) * amt];
}
