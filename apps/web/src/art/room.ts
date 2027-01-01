// How much room there is round a board, for what is drawn past the grid.

/** In px, and never less than none. */
export type Room = readonly [
  top: number,
  right: number,
  bottom: number,
  left: number,
];

const [EDGE, FOOT] = [0.025, 0.065];
/** The on-screen keys as the solve left them, which stand until the finish begins (endgame/EndgameRoom.tsx). */
const KEYS = ".er-handover-keys";

/** How far each side of the board is from what stands next to it: the room's other places on a desk, and what
 * scrolls the board on a phone. The row under the board gives up half of itself, since it has nothing at its top
 * edge. Places that are `gone` while this is asked, and what scrolls the board then, are no neighbors. */
export function roomRound(board: Element, gone: readonly string[] = []): Room {
  const at = board.getBoundingClientRect();
  let [top, right, bottom, left] = [Infinity, Infinity, Infinity, Infinity];
  const within = (box: DOMRect): void => {
    // A place that lends its children to the frame has no box of its own.
    if (box.width === 0) return;
    top = Math.min(top, at.top - box.top);
    right = Math.min(right, box.right - at.right);
    bottom = Math.min(bottom, box.bottom - at.bottom);
    left = Math.min(left, at.left - box.left);
  };
  within(document.documentElement.getBoundingClientRect());
  // A TV may cut off its edges, and a line of its own stands at its foot.
  const tv = board.closest(".tv")?.getBoundingClientRect();
  if (tv !== undefined)
    within(
      new DOMRect(
        tv.x + tv.width * EDGE,
        tv.y + tv.height * EDGE,
        tv.width * (1 - 2 * EDGE),
        tv.height * (1 - EDGE - FOOT),
      ),
    );
  const frame = board.closest(".solve-frame");
  const stage = board.closest(".board-stage");
  if (frame !== null) within(frame.getBoundingClientRect());
  if (stage !== null && gone.length === 0)
    within(stage.getBoundingClientRect());
  for (const place of frame?.querySelectorAll(`[data-place], ${KEYS}`) ?? []) {
    const name = place.getAttribute("data-place") ?? "keys";
    if (place.contains(board) || gone.includes(name)) continue;
    const box = place.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    const spare = name === "tray" ? box.height / 2 : 0;
    if (box.left < at.right && box.right > at.left) {
      if (box.bottom <= at.top + 1) top = Math.min(top, at.top - box.bottom);
      if (box.top >= at.bottom - 1)
        bottom = Math.min(bottom, box.top + spare - at.bottom);
    }
    if (box.top < at.bottom && box.bottom > at.top) {
      if (box.right <= at.left + 1) left = Math.min(left, at.left - box.right);
      if (box.left >= at.right - 1)
        right = Math.min(right, box.left - at.right);
    }
  }
  return [
    Math.max(0, top),
    Math.max(0, right),
    Math.max(0, bottom),
    Math.max(0, left),
  ];
}
