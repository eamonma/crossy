// The lab's puzzles that end with a show, as a Swift file: the website's own (apps/web/src/demo/shows.json), read by
// path and written whole. The file it writes is for debug builds alone. Run again after the website's change:
//
//   pnpm --filter @crossy/ios show-samples
import { readFileSync, writeFileSync } from "node:fs";

const shows: unknown = JSON.parse(
  readFileSync(
    new URL("../../web/src/demo/shows.json", import.meta.url),
    "utf8",
  ),
);
writeFileSync(
  new URL("../Sources/CrossyUI/Pictures/Lab/ShowFiles.swift", import.meta.url),
  `// Written by apps/ios/scripts/show-samples.ts. Do not edit.
// swift-format-ignore-file

#if DEBUG
    enum ShowFiles {
        static let all = #"""
            ${JSON.stringify(shows)}
            """#
    }
#endif
`,
);
