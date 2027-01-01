// The lab's dressed puzzles that Crossy's own looks draw, as a Swift file: each look is a rule in packages/boards that
// runs where a puzzle is made, and the app holds no look. Run again after a look changes:
//
//   pnpm --filter @crossy/boards exec tsx "$PWD/apps/ios/scripts/dressed-samples.ts"
//
// The strips are a maker's, with nothing timed or cut: the lab does both on the device (CrossyBoards, Making/).
import { writeFileSync } from "node:fs";
import { current, windowBox } from "../../../packages/boards/src/looks/index";
import type { Grid } from "../../../packages/boards/src/looks/index";

const gridOf = (lines: readonly string[]): Grid => ({
  cols: lines[0]!.length,
  rows: lines.length,
  blocks: new Set(
    [...lines.join("")].flatMap((one, i) => (one === "#" ? [i] : [])),
  ),
});
/** The lab's own puzzle (Pictures/Lab/DressedPuzzle.swift). */
const FIFTEEN = gridOf([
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
/** The heaviest there is, for measuring: no words in it. */
const TWENTY_FIVE = gridOf(
  Array.from({ length: 25 }, (_, r) =>
    Array.from({ length: 25 }, (_, c) =>
      (r * 7 + c * 3) % 11 < 2 ? "#" : "A",
    ).join(""),
  ),
);

const samples = {
  current: current(FIFTEEN),
  windowBox: windowBox(FIFTEEN),
  windowBoxLarge: windowBox(TWENTY_FIVE),
};
const swift = `// Written by apps/ios/scripts/dressed-samples.ts. Do not edit.
// swift-format-ignore-file

#if DEBUG
    enum DressedLooks {
${Object.entries(samples)
  .map(
    ([name, strip]) =>
      `        static let ${name} = #"""\n            ${JSON.stringify(strip)}\n            """#`,
  )
  .join("\n")}
    }
#endif
`;
writeFileSync(
  new URL(
    "../Sources/CrossyUI/Pictures/Lab/DressedLooks.swift",
    import.meta.url,
  ),
  swift,
);
