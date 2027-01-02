// A room's screen only gets smaller. Each feature goes in a module of its own and the screen says where it stands
// (apps/web/src/ui/checkVote is the pattern), so a number here goes down and never up.
import console from "node:console";
import { readFileSync } from "node:fs";
import process from "node:process";

const screens = [
  {
    file: "apps/ios/Sources/CrossyUI/SolveScreen.swift",
    lines: 1891,
  },
  {
    file: "apps/web/src/LiveApp.tsx",
    lines: 2227,
  },
  {
    file: "apps/android/ui/src/main/kotlin/crossy/ui/RoomScreen.kt",
    lines: 1801,
  },
];

for (const { file, lines } of screens) {
  const now = readFileSync(file, "utf8").split("\n").length - 1;
  if (now === lines) continue;
  console.error(
    now > lines
      ? `${file}: ${now} lines, and it may have ${lines}. Put what you are adding in a module of its own`
      : `${file}: ${now} lines now. Write ${now} in scripts/room-screen-lines.mjs, so it cannot grow back`,
  );
  process.exitCode = 1;
}
