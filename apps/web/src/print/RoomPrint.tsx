// Printing from a room. The page is put in the document when the browser says that it is about to print,
// by the Print button or by the browser's own command alike, so what prints is the puzzle's pages and
// never the screen: every clue, whatever the screen shows, and no letter anybody typed (INV-6). The
// button goes by the options (PrintOptions.tsx); the browser's command prints the everyday page.
//
// A browser says what paper it has only to a stylesheet, once it is printing, so the pages for A4 and for
// Letter are both there and print.css shows one of them. On an iPhone or an iPad every browser keeps the
// edges of the paper for itself, so there the page is made for what is left.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import type { Puzzle } from "../domain/types";
import { layOut, loadFaces } from "./layOut";
import { PAPERS } from "./plan";
import type { Paper, Plan } from "./plan";
import { PrintedPages } from "./PrintedPages";
import type { PageWords, Printable } from "./PrintedPages";
import { EVERYDAY } from "./styles";
import type { PageStyle } from "./styles";

const keepsTheEdges = (): boolean =>
  typeof CSS !== "undefined" &&
  (CSS.supports?.("-webkit-touch-callout", "none") ?? false);
/** The papers this browser may have. */
const papers = (): readonly Paper[] =>
  keepsTheEdges() ? [PAPERS.inside] : [PAPERS.a4, PAPERS.letter];

/** A room's blank pages, for somebody who may be offered Print and for whoever uses the browser's own. */
export function useRoomPages({
  puzzle,
  words: { title, byline, copyright, link },
}: {
  puzzle: Puzzle;
  words: PageWords;
}): readonly Printable[] {
  return useMemo(
    () => [{ puzzle, words: { title, byline, copyright, link } }],
    [puzzle, title, byline, copyright, link],
  );
}

const laidOut = new WeakMap<Printable, readonly Plan[]>();
/** The pages for each paper, laid out the first time they are asked for. */
export function plansOf(printable: Printable): readonly Plan[] {
  let plans = laidOut.get(printable);
  if (plans === undefined) {
    plans = layOut(printable, papers());
    laidOut.set(printable, plans);
  }
  return plans;
}

/** The style the next print is in, when it is the button's. */
let asked: PageStyle | null = null;
/** Open the browser's print window for the room on the screen, in this style. */
export function printIn(style: PageStyle): void {
  asked = style;
  let over = false;
  const ended = (): void => {
    over = true;
    window.removeEventListener("afterprint", ended);
    if (returned) asked = null;
  };
  // Some browsers say that printing is over each time the window draws the page again, so the style holds
  // until both the print is over and this call is.
  let returned = false;
  window.addEventListener("afterprint", ended);
  window.print();
  returned = true;
  if (over) asked = null;
}

export const RoomPrint = (room: { puzzle: Puzzle; words: PageWords }) => (
  <PrintOnRequest pages={useRoomPages(room)} />
);

/** What prints, for as long as this is on the page, one thing after another. */
export function PrintOnRequest({ pages }: { pages: readonly Printable[] }) {
  const [printing, setPrinting] = useState<PageStyle | null>(null);
  const latest = useRef(pages);
  latest.current = pages;
  useEffect(() => {
    void loadFaces();
    const root = document.documentElement;
    const begin = (): void => {
      latest.current.forEach(plansOf);
      flushSync(() => setPrinting(asked ?? EVERYDAY));
      root.dataset["printing"] = "";
    };
    const end = (): void => {
      delete root.dataset["printing"];
      setPrinting(null);
    };
    window.addEventListener("beforeprint", begin);
    window.addEventListener("afterprint", end);
    return () => {
      window.removeEventListener("beforeprint", begin);
      window.removeEventListener("afterprint", end);
      end();
    };
  }, []);
  if (printing === null) return null;
  return createPortal(
    <div className="print-root" aria-hidden>
      {/* The page's own margins are in the layout. The paper is left to whoever has the printer. */}
      <style>{"@page { size: portrait; margin: 0 }"}</style>
      {papers().map(({ name }, i) => (
        <div key={name} className="print-paper" data-paper={name}>
          {pages.map((one, k) => (
            <PrintedPages
              key={k}
              {...one}
              plan={plansOf(one)[i]!}
              ink={printing.ink}
            />
          ))}
        </div>
      ))}
    </div>,
    document.body,
  );
}
