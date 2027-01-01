// Three grids to draw on, each with its answers.
import type { Solved } from "./svg.test-util";

const read = (lines: readonly string[]): Solved => {
  const letters = [...lines.join("")];
  return {
    cols: lines[0]!.length,
    rows: lines.length,
    blocks: new Set(letters.flatMap((one, i) => (one === "#" ? [i] : []))),
    letters,
  };
};
export const FIFTEEN = read([
  "VATS###HASH#WAY",
  "EXACT##ILLUMINE",
  "GENRES#SEALANTS",
  "ASSURED##BAR###",
  "###FRUIT###CANT",
  "SETFORTH###OBOE",
  "OUR#RACE###NOUN",
  "CROSSTHATBRIDGE",
  "COPA###LURE#EAT",
  "EPIC###PROTESTS",
  "RACK###SKIRT###",
  "###FIT##SLACKER",
  "STRUDELS#SCHEME",
  "IWILLNOT##TEEMS",
  "BOD#EDGY###SPAT",
]);
export const FIVE = read(["#CAB#", "HARES", "OVERT", "PESTO", "#ROE#"]);
/** No black square at all, for a look that is made of them. */
export const PLAIN = read(["CAR", "AGE", "TEN"]);
