// The Studio with a puzzle of its own, and a filler whose seed is chosen, so a run can be watched
// more than once. Everything else is what a maker has. Dev only (replay.html). Its words are for us,
// so they are not in the catalog.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CommandMenuProvider } from "../../../commands/CommandMenuProvider";
import { ThemeProvider } from "../../../ui/useTheme";
import type { FillPort } from "../../contracts";
import { drawn } from "../../contracts/fakes";
import { createStudioDevice } from "../../device";
import Studio from "../../Studio";
import { makePuzzle } from "../../home/newPuzzle";
import "../../../styles.css";

const TIGHT = [
  "....#.....#....",
  "....#.....#....",
  "....#.....#....",
  ".........#.....",
  "####...##......",
  "......#....#...",
  "....##......###",
  "...............",
  "###......##....",
  "...#....#......",
  "......##...####",
  ".....#.........",
  "....#.....#....",
  "....#.....#....",
  "....#.....#....",
];
const THEMED = TIGHT.map(
  (row, r) =>
    ({ 3: "EARLYBIRD#.....", 7: "CIRCADIANRHYTHM", 11: ".....#NIGHTOWLS" })[
      r
    ] ?? row,
);
const SUNDAY = [
  "....###....##...#....",
  "......#....##........",
  "............#........",
  ".......##.....##.....",
  "...#.....#...#.......",
  ".....#.......#.......",
  "#....#.......#.......",
  "....#.....##......###",
  "......##.......#....#",
  "......#........###...",
  "...#....#...#....#...",
  "...###........#......",
  "#....#.......##......",
  "###......##.....#....",
  ".......#.......#....#",
  ".......#.......#.....",
  ".......#...#.....#...",
  ".....##.....##.......",
  "........#............",
  "........##....#......",
  "....#...##....###....",
];
const THEME = ["SNOWGLOBE", "WINTERSOLSTICE", "SLEIGHBELLS"];
const RUNS = {
  easy: { rows: TIGHT, minScore: 50, seed: 1, ms: 5000 },
  hard: { rows: THEMED, minScore: 60, seed: 1, ms: 5000 },
  sunday: { rows: SUNDAY, minScore: 60, seed: 2, ms: 45_000 },
  build: { rows: null, minScore: 50, seed: 4, ms: 9000 },
} as const;

const params = new URLSearchParams(window.location.search);
if (params.get("theme") === "dark")
  document.documentElement.setAttribute("data-theme", "dark");
const run = RUNS[(params.get("run") ?? "easy") as keyof typeof RUNS];

const device = createStudioDevice();
const seeded = (fill: FillPort): FillPort => ({
  ...fill,
  autofill: (request) =>
    fill.autofill({ ...request, seed: run.seed, budgetMs: run.ms }),
  buildAround: (request) =>
    fill.buildAround({ ...request, seed: run.seed, budgetMs: run.ms }),
});
const made =
  run.rows === null
    ? makePuzzle({
        cols: 15,
        rows: 15,
        symmetry: "rotational",
        theme: THEME.join("\n"),
      })
    : drawn(run.rows, { symmetry: "rotational", preset: "american" });
const id = await device.repository.create({
  ...made,
  autofill: { ...made.autofill, minScore: run.minScore },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <CommandMenuProvider>
        <Studio
          puzzleId={id}
          params={params}
          navigate={() => {}}
          device={{
            ...device,
            services: {
              ...device.services,
              fill: seeded(device.services.fill),
            },
          }}
        />
      </CommandMenuProvider>
    </ThemeProvider>
  </StrictMode>,
);
