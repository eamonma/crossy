// The autofill lab: every question the port takes, asked by hand on a real grid, with what came
// back and how long it took. Dev only (lab.html). Its words are for us, so they are not in the
// catalog, and its board is a stand-in for the Studio's.
import {
  BuildTracePlayer,
  TracePlayer,
  type BuildProgress,
  type BuildResult,
  type FillProgress,
  type FillRequest,
  type FillResult,
  type Place,
  type Survey,
} from "@crossy/fill";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import "../../styles.css";
import { openFill, type FillClient } from ".";

const THEMED = [
  "....#.....#....",
  "....#.....#....",
  "....#.....#....",
  "EARLYBIRD#.....",
  "####...##......",
  "......#....#...",
  "....##......###",
  "CIRCADIANRHYTHM",
  "###......##....",
  "...#....#......",
  "......##...####",
  ".....#NIGHTOWLS",
  "....#.....#....",
  "....#.....#....",
  "....#.....#....",
];
const GRIDS: Record<string, string[]> = {
  "Three theme entries": THEMED,
  "No theme entries": THEMED.map((r) => r.replace(/[A-Z]/g, ".")),
  "Can't be filled": THEMED.map((r, i) => (i === 0 ? `QX${r.slice(2)}` : r)),
  "Runs out of time": Array.from({ length: 15 }, () => ".".repeat(15)),
  Mini: ["#...#", ".....", ".....", ".....", "#...#"],
};
const THEMES: Record<string, { size: number; words: string[]; most?: number }> =
  {
    "9 by 9": { size: 9, words: ["BRISTOL", "GNOCCHI", "MARGO", "OSCAR"] },
    "11 by 11": { size: 11, words: ["EARLYBIRD", "NIGHTOWLS", "SUNRISE"] },
    "15 by 15": {
      size: 15,
      words: ["EARLYBIRD", "CIRCADIANRHYTHM", "NIGHTOWLS"],
      most: 42,
    },
    "No such grid": { size: 5, words: ["ZEBRA", "QUILT", "JUMBO"] },
  };

let asked = 0;
const nameOf = (p: Place) =>
  `${p.dir === "across" ? "Across" : "Down"} at row ${p.row + 1}, column ${p.col + 1}`;

/** The longest wait between two frames, which is how long the page did not answer. */
function useLongestFrame() {
  const [longest, setLongest] = useState(0);
  const worst = useRef(0);
  useEffect(() => {
    let last = performance.now();
    let id = requestAnimationFrame(function tick(now) {
      if (now - last > worst.current) setLongest((worst.current = now - last));
      last = now;
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, []);
  return [longest, () => setLongest((worst.current = 0))] as const;
}

function FillLab() {
  const [rows, setRows] = useState(THEMED);
  const [shown, setShown] = useState<Map<number, string>>(new Map());
  const [log, setLog] = useState<string[]>([]);
  const [view, setView] = useState<Survey | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [entry, setEntry] = useState<Place>({ dir: "across", row: 0, col: 0 });
  const [seed, setSeed] = useState(1);
  const [longest, resetLongest] = useLongestFrame();
  const fill = useRef<FillClient | null>(null);
  const last = useRef("");

  const say = (line: string) => setLog((l) => [line, ...l].slice(0, 60));
  useEffect(() => {
    const client = (fill.current = openFill());
    const from = performance.now();
    client.watch((s, again) => say(`${s}${again ? ", after a restart" : ""}`));
    client.ready().then(
      () =>
        say(`Word list ready in ${Math.round(performance.now() - from)} ms`),
      (e: Error) => say(String(e)),
    );
    return () => client.close();
  }, []);

  const request = (): FillRequest => ({
    requestId: `lab${++asked}`,
    pattern: rows,
    locked: [],
    wordLists: [{ id: "cwl", version: "2024-01-07" }],
    minScore: 50,
    excluded: [],
    ownWords: 0,
  });
  /** Run one question, with the clock and the errors in one place. */
  const run = async (id: string, work: () => Promise<string>) => {
    setRunning((last.current = id));
    resetLongest();
    const from = performance.now();
    try {
      const line = await work();
      say(`${line} (${Math.round(performance.now() - from)} ms)`);
    } catch (e) {
      say(String(e));
    }
    setRunning(null);
  };

  const watchFill = async (
    it: AsyncIterable<FillProgress | FillResult>,
  ): Promise<string> => {
    let end = "";
    let player: TracePlayer | null = null;
    for await (const x of it) {
      if (x.trace?.open) player = new TracePlayer(x.trace.open);
      if (x.trace && player) player.feed(x.trace);
      setShown(new Map(x.type === "progress" ? x.trying : x.squares));
      if (x.type === "result")
        end = `${x.ending}: ${x.filled} of ${x.entries} entries, ${x.squares.length} squares. ${JSON.stringify(x.trouble)} Hardest: ${x.hardest.slice(0, 3).map(nameOf).join("; ")}. ${player?.restarts ?? 0} restarts`;
    }
    return end;
  };
  const autofill = () => {
    const req = request();
    void run(req.requestId, () =>
      watchFill(
        fill.current!.autofill({ ...req, seed, budgetMs: 10_000, trace: true }),
      ),
    );
  };
  const goOn = () =>
    void run(last.current, () =>
      watchFill(fill.current!.resume(last.current, 10_000)),
    );
  const look = () =>
    void run("survey", async () => {
      const s = await fill.current!.survey(request());
      setView(s);
      const hardest = [...s.entries]
        .filter((e) => (e.remaining ?? e.wordsThatFit) !== 1)
        .sort((a, b) => a.wordsThatFit - b.wordsThatFit)[0];
      return `Can it be filled: ${s.fillable}. ${JSON.stringify(s.trouble)} ${hardest ? `Hardest: ${nameOf(hardest.place)}, ${hardest.wordsThatFit} words fit` : ""}`;
    });
  const words = () => {
    const req = request();
    void run(req.requestId, async () => {
      const got = new Map<string, string>();
      for await (const c of fill.current!.candidates({
        ...req,
        entry,
        limit: 20,
        proveMs: 100,
      }))
        got.set(c.word, `${c.word} ${c.score} ${c.works}`);
      return `${nameOf(entry)}: ${[...got.values()].join(", ")}`;
    });
  };
  const fixes = () => {
    const req = request();
    void run(req.requestId, async () => {
      const got: string[] = [];
      for await (const f of fill.current!.suggestFixes({
        ...req,
        symmetry: "rotational",
      }))
        got.push(
          `${f.change} ${f.word ?? f.squares.join(" ")}: works ${f.works}, ${f.wordsThatFit} words then fit`,
        );
      return got.join("; ") || "No fix";
    });
  };
  const build = (name: string) => {
    const { size, words: themeEntries, most } = THEMES[name]!;
    const requestId = `lab${++asked}`;
    void run(requestId, async () => {
      let player: BuildTracePlayer | null = null;
      let end = "";
      for await (const x of fill.current!.buildAround({
        requestId,
        size,
        themeEntries,
        symmetry: "rotational",
        wordLists: [],
        minScore: 50,
        excluded: [],
        ownWords: 0,
        ...(most && { maxBlackSquares: most }),
        budgetMs: 20_000,
        seed,
        trace: true,
      }) as AsyncIterable<BuildProgress | BuildResult>) {
        if (x.trace?.open) player = new BuildTracePlayer(x.trace.open);
        if (x.trace && player) player.feed(x.trace);
        const squares: string[] = Array.from(player!.black, (b) =>
          b ? "#" : ".",
        );
        player!.places.forEach((p, i) => {
          if (!p) return;
          const step = p.dir === "across" ? 1 : size;
          [...themeEntries[i]!].forEach(
            (ch, k) => (squares[p.square + k * step] = ch),
          );
        });
        const held = squares.join("").match(new RegExp(`.{${size}}`, "g"))!;
        setView(null);
        setRows(held);
        setShown(new Map());
        if (x.type === "result") {
          if (x.pattern)
            setShown(
              new Map([...x.pattern.join("")].map((ch, i) => [i, ch] as const)),
            );
          end = `${x.ending}: ${x.arrangements} arrangements, ${x.patterns} patterns, ${player!.skipped} states not shown`;
        }
      }
      return end;
    });
  };

  const cols = rows[0]!.length;
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-4 p-4 text-text">
      <h1 className="font-display text-xl">Autofill lab</h1>
      <div className="flex flex-wrap gap-2">
        {Object.entries(GRIDS).map(([name, g]) => (
          <Button
            key={name}
            variant="outline"
            onClick={() => {
              setRows(g);
              setShown(new Map());
              setView(null);
            }}
          >
            {name}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={autofill} disabled={!!running}>
          Autofill
        </Button>
        <Button
          variant="outline"
          onClick={() => fill.current!.cancel(running!)}
          disabled={!running}
        >
          Stop
        </Button>
        <Button variant="outline" onClick={goOn} disabled={!!running}>
          Go on for 10 seconds
        </Button>
        <Button variant="outline" onClick={look} disabled={!!running}>
          Survey
        </Button>
        <Button variant="outline" onClick={words} disabled={!!running}>
          Words for {nameOf(entry)}
        </Button>
        <Button variant="outline" onClick={fixes} disabled={!!running}>
          Fixes
        </Button>
        <Button variant="outline" onClick={() => setSeed((s) => s + 1)}>
          Seed {seed}
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {Object.keys(THEMES).map((name) => (
          <Button
            key={name}
            variant="outline"
            onClick={() => build(name)}
            disabled={!!running}
          >
            Build {name}
          </Button>
        ))}
      </div>
      <p className="text-sm text-text-muted tabular-nums" id="frame">
        Longest wait between frames: {Math.round(longest)} ms
      </p>
      <div className="flex flex-col gap-4 md:flex-row">
        <div
          className="grid w-full max-w-md shrink-0 self-start border border-border font-mono text-sm"
          style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
        >
          {[...rows.join("")].map((ch, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Row ${Math.floor(i / cols) + 1}, column ${(i % cols) + 1}`}
              className="flex aspect-square items-center justify-center border border-border text-text-muted data-[black=true]:bg-text data-[own=true]:text-text"
              data-black={ch === "#"}
              data-own={ch !== "#" && ch !== "."}
              onClick={() => {
                const at = view?.entries.find((e) => e.squares.includes(i));
                if (at) setEntry(at.place);
              }}
            >
              {ch === "#" ? "" : ch === "." ? (shown.get(i) ?? "") : ch}
            </button>
          ))}
        </div>
        <ol className="flex min-w-0 flex-col gap-2 text-sm" id="log">
          {log.map((l, i) => (
            <li key={log.length - i} className="break-words">
              {l}
            </li>
          ))}
        </ol>
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<FillLab />);
