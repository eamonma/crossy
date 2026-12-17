// Prototype only (`?demo=titles`). Place cards' wings: each card beside the board, on the side its
// squares are on, as near their height as the cards around it allow. Pure.

/** The tops of cards stacked in a wing from `top` to `bottom`: each centred on its anchor where it
 * can be, in anchor order, `gap` apart, pulled up from the bottom when the wing runs out. Returned
 * in the order given. */
export function stack(
  items: readonly { readonly anchor: number; readonly height: number }[],
  top: number,
  bottom: number,
  gap: number,
): number[] {
  const order = items
    .map((_, i) => i)
    .sort((a, b) => (items[a]?.anchor ?? 0) - (items[b]?.anchor ?? 0) || a - b);
  const tops = new Array<number>(items.length).fill(0);
  let end = top - gap;
  for (const i of order) {
    const it = items[i]!;
    const t = Math.max(it.anchor - it.height / 2, end + gap, top);
    tops[i] = t;
    end = t + it.height;
  }
  let limit = bottom;
  for (const i of [...order].reverse()) {
    const it = items[i]!;
    const t = Math.min(tops[i]!, limit - it.height);
    tops[i] = Math.max(t, top);
    limit = tops[i]! - gap;
  }
  return tops;
}

/** Which wing each card takes, from its squares' centre across the board (0 left, 1 right): the
 * half it is on, and when a wing would hold more than `most`, the cards nearest the middle cross. */
export function sideOf(
  across: readonly number[],
  most: number,
): ("left" | "right")[] {
  const side = across.map((x): "left" | "right" =>
    x < 0.5 ? "left" : "right",
  );
  const balance = (from: "left" | "right", to: "left" | "right"): void => {
    const here = side
      .map((s, i) => (s === from ? i : -1))
      .filter((i) => i !== -1)
      .sort(
        (a, b) =>
          Math.abs((across[a] ?? 0) - 0.5) - Math.abs((across[b] ?? 0) - 0.5),
      );
    let over = here.length - most;
    for (const i of here) {
      if (over <= 0) break;
      if (side.filter((s) => s === to).length >= most) break;
      side[i] = to;
      over -= 1;
    }
  };
  balance("left", "right");
  balance("right", "left");
  return side;
}
