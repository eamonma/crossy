// Print's font, measured with a canvas where there is one.
import { createPrintedLines } from "@crossy/studio-desk";
import type { PrintedLines } from "@crossy/studio-desk";

const FONT = '400 12px "Newsreader", Georgia, serif';

let measure: PrintedLines | undefined;
export const printedLines: PrintedLines = (text) => {
  if (measure === undefined) {
    const context = globalThis.document
      ?.createElement("canvas")
      .getContext("2d");
    if (context) context.font = FONT;
    measure = createPrintedLines(
      context ? (part) => context.measureText(part).width : undefined,
    );
  }
  return measure(text);
};
