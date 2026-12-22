// The grid written straight to its nodes, for a layer that changes many times a second.
import { paintRebus, rebusFace } from "./parts/rebusFace";
import { xOf, yOf } from "./units";
import type { Shape } from "./units";

const SVG_NS = "http://www.w3.org/2000/svg";
/** One letter's face: the same for every letter, so writing one over another is one text write. */
const SINGLE = rebusFace("A");

/**
 * Letters over squares, one <text> a square, kept from call to call. Each call takes every letter
 * and writes only the squares that differ from the last. The group carries the paint and the text's
 * alignment.
 */
export function letterPool(
  group: SVGGElement,
  shape: Shape,
): (letters: ReadonlyMap<number, string>) => void {
  const nodes = new Map<number, SVGTextElement>();
  const shown = new Map<number, string>();

  const write = (square: number, value: string) => {
    let node = nodes.get(square);
    if (node === undefined) {
      node = group.ownerDocument.createElementNS(SVG_NS, "text");
      nodes.set(square, node);
      group.append(node);
      place(node, square);
    }
    const before = shown.get(square) ?? "";
    if (value.length > 1)
      paintRebus(node, value, xOf(shape, square), yOf(shape, square));
    else {
      if (before.length > 1) place(node, square);
      node.textContent = value;
    }
  };
  const place = (node: SVGTextElement, square: number) => {
    node.setAttribute("x", String(xOf(shape, square) + SINGLE.x));
    node.setAttribute("y", String(yOf(shape, square) + SINGLE.baselines[0]!));
    node.setAttribute("font-size", String(SINGLE.size));
    node.removeAttribute("letter-spacing");
  };

  return (letters) => {
    for (const [square, value] of letters) {
      if (shown.get(square) === value) continue;
      write(square, value);
      shown.set(square, value);
    }
    if (shown.size === letters.size) return;
    for (const square of shown.keys())
      if (!letters.has(square)) {
        write(square, "");
        shown.delete(square);
      }
  };
}
