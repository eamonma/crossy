import console from "node:console";
import { globSync, readFileSync } from "node:fs";
import process from "node:process";

const checks = [
  [
    "Use the browser assertion timeout, not the length of an animation",
    /\.(?:toHaveAttribute|toHaveCount|toBeVisible|toBeHidden)\([^;{}]*\{\s*timeout:\s*(?:[12]_?\d{3}\b|\d{1,3}\b|lasts\([^)]+\)\s*-)/g,
  ],
  [
    "Wait for the result, not a sleep or a frame count",
    /^[ \t]*(?:try\?? await Task\.sleep\(|Thread\.sleep\(|delay\(|await (?:sleep|delay|frames|pauseFor)\(|await new Promise[^\n]*setTimeout\(\w+,)[^\n]*\n\s*(?:XCTAssert|assert[A-Z]|expect\()/gm,
    {
      "e2e/src/boards.spec.ts": 2,
      "e2e/src/endgamePersonalities.spec.ts": 2,
      "e2e/src/endgameTaken.spec.ts": 1,
      "e2e/src/shows.spec.ts": 2,
      "apps/session/src/session.integration.test.ts": 1,
      "apps/web/src/studio/store/openPuzzle.test.ts": 1,
      "apps/web/src/studio/account/makerPuzzles.test.ts": 8,
      "apps/ios/Tests/CrossyAPITests/PicturesTests.swift": 2,
      "apps/ios/Tests/CrossyStudioDeskTests/HostTests.swift": 1,
      "apps/ios/Tests/CrossyStudioUITests/StudioDoorTests.swift": 2,
      "apps/ios/Tests/CrossyUITests/Ending/PuzzleEndingTests.swift": 3,
      "apps/ios/Tests/CrossyUITests/Pictures/RoomPicturesTests.swift": 2,
    },
  ],
  [
    "Use waitFor from @crossy/waits: vi.waitFor gives up after one second, which a loaded machine takes",
    /\bvi\s*\.\s*wait(?:For|Until)\b/g,
  ],
  [
    "Drive a clock or count work instead of timing the machine",
    /expect\((?:Date|performance)\.now\(\) - [^)]+\)\.toBeLessThan/g,
    {
      "apps/api/src/pictures/clean.test.ts": 1,
      "apps/api/src/puzzles/files.hostile.test.ts": 1,
      "apps/slop/src/main.test.ts": 1,
      "apps/slop/src/maker.test.ts": 1,
      "packages/fill/src/lookup.test.ts": 1,
    },
  ],
  [
    "Check fields or remove generated IDs before matching short hex text",
    /expect\((?:await )?(?:JSON\.stringify\((?:view|body|answer|response)\)|[\w.]+\.(?:allRaw|join|content|text)\(\))\)\.not\.toMatch\(\s*\/(?:[^/\n]*\|)?[a-f0-9]{2,6}(?=\||\/)/gi,
  ],
  [
    "Hold one operation at a gate or accept either winner",
    /expect\(await Promise\.race\(/g,
    { "apps/slop/src/endings.test.ts": 1 },
  ],
  [
    "Keep the handle and clear the timer or close the page at teardown",
    /^[ \t]*(?:(?:window\.)?setInterval\((?!fn\b)|await \w+\.newPage\(\);)/gm,
  ],
];

const files = globSync(
  [
    "{apps,packages,e2e}/**/*.{spec,test,test-util}.{ts,tsx}",
    "apps/ios/Tests/**/*.swift",
    "apps/android/**/src/*[tT]est*/**/*.kt",
  ],
  { exclude: ["**/node_modules/**", "**/build/**", "**/dist/**"] },
);
for (const file of files) {
  const text = readFileSync(file, "utf8");
  for (const [message, pattern, existing = {}] of checks) {
    let left = existing[file] ?? 0;
    for (const match of text.matchAll(pattern)) {
      if (left-- > 0) continue;
      if (match[0].includes("Date.now") && text.includes("vi.useFakeTimers("))
        continue;
      if (
        match[0].includes("setTimeout") &&
        /for \([^\n]*\)\s*$/.test(text.slice(0, match.index))
      )
        continue;
      const line = text.slice(0, match.index).split("\n").length;
      console.error(`${file}:${line}: ${message}`);
      process.exitCode = 1;
    }
  }
}
