// The pages of one puzzle on one paper: plan.ts asked, with the words measured in this browser as the page
// sets them. The two styles of page are laid out alike, and a plan is kept for what it is of.
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Puzzle } from "../domain/types";
import { planAnswers, planPages } from "./plan";
import type { Item, Measure, Paper, Plan } from "./plan";
import { PageHeader, PageItem } from "./PrintedPages";
import type { PageWords, Printable } from "./PrintedPages";

const PX_PER_MM = 96 / 25.4;
const heightOf = (el: Element | null): number =>
  el === null ? 0 : el.getBoundingClientRect().height / PX_PER_MM;

/** The faces of the page. One that has not loaded is measured as another, so they are asked for ahead. */
const FACES = [
  '400 10pt "Newsreader"',
  '500 25pt "Newsreader"',
  '600 10pt "Newsreader"',
  '500 8pt "Schibsted Grotesk"',
  '700 10pt "Schibsted Grotesk"',
];
export const loadFaces = (): Promise<unknown> =>
  Promise.all(
    FACES.map((face) => document.fonts?.load(face).catch(() => undefined)),
  );

/** Measures in a place of its own on the page, out of sight, for as long as `use` runs. */
function measuring<T>(
  puzzle: Puzzle,
  words: PageWords,
  use: (measure: Measure) => T,
): T {
  const items: Item[] = [
    { kind: "head", direction: "across" },
    ...puzzle.acrossClues.map((clue): Item => ({ kind: "clue", clue })),
    { kind: "head", direction: "down" },
    ...puzzle.downClues.map((clue): Item => ({ kind: "clue", clue })),
  ];
  const keyOf = (item: Item): string =>
    item.kind === "head"
      ? item.direction
      : `${item.clue.direction} ${item.clue.number}`;
  const host = document.createElement("div");
  host.className = "pp-measure";
  host.setAttribute("aria-hidden", "true");
  document.body.append(host);
  const root = createRoot(host);
  try {
    flushSync(() =>
      root.render(
        <div className="pp-sheet">
          <div data-measure="header">
            <PageHeader words={words} />
          </div>
          <div data-measure="copyright">
            <p className="pp-copyright">{words.copyright}</p>
          </div>
          <div data-measure="items" className="pp-column">
            {items.map((item) => (
              <PageItem key={keyOf(item)} item={item} />
            ))}
          </div>
        </div>,
      ),
    );
    const part = (name: string): HTMLElement =>
      host.querySelector<HTMLElement>(`[data-measure="${name}"]`)!;
    const list = part("items");
    const kept = new Map<string, ReadonlyMap<string, number>>();
    const at = (el: HTMLElement, width: number): HTMLElement => {
      el.style.width = `${width}mm`;
      return el;
    };
    return use({
      header: (width) => heightOf(at(part("header"), width)),
      copyright: (width) =>
        words.copyright === null
          ? null
          : heightOf(at(part("copyright"), width)),
      items: (asked, pt, width) => {
        const key = `${pt} ${width}`;
        let heights = kept.get(key);
        if (heights === undefined) {
          at(list, width).style.fontSize = `${pt}pt`;
          heights = new Map(
            items.map((item, i) => [keyOf(item), heightOf(list.children[i]!)]),
          );
          kept.set(key, heights);
        }
        return asked.map((item) => heights.get(keyOf(item))!);
      },
    });
  } finally {
    flushSync(() => root.unmount());
    host.remove();
  }
}

/** The pages on each of these papers. Draws, so it is never called while React does. */
export const layOut = (
  { puzzle, words, answers }: Printable,
  papers: readonly Paper[],
): readonly Plan[] =>
  measuring(puzzle, words, (measure) =>
    papers.map((paper) =>
      answers
        ? planAnswers(puzzle, paper, measure)
        : planPages(puzzle, paper, measure, words.link !== null),
    ),
  );

/** How many sheets print, or null when that depends on the paper, or on where the browser breaks a clue
 * that is longer than a sheet. */
export function sheetCount(plans: readonly Plan[]): number | null {
  if (plans.some((plan) => plan.sheets.some((sheet) => sheet.runs)))
    return null;
  const [first, ...rest] = plans.map((plan) => plan.sheets.length);
  return first !== undefined && rest.every((count) => count === first)
    ? first
    : null;
}
