// What a selector styles: the last thing it names, seen through nesting, lists and :is().
import type { AtRule, Container, Rule } from "postcss";
import parser, { type Node, type Selector } from "postcss-selector-parser";

/** One thing a selector styles. */
export interface Target {
  /** The raw element it names, or null. */
  element: string | null;
  /** The system component's slot it names (`data-slot`), or null. */
  part: string | null;
  classes: readonly string[];
  /** The element or the slot, with any pseudo-element, as a finding shows it. */
  shown: string;
  /** The focus pseudo-class anywhere in the selector, or null. */
  focus: string | null;
}

/** A rule's selectors with every rule it is nested in written out. */
export function fullSelectors(rule: Rule): string[] {
  let outer: Container | AtRule | undefined = rule.parent as Container;
  while (outer?.type === "atrule") outer = outer.parent as Container;
  if (outer?.type !== "rule") return rule.selectors;
  return fullSelectors(outer as Rule).flatMap((parent) =>
    rule.selectors.map((selector) =>
      selector.includes("&")
        ? selector.replaceAll("&", parent)
        : `${parent} ${selector}`,
    ),
  );
}

/** Everything one selector styles. `.a :is(button, .b)` styles a button and a .b. */
export function targets(selector: string): Target[] {
  const found: Target[] = [];
  const root = parser().astSync(selector);
  const focus =
    /:focus(-visible|-within)?(?![\w-])/.exec(selector)?.[0] ?? null;
  root.each((one) => {
    for (const nodes of lastCompounds(one)) found.push(target(nodes, focus));
  });
  return found;
}

/** The nodes after the last combinator, once for each alternative an :is() or :where() among them gives. */
function lastCompounds(selector: Selector): Node[][] {
  const { nodes } = selector;
  const last = nodes.slice(nodes.findLastIndex(parser.isCombinator) + 1);
  let compounds: Node[][] = [[]];
  for (const node of last) {
    const ways =
      parser.isPseudo(node) && /^:(is|where)$/.test(node.value)
        ? node.nodes.flatMap(lastCompounds)
        : [[node]];
    compounds = compounds.flatMap((so) => ways.map((way) => [...so, ...way]));
  }
  return compounds;
}

function target(nodes: readonly Node[], focus: string | null): Target {
  const element = nodes.find(parser.isTag)?.value ?? null;
  const slot = nodes.find(
    (node) => parser.isAttribute(node) && node.attribute === "data-slot",
  );
  const part =
    slot !== undefined && parser.isAttribute(slot)
      ? (slot.value ?? null)
      : null;
  const pseudo = nodes.find(parser.isPseudoElement)?.value ?? "";
  return {
    element,
    part,
    classes: nodes.filter(parser.isClassName).map((node) => node.value),
    shown: `${part === null ? (element ?? "") : `[data-slot="${part}"]`}${pseudo}`,
    focus,
  };
}
