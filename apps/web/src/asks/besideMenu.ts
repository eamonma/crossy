// How far the crews' menu moves back over the one it came from. The menu component puts one menu beside
// another and turns to the other side at the window's edge, and on a phone neither side has the room.
const EDGE = 8;

export function overMenu(
  row: { readonly left: number; readonly right: number },
  width: number,
  wide: number,
): number {
  const fits = row.right + width <= wide - EDGE || row.left - width >= EDGE;
  return fits ? 0 : wide - EDGE - width - row.right;
}
